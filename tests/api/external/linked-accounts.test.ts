import fs from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import config from "@/lib/server/config";
import { SAMPLE_BANKS } from "@/lib/server/linked-account/constant";
import LinkedAccount from "@/lib/server/linked-account/entity";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { createSignedInStaff, exhaust } from "../../support/security";
import { banksFor, CLOSED, link, linkedOf, OUT, rename, submit, unlink, WORKS } from "../../support/external";
import { createPayer, freshRateLimits, type Payer } from "../../support/transfers";

let who: Payer;
beforeEach(async () => {
  who = await createPayer("Jordan", "Sample");
});
const samples = SAMPLE_BANKS.flatMap(({ id, accounts }) => accounts.map((account) => [id, account.id] as const));

describe("linked accounts (D51)", () => {
  it("offers 4 to 6 invented banks and never says how their accounts answer", async () => {
    const banks = await banksFor(who);
    expect(banks.length).toBeGreaterThanOrEqual(4);
    expect(banks.length).toBeLessThanOrEqual(6);
    for (const { accounts } of banks) for (const account of accounts) expect(Object.keys(account).sort()).toEqual(["id", "isLinked", "maskedNumber", "name"]);
    const text = JSON.stringify([banks, (await link(who, CLOSED)).body, await linkedOf(who)]);
    expect(text).not.toMatch(/R0\d|closed|send|bring|result/i);
  });

  it("links one, with and without a nickname, shows a random id, and writes it down", async () => {
    const first = await link(who);
    expect([first.status, first.body.description]).toEqual([201, "The account is linked."]);
    expect(first.linked).toEqual({ id: expect.stringMatching(/^[a-z2-9]{20}$/), bankName: "Larkmoor Bank", accountName: "Everyday Checking", maskedNumber: "••••4021", nickname: null });
    const second = await link(who, CLOSED, { nickname: "  Old account " });
    expect(second.linked.nickname).toBe("Old account");
    expect((await linkedOf(who)).map(({ id }) => id)).toEqual([first.linked.id, second.linked.id]);
    expect((await banksFor(who)).flatMap(({ accounts }) => accounts).filter(({ isLinked }) => isLinked)).toHaveLength(2);
    const audits = await AuditLog.find({ action: AuditAction.LinkedAccountAdded }).sort({ seq: 1 }).lean();
    expect(audits.map(({ details }) => details)).toEqual([{ bankId: WORKS[0], sampleId: WORKS[1] }, { bankId: CLOSED[0], sampleId: CLOSED[1] }]);
    expect(JSON.stringify(audits)).not.toContain("Old account");
  });

  it("refuses the same one again, another bank's account and an unknown one", async () => {
    await link(who);
    const again = await link(who);
    expect([again.status, again.body.data, again.body.description]).toEqual([409, { reason: "already_linked" }, "You linked this account already."]);
    expect((await link(who, ["larkmoor", CLOSED[1]])).status).toBe(404);
    expect((await link(who, ["realbank", "x"])).status).toBe(404);
    expect(await LinkedAccount.countDocuments()).toBe(1);
  });

  it("has no field for an account or routing number anywhere", async () => {
    for (const field of ["accountNumber", "routingNumber", "number", "iban", "name", "memberId"]) {
      const answer = await link(who, WORKS, { [field]: "123456789" });
      expect([answer.status, answer.body.description]).toEqual([400, `"${field}" is not allowed`]);
    }
    expect(fs.readFileSync("src/lib/server/linked-account/entity.ts", "utf8")).not.toMatch(/routing|accountNumber/i);
  });

  it("checks the nickname: 30 characters of plain text, or none", async () => {
    const { linked } = await link(who);
    for (const nickname of ["a".repeat(31), "two\nlines", "‮flipped", 5, null, undefined]) expect((await rename(who, linked.id, { nickname })).status, String(nickname)).toBe(400);
    expect((await rename(who, linked.id, { nickname: "<b>Rent & co</b>" })).body.data).toMatchObject({ linkedAccount: { nickname: "<b>Rent & co</b>" } });
    expect((await rename(who, linked.id, { nickname: "" })).body.data).toMatchObject({ linkedAccount: { nickname: null } });
    expect(await AuditLog.countDocuments({ action: AuditAction.LinkedAccountRenamed })).toBe(2);
  });

  it("up to 10 per member, also when they are linked at once", async () => {
    expect(samples.length).toBeGreaterThan(config.linkedAccounts.max);
    const answers = await Promise.all(samples.map((sample) => link(who, sample)));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(10);
    const refused = answers.filter(({ status }) => status !== 201);
    expect(refused.map(({ status, body }) => [status, body.description])).toEqual(Array(samples.length - 10).fill([422, "You can link up to 10 accounts. Remove one first."]));
    const [first] = await linkedOf(who);
    expect((await unlink(who, first.id)).status).toBe(200);
    const free = (await banksFor(who)).flatMap(({ id, accounts }) => accounts.filter(({ isLinked }) => !isLinked).map((account) => [id, account.id] as const));
    expect((await link(who, free[0])).status).toBe(201);
  });

  it("the same one 10 times at once: linked once", async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, () => link(who)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, ...Array(9).fill(409)]);
    expect(await LinkedAccount.countDocuments()).toBe(1);
  });

  it("removing one while a transfer with it is submitted: only one of the two works", async () => {
    for (let round = 0; round < 5; round++) {
      const { linked } = await link(who);
      const [sent, removed] = await Promise.all([submit(who, OUT, linked.id, 1_00), unlink(who, linked.id)]);
      expect([[201, 409], [404, 200]]).toContainEqual([sent.status, removed.status]);
      await freshRateLimits();
      if (sent.status === 201) break;
    }
  });

  it("another member's is not found, and stays as it is", async () => {
    const other = await createPayer("Riley", "Example");
    const { linked } = await link(who);
    expect(await linkedOf(other)).toEqual([]);
    for (const id of [linked.id, "unknown", "0".repeat(24)]) {
      expect((await rename(other, id, { nickname: "Mine" })).status).toBe(404);
      expect((await unlink(other, id)).status).toBe(404);
      expect((await submit(other, OUT, id, 100)).status).toBe(404);
    }
    expect(await linkedOf(who)).toEqual([linked]);
  });

  it("every change needs a member's session, the CSRF token and known fields, and is rate limited", async () => {
    const { linked } = await link(who);
    const staff = await createSignedInStaff();
    const changes = {
      link: (extra: object, body: object = {}) => link(who, CLOSED, body, extra),
      rename: (extra: object, body: object = {}) => rename(who, linked.id, { nickname: "x", ...body }, extra),
      remove: (extra: object, body: object = {}) => unlink(who, linked.id, { body, ...extra }),
    };
    for (const [name, change] of Object.entries(changes)) {
      expect((await change({ jar: undefined })).status, name).toBe(401);
      expect((await change({ jar: staff.jar })).status, name).toBe(401);
      for (const csrf of ["missing", "wrong"]) expect((await change({ csrf })).status, name).toBe(403);
      expect((await change({}, { extra: 1 })).body.description, name).toBe('"extra" is not allowed');
    }
    await exhaust(RateLimitBucket.LinkedAccountChanges, "192.0.2.50");
    for (const change of Object.values(changes)) expect((await change({ ip: "192.0.2.50" })).status).toBe(429);
    await freshRateLimits();
    const { limit } = config.security.rateLimits.linkedAccountChangesAccount;
    for (let i = 0; i < limit; i++) expect((await rename(who, linked.id, {}, { ip: `192.0.2.${i + 1}` })).status).toBe(400);
    expect((await rename(who, linked.id, { nickname: "x" }, { ip: "192.0.2.200" })).status).toBe(429);
    expect(await linkedOf(who)).toEqual([linked]);
  });
});
