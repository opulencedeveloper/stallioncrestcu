import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { entriesOf, moneyState } from "../../support/ledger";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer, hold, payMember, protect, release, rowsOf, sendOwn, setBalance, standing } from "../../support/transfers";

const pair = async (checking: number, savings: number) => [await createPayer("Jordan", "Sample", { checking, savings }), await createPayer("Riley", "Example")] as const;

describe("holds (MOV-005, MOV-006)", () => {
  it("money on hold can't be sent; after the release it can", async () => {
    const [jordan, riley] = await pair(10000, 0);
    const held = await hold(jordan.checking.id, 4000);
    for (const send of [() => payMember(jordan, riley, 6001), () => sendOwn(jordan, 6001)]) {
      const { status, body, refused } = await send();
      expect([status, body.description, refused.availableCents]).toEqual([422, "You have $60.00 available in this account. Nothing moved.", 6000]);
    }
    expect((await payMember(jordan, riley, 6000)).status).toBe(201);
    expect((await payMember(jordan, riley, 1)).refused.availableCents).toBe(0);
    await release(held.id);
    expect((await payMember(jordan, riley, 4000)).status).toBe(201);
    expect((await standing(jordan)).checking).toBe(0);
  });
});

describe("overdraft protection (MOV-004)", () => {
  it("E10 field by field: $300.00 with $100.00 available, the rest from savings", async () => {
    const [jordan, riley] = await pair(10000, 1_000_000);
    expect((await payMember(jordan, riley, 30000)).refused).toMatchObject({ reason: "insufficient_funds", availableCents: 10000 });
    await protect(jordan);
    const before = [await standing(jordan), await standing(riley)];
    const { status, transfer } = await payMember(jordan, riley, 30000, { note: "Rent" });
    expect([status, transfer!.amountCents, transfer!.overdraftCents]).toEqual([201, 30000, 20000]);

    const cover = (await Journal.findOne({ type: JournalType.OverdraftProtection }).lean())!;
    const main = (await Journal.findOne({ type: JournalType.P2pTransfer }).lean())!;
    const [masked, maskedSavings] = [jordan.checking, jordan.savings].map((a) => `••••${a.accountNumber!.slice(-4)}`);
    expect((await entriesOf(jordan.savings.id)).at(-1)).toMatchObject({ journalId: cover._id, side: "debit", amountCents: 20000, accountVersion: before[0].versions[1] + 1, balanceAfterCents: 980000, description: `Overdraft protection to checking ${masked}` });
    expect((await entriesOf(jordan.checking.id)).slice(-2)).toMatchObject([
      { journalId: cover._id, side: "credit", amountCents: 20000, accountVersion: before[0].versions[0] + 1, balanceAfterCents: 30000, description: `Overdraft protection from savings ${maskedSavings}` },
      { journalId: main._id, side: "debit", amountCents: 30000, accountVersion: before[0].versions[0] + 2, balanceAfterCents: 0, description: "To Riley E. · Rent" },
    ]);
    expect((await entriesOf(riley.checking.id)).at(-1)).toMatchObject({ journalId: main._id, side: "credit", amountCents: 30000, accountVersion: before[1].versions[0] + 1, description: "From Jordan S. · Rent" });
    const stored = (await Transfer.findOne().lean())!;
    expect(stored).toMatchObject({ reference: main.reference, amountCents: 30000, overdraftCents: 20000 });
    expect(stored.journalIds.map(String)).toEqual([String(cover._id), String(main._id)]);
    // Only what was sent counts towards the limit, and no fee was taken.
    expect((await TransferUsage.findOne().lean())!).toMatchObject({ sentCents: 30000, count: 1 });
    expect(await Journal.countDocuments({ relatedId: stored._id })).toBe(2);
    expect((await rowsOf(jordan, jordan.savings.publicId!))[0]).toMatchObject({ type: "overdraft_protection", direction: "debit", amountCents: 20000 });
    expect((await rowsOf(riley, riley.checking.publicId!)).map((r) => r.type)).not.toContain("overdraft_protection");
  });

  it("moves nothing from savings when checking has enough, and exactly a cent when a cent is missing", async () => {
    const [jordan, riley] = await pair(10000, 5000);
    await protect(jordan);
    expect((await payMember(jordan, riley, 10000)).transfer!.overdraftCents).toBe(0);
    await setBalance(jordan.checking.id, 10000);
    expect((await payMember(jordan, riley, 10001)).transfer!.overdraftCents).toBe(1);
    expect(await standing(jordan)).toMatchObject({ checking: 0, savings: 4999 });
  });

  it("savings one cent short: nothing moves at all; with that cent it goes through to zero", async () => {
    const [jordan, riley] = await pair(10000, 19999);
    await protect(jordan);
    const before = { ...(await moneyState()), audits: 0 };
    const { status, body, refused } = await payMember(jordan, riley, 30000);
    expect([status, body.description]).toEqual([422, "You have $100.00 available in checking, and your savings can't cover the rest. Nothing moved."]);
    expect(refused).toEqual({ reason: "insufficient_funds", field: "amountCents", availableCents: 10000 });
    expect({ ...(await moneyState()), audits: 0 }).toEqual(before);
    await setBalance(jordan.savings.id, 20000);
    expect((await payMember(jordan, riley, 30000)).status).toBe(201);
    expect(await standing(jordan)).toMatchObject({ checking: 0, savings: 0 });
  });

  it("holds count on both accounts: held checking money stays, held savings money doesn't help", async () => {
    const [jordan, riley] = await pair(10000, 20000);
    await protect(jordan);
    await hold(jordan.checking.id, 4000);
    const held = await hold(jordan.savings.id, 5000);
    // 6000 available + 15000 from savings.
    expect((await payMember(jordan, riley, 21001)).status).toBe(422);
    const { transfer } = await payMember(jordan, riley, 21000);
    expect(transfer!.overdraftCents).toBe(15000);
    expect(await standing(jordan)).toMatchObject({ checking: 4000, savings: 5000 });
    await release(held.id);
    expect((await payMember(jordan, riley, 5000)).transfer!.overdraftCents).toBe(5000);
  });

  it("doesn't apply between own accounts, from savings, or when savings is frozen", async () => {
    const [jordan, riley] = await pair(100, 5000);
    await protect(jordan);
    expect((await sendOwn(jordan, 101)).refused.reason).toBe("insufficient_funds");
    expect((await payMember(jordan, riley, 5001, { from: jordan.savings.publicId })).refused.reason).toBe("insufficient_funds");
    await Account.collection.updateOne({ _id: jordan.savings._id }, { $set: { status: "frozen" } });
    expect((await payMember(jordan, riley, 101)).refused.reason).toBe("insufficient_funds");
  });

  it("the switch: off by default, on and off by its owner only, audited once per change", async () => {
    const [jordan, riley] = await pair(100, 5000);
    const on = await protect(jordan);
    expect([on.status, on.body.description, (on.body.data as { overdraftProtection: boolean }).overdraftProtection]).toEqual([200, "Overdraft protection is on.", true]);
    expect((await protect(jordan)).status).toBe(200); // already on: nothing more to record
    expect((await payMember(jordan, riley, 101)).status).toBe(201);
    const off = await protect(jordan, false);
    expect([off.body.description, (off.body.data as { overdraftProtection: boolean }).overdraftProtection]).toEqual(["Overdraft protection is off.", false]);
    expect((await payMember(jordan, riley, 101)).status).toBe(422);
    const records = await AuditLog.find({ $or: [{ action: AuditAction.OverdraftProtectionOn }, { action: AuditAction.OverdraftProtectionOff }] }).sort({ seq: 1 }).lean();
    expect(records.map((r) => [r.action, r.actor.id, r.target!.id])).toEqual([["account.overdraft_protection.on", jordan.id, jordan.checking.id], ["account.overdraft_protection.off", jordan.id, jordan.checking.id]]);
    expect(await Account.countDocuments({ overdraftProtection: true })).toBe(0);
  });

  it("the switch is refused without its owner, its token, a plain yes or no, or too often", async () => {
    const [jordan, riley] = await pair(100, 5000);
    const staff = await createSignedInStaff();
    for (const id of [jordan.savings.publicId!, riley.checking.publicId!, jordan.checking.id, "a".repeat(20)]) expect((await protect(jordan, true, { id })).status, id).toBe(404);
    expect((await protect(jordan, true, { body: {} })).status).toBe(400);
    for (const enabled of ["true", 1, null, { $ne: false }]) expect((await protect(jordan, enabled)).status).toBe(400);
    expect((await protect(jordan, true, { body: { enabled: true, balanceCents: 1 } })).status).toBe(400);
    for (const csrf of ["missing", "wrong"] as const) expect((await protect(jordan, true, { csrf })).status).toBe(403);
    expect((await protect(jordan, true, { origin: "https://evil.example" })).status).toBe(403);
    expect((await protect(jordan, true, { jar: undefined })).status).toBe(401);
    expect((await protect(jordan, true, { jar: staff.jar })).status).toBe(401);
    await exhaust(RateLimitBucket.AccountSettings, "192.0.2.77");
    expect((await protect(jordan, true, { ip: "192.0.2.77" })).status).toBe(429);
    expect(await Account.countDocuments({ overdraftProtection: true })).toBe(0);
    const statuses = [];
    for (let i = 0; i < config.security.rateLimits.accountSettingsAccount.limit + 1; i++) statuses.push((await protect(riley, i % 2 === 0, { ip: `192.0.2.${i + 1}` })).status);
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.at(-2)).toBe(200);
  }, 60_000);
});
