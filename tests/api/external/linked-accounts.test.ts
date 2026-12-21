import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import config from "@/lib/server/config";
import LinkedAccount from "@/lib/server/linked-account/entity";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { identityVault, VaultField } from "@/lib/server/utils/identity-vault";
import { createSignedInStaff, exhaust } from "../../support/security";
import { banksFor, CLOSED, link, linkedOf, OUT, rename, submit, unlink, WORKS, type Sample } from "../../support/external";
import { createPayer, freshRateLimits, type Payer } from "../../support/transfers";

let who: Payer;
beforeEach(async () => {
  who = await createPayer("Jordan", "Sample");
});
// Different numbers at every bank, all of which work.
const samples = Array.from({ length: 13 }, (_, i): Sample => [config.linkedAccounts.banks[i % 5].id, `9900700${String(10_000 + i)}`, i % 2 ? "savings" : "checking"]);
const NUMBER_SHAPE = "Account numbers at this bank have 12 digits and start with 99.";

describe("linked accounts (D100)", () => {
  it("offers the five invented banks with their routing numbers and never says how their accounts answer", async () => {
    const banks = await banksFor(who);
    expect(banks).toEqual([
      { id: "larkmoor", name: "Larkmoor Bank", routingNumber: "960000003" },
      { id: "tarnwick", name: "Tarnwick Bank", routingNumber: "950000004" },
      { id: "ferrowmere", name: "Ferrowmere Bank", routingNumber: "940000006" },
      { id: "osterfell", name: "Osterfell Bank", routingNumber: "970000002" },
      { id: "brindlecove", name: "Brindlecove Bank", routingNumber: "930000007" },
    ]);
    const text = JSON.stringify([banks, (await link(who, CLOSED)).body, await linkedOf(who)]);
    expect(text).not.toMatch(/R0\d|closed|send|bring|result/i);
  });

  it("links one, with and without a nickname, shows a random id and the last 4 only, and writes it down", async () => {
    const first = await link(who);
    expect([first.status, first.body.description]).toEqual([201, "The account is linked."]);
    expect(first.linked).toEqual({ id: expect.stringMatching(/^[a-z2-9]{20}$/), bankName: "Larkmoor Bank", accountName: "Checking", maskedNumber: "••••4021", nickname: null });
    const second = await link(who, CLOSED, { nickname: "  Old account " });
    expect(second.linked.nickname).toBe("Old account");
    expect((await linkedOf(who)).map(({ id }) => id)).toEqual([first.linked.id, second.linked.id]);
    const audits = await AuditLog.find({ action: AuditAction.LinkedAccountAdded }).sort({ seq: 1 }).lean();
    expect(audits.map(({ details }) => details)).toEqual([{ bankId: "larkmoor", type: "checking" }, { bankId: "osterfell", type: "checking" }]);
    expect(JSON.stringify(audits)).not.toContain("Old account");
  });

  it("keeps the number sealed for this member, the last 4 and a keyed hash: never the number or the routing number", async () => {
    const other = await createPayer("Riley", "Example");
    await link(who);
    await link(other);
    const records = await LinkedAccount.find().select("+number.sealed +number.hash").sort({ _id: 1 }).lean();
    expect(records.map(({ number }) => number.last4)).toEqual(["4021", "4021"]);
    const [mine, theirs] = records;
    // The same number of two members can't be matched.
    expect(mine.number.hash).not.toBe(theirs.number.hash);
    expect(mine.number.sealed).not.toBe(theirs.number.sealed);
    expect(identityVault.open(VaultField.LinkedAccount, who.id, mine.number.sealed)).toBe(WORKS[1]);
    expect(identityVault.open(VaultField.LinkedAccount, other.id, mine.number.sealed)).toBeNull();
    expect(identityVault.open(VaultField.Ssn, who.id, mine.number.sealed)).toBeNull();
    const plain = createHash("sha256");
    expect(mine.number.hash).not.toBe(plain.update(WORKS[1]).digest("hex"));
    expect(JSON.stringify(records)).not.toMatch(new RegExp(`${WORKS[1]}|960000003`));
    // Left out unless a query asks for them.
    expect(Object.keys((await LinkedAccount.findOne().lean())!.number)).toEqual(["last4"]);
  });

  it("refuses the same one again, whatever type is chosen and however it is typed", async () => {
    await link(who);
    for (const again of [WORKS, ["larkmoor", WORKS[1], "savings"], ["larkmoor", "9900 1234-4021", "checking"]] as Sample[]) {
      const answer = await link(who, again);
      expect([answer.status, answer.body.data, answer.body.description]).toEqual([409, { reason: "already_linked" }, "You linked this account already."]);
    }
    expect(await LinkedAccount.countDocuments()).toBe(1);
    // The same number at another bank is another account.
    expect((await link(who, ["brindlecove", WORKS[1], "checking"])).status).toBe(201);
  });

  it("takes only the five banks' routing numbers and 12 digits starting with 99, and never repeats what was typed", async () => {
    const DIGITS = "A routing number has 9 digits.";
    const UNKNOWN = "We can't link accounts at that bank.";
    // Made here so that they pass the check digit and could be a bank's.
    const real = [["12", "100000"], ["02", "600000"], ["32", "112000"]].map(([prefix, middle]) => {
      const d = [...prefix, ...middle].map(Number);
      return `${prefix}${middle}${(10 - ((3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + d[2] + d[5]) % 10)) % 10}`;
    });
    for (const [routingNumber, says] of [["", DIGITS], ["96000000", DIGITS], ["9600000031", DIGITS], [960000003, DIGITS], [null, DIGITS], ["x".repeat(65), DIGITS], ["960000004", UNKNOWN], ["990000001", UNKNOWN], ...real.map((number) => [number, UNKNOWN])]) {
      const answer = await link(who, WORKS, { routingNumber });
      expect([answer.status, answer.body.data]).toEqual([400, [{ field: "routingNumber", message: says }]]);
    }
    for (const accountNumber of ["", "99001234402", "9900123440211", "980012344021", "99001234402a", 990012344021, null, undefined, "9".repeat(65)]) {
      const answer = await link(who, WORKS, { accountNumber });
      expect([answer.status, answer.body.data]).toEqual([400, [{ field: "accountNumber", message: NUMBER_SHAPE }]]);
    }
    for (const type of ["", "loan", null]) expect((await link(who, WORKS, { type })).body.data).toEqual([{ field: "type", message: "Choose the type of account" }]);
    for (const field of ["bankId", "accountId", "number", "iban", "name", "memberId", "accountNumberAgain"]) {
      const answer = await link(who, WORKS, { [field]: "123456789" });
      expect([answer.status, answer.body.description]).toEqual([400, `"${field}" is not allowed`]);
    }
    expect(await LinkedAccount.countDocuments()).toBe(0);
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
    expect((await link(who, WORKS)).status).toBe(201);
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
