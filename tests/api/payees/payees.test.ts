import fs from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import config from "@/lib/server/config";
import { BILLERS } from "@/lib/server/payee/constant";
import Payee from "@/lib/server/payee/entity";
import { BillerCategory } from "@/lib/server/payee/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { createSignedInStaff, exhaust } from "../../support/security";
import { addPayee, billersFor, CLOSED_THERE, DELIVERED, payeesOf, removePayee, renamePayee } from "../../support/payees";
import { createPayer, freshRateLimits, type Payer } from "../../support/transfers";

let who: Payer;
beforeEach(async () => {
  who = await createPayer("Jordan", "Sample");
});
const samples = BILLERS.flatMap(({ id, accounts }) => accounts.map((account) => [id, account.id] as const));

describe("payees at invented billers (D52)", () => {
  it("offers 6 to 8 invented billers, one for every category, and never says how their accounts answer", async () => {
    const billers = await billersFor(who);
    expect(billers.length).toBeGreaterThanOrEqual(6);
    expect(billers.length).toBeLessThanOrEqual(8);
    expect(new Set(billers.map(({ category }) => category))).toEqual(new Set(Object.values(BillerCategory)));
    for (const { accounts } of billers) for (const account of accounts) {
      expect(Object.keys(account).sort()).toEqual(["id", "isAdded", "maskedNumber"]);
      expect(account.maskedNumber).toMatch(/^••••\d{4}$/);
    }
    const text = JSON.stringify([billers, (await addPayee(who, CLOSED_THERE)).body, await payeesOf(who)]);
    expect(text).not.toMatch(/R0\d|closed|result|return/i);
  });

  it("adds one, with and without a nickname, shows a random id, and writes it down", async () => {
    const first = await addPayee(who);
    expect([first.status, first.body.description]).toEqual([201, "The payee is added."]);
    expect(first.payee).toEqual({ id: expect.stringMatching(/^[a-z2-9]{20}$/), billerName: "Velmorra Electric", category: "electricity", maskedNumber: "••••4410", nickname: null });
    const second = await addPayee(who, CLOSED_THERE, { nickname: "  Travel card " });
    expect(second.payee.nickname).toBe("Travel card");
    expect((await payeesOf(who)).map(({ id }) => id)).toEqual([first.payee.id, second.payee.id]);
    expect((await billersFor(who)).flatMap(({ accounts }) => accounts).filter(({ isAdded }) => isAdded)).toHaveLength(2);
    const audits = await AuditLog.find({ action: AuditAction.PayeeAdded }).sort({ seq: 1 }).lean();
    expect(audits.map(({ details }) => details)).toEqual([{ billerId: DELIVERED[0], sampleId: DELIVERED[1] }, { billerId: CLOSED_THERE[0], sampleId: CLOSED_THERE[1] }]);
    expect(JSON.stringify(audits)).not.toContain("Travel card");
  });

  it("refuses the same one again, another biller's account and an unknown one", async () => {
    await addPayee(who);
    const again = await addPayee(who);
    expect([again.status, again.body.data, again.body.description]).toEqual([409, { reason: "already_added" }, "You added this payee already."]);
    expect((await addPayee(who, ["velmorra-electric", "3304"])).status).toBe(404);
    expect((await addPayee(who, ["real-power-co", "1234"])).status).toBe(404);
    expect(await Payee.countDocuments()).toBe(1);
  });

  it("has no field for a name, an address or an account number anywhere", async () => {
    for (const field of ["name", "address", "accountNumber", "routingNumber", "number", "memberId", "outcome"]) {
      const answer = await addPayee(who, DELIVERED, { [field]: "123456789" });
      expect([answer.status, answer.body.description]).toEqual([400, `"${field}" is not allowed`]);
    }
    expect(fs.readFileSync("src/lib/server/payee/entity.ts", "utf8")).not.toMatch(/routing|accountNumber|address/i);
  });

  it("checks the nickname: 30 characters of plain text, or none", async () => {
    const { payee } = await addPayee(who);
    for (const nickname of ["a".repeat(31), "two\nlines", "‮flipped", 5, null, undefined]) expect((await renamePayee(who, payee.id, { nickname })).status, String(nickname)).toBe(400);
    expect((await renamePayee(who, payee.id, { nickname: "<b>Power & light</b>" })).body.data).toMatchObject({ payee: { nickname: "<b>Power & light</b>" } });
    expect((await renamePayee(who, payee.id, { nickname: "" })).body.data).toMatchObject({ payee: { nickname: null } });
    expect(await AuditLog.countDocuments({ action: AuditAction.PayeeRenamed })).toBe(2);
  });

  it("up to 25 per member, also when they are added at once", async () => {
    expect(config.payees.max).toBe(25);
    // More requests than there are sample accounts: each counts once.
    const answers = await Promise.all([...samples, ...samples].map((sample) => addPayee(who, sample)));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(samples.length);
    expect(await Payee.countDocuments()).toBe(samples.length);
    // Over 25 at once: room is made by planting the rest straight in.
    await Payee.deleteMany({});
    await freshRateLimits();
    const planted = Array.from({ length: 24 }, (_, index) => ({ publicId: `planted${index}`.padEnd(20, "a"), memberId: who.id, billerId: "x", sampleId: String(index), slot: index + 1 }));
    await Payee.insertMany(planted);
    const last = await Promise.all(samples.map((sample) => addPayee(who, sample)));
    expect(last.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(last.filter(({ status }) => status === 422).map(({ body }) => body.description)).toEqual(Array(samples.length - 1).fill("You can have up to 25 payees. Remove one first."));
    expect(await Payee.countDocuments({ memberId: who.id })).toBe(25);
    await Payee.deleteMany({ billerId: "x" });
  });

  it("the same one 10 times at once: added once", async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, () => addPayee(who)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, ...Array(9).fill(409)]);
    expect(await Payee.countDocuments()).toBe(1);
  });

  it("removes one, with its audit record; then it is gone and can be added again", async () => {
    const { payee } = await addPayee(who);
    const removed = await removePayee(who, payee.id);
    expect([removed.status, removed.body.description]).toEqual([200, "The payee is removed."]);
    expect(await payeesOf(who)).toEqual([]);
    expect((await removePayee(who, payee.id)).status).toBe(404);
    expect(await AuditLog.countDocuments({ action: AuditAction.PayeeRemoved })).toBe(1);
    expect((await addPayee(who)).status).toBe(201);
  });

  it("another member's is not found, and stays as it is", async () => {
    const other = await createPayer("Riley", "Example");
    const { payee } = await addPayee(who);
    expect(await payeesOf(other)).toEqual([]);
    for (const id of [payee.id, "unknown", "0".repeat(24)]) {
      expect((await renamePayee(other, id, { nickname: "Mine" })).status).toBe(404);
      expect((await removePayee(other, id)).status).toBe(404);
    }
    expect(await payeesOf(who)).toEqual([payee]);
  });

  it("every change needs a member's session, the CSRF token and known fields, and is rate limited", async () => {
    const { payee } = await addPayee(who);
    const staff = await createSignedInStaff();
    const changes = {
      add: (extra: object, body: object = {}) => addPayee(who, CLOSED_THERE, body, extra),
      rename: (extra: object, body: object = {}) => renamePayee(who, payee.id, { nickname: "x", ...body }, extra),
      remove: (extra: object, body: object = {}) => removePayee(who, payee.id, { body, ...extra }),
    };
    for (const [name, change] of Object.entries(changes)) {
      expect((await change({ jar: undefined })).status, name).toBe(401);
      expect((await change({ jar: staff.jar })).status, name).toBe(401);
      for (const csrf of ["missing", "wrong"]) expect((await change({ csrf })).status, name).toBe(403);
      expect((await change({}, { extra: 1 })).body.description, name).toBe('"extra" is not allowed');
    }
    await exhaust(RateLimitBucket.PayeeChanges, "192.0.2.50");
    for (const change of Object.values(changes)) expect((await change({ ip: "192.0.2.50" })).status).toBe(429);
    await freshRateLimits();
    const { limit } = config.security.rateLimits.payeeChangesAccount;
    for (let i = 0; i < limit; i++) expect((await renamePayee(who, payee.id, {}, { ip: `192.0.2.${i + 1}` })).status).toBe(400);
    expect((await renamePayee(who, payee.id, { nickname: "x" }, { ip: "192.0.2.200" })).status).toBe(429);
    expect(await payeesOf(who)).toEqual([payee]);
  });

  it("the lists need a member's session and take no fields", async () => {
    const staff = await createSignedInStaff();
    const { GET: list } = await import("@/app/api/v1/payees/route");
    const { GET: billers } = await import("@/app/api/v1/payees/billers/route");
    const { call } = await import("../../support/http");
    for (const [handler, url] of [[list, "/api/v1/payees"], [billers, "/api/v1/payees/billers"]] as const) {
      expect((await call(handler, url)).status).toBe(401);
      expect((await call(handler, url, { jar: staff.jar })).status).toBe(401);
      expect((await call(handler, `${url}?x=1`, { jar: who.jar, ip: who.ip })).status).toBe(400);
    }
  });
});
