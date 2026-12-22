import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountKind } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import { AuditActorType, AuditOutcome } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import { EmailDay } from "@/lib/server/email/entity";
import { Journal } from "@/lib/server/ledger/entity";
import { ledgerService } from "@/lib/server/ledger/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Member from "@/lib/server/member/entity";
import Staff from "@/lib/server/staff/entity";
import { GlCode } from "@/lib/server/account/enum";
import { emptyMemberData } from "../../../scripts/production-reset";
import { seedStaffAccounts } from "../../../scripts/seed-staff";
import { createPayer } from "../../support/transfers";

// Phase 7D, task 6b and 6c, on the test database: the staff-only seed and
// the reset's emptying, as the scripts run them (the scripts' refusals are
// in tests/unit/seed/seed-modes.test.ts).
const STAFF = { SEED_ADMIN: "manager", SEED_TELLER: "teller", SEED_SUPPORT: "support", SEED_ADMIN_2: "manager2" };

beforeEach(() => {
  for (const [prefix, who] of Object.entries(STAFF)) {
    vi.stubEnv(`${prefix}_EMAIL`, `${who}.staffonly@example.com`);
    vi.stubEnv(`${prefix}_PASSWORD`, `a long enough password for ${who}`);
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const staffOnlySeed = async () => {
  await ledgerService.ensureInternalAccounts();
  return seedStaffAccounts();
};
const state = async () => ({
  staff: await Staff.find().sort({ email: 1 }).lean(),
  accounts: await Account.find().sort({ glCode: 1 }).lean(),
  audit: await AuditLog.countDocuments(),
  journals: await Journal.countDocuments(),
  members: await Member.countDocuments(),
});

describe("npm run seed -- --staff-only (Phase 7D)", () => {
  it("makes the internal accounts at $0.00 and four staff, no member and no money; twice changes nothing", async () => {
    const lines = await staffOnlySeed();
    expect(lines).toEqual([
      "Staff compliance_admin: created (Morgan Hale), two-factor not set up yet",
      "Staff teller: created (Casey Brennan), two-factor not set up yet",
      "Staff support: created (Taylor Quinn), two-factor not set up yet",
      "Staff second Manager: created (Avery Lindqvist), two-factor not set up yet",
    ]);
    const first = await state();
    expect(first.members).toBe(0);
    expect(first.journals).toBe(0);
    expect(first.accounts.map(({ glCode }) => glCode).sort()).toEqual(Object.values(GlCode).sort());
    expect(first.accounts.every(({ kind, balanceCents, holdsCents }) => kind === AccountKind.Internal && balanceCents === 0 && holdsCents === 0)).toBe(true);
    expect(first.staff.map(({ role }) => role).sort()).toEqual(["compliance_admin", "compliance_admin", "support", "teller"]);
    expect(await AuditLog.countDocuments({ action: AuditAction.SeedStaffCreated })).toBe(4);

    expect(await staffOnlySeed()).toEqual([
      "Staff compliance_admin: already present, left unchanged",
      "Staff teller: already present, left unchanged",
      "Staff support: already present, left unchanged",
      "Staff second Manager: already present, left unchanged",
    ]);
    expect(await state()).toEqual(first);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("never prints an email or a password", async () => {
    const text = (await staffOnlySeed()).join("\n");
    for (const who of Object.values(STAFF)) {
      expect(text).not.toContain(`${who}.staffonly@example.com`);
      expect(text).not.toContain(`a long enough password for ${who}`);
    }
  });
});

describe("the weekly reset's emptying (Phase 7D)", () => {
  it("empties every member record and the audit log, keeps the staff and the day's email count; after the seed, every internal account is $0.00 and ledger:verify passes", async () => {
    await staffOnlySeed();
    const staffBefore = await Staff.find().sort({ email: 1 }).lean();
    // Members with money and a history, and a day of emails.
    await createPayer("Jordan", "Resetcase", { checking: 1_000_00, savings: 500_00 });
    await createPayer("Riley", "Resetcase", { checking: 2_000_00 });
    await EmailDay.create({ date: "2027-01-03", count: 12 });
    expect(await Journal.countDocuments()).toBeGreaterThan(0);

    // Before the date the emptying refuses, whoever calls it.
    await expect(emptyMemberData()).rejects.toThrow(/presentation comes first/);
    expect(await Member.countDocuments()).toBe(2);
    // On 2027-01-03, a Sunday after the presentation (only Date is faked).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-03T08:00:00Z"));
    const emptied = await emptyMemberData();
    vi.useRealTimers();
    expect(emptied.records).toBeGreaterThan(0);
    const db = mongoose.connection.db!;
    const left: Record<string, number> = {};
    for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
      const count = await db.collection(name).countDocuments();
      if (count) left[name] = count;
    }
    expect(left).toEqual({ staff: 4, email_days: 1 });
    expect(config.hosting.resetKeepsCollections).toEqual(["staff", "email_days"]);
    // Indexes stay: nothing has to be rebuilt.
    expect((await Account.collection.indexes()).length).toBeGreaterThan(1);

    // As the script goes on: its own record starts the new chain, then the
    // staff-only seed.
    await auditService.record({ actor: { type: AuditActorType.System }, action: AuditAction.SystemReset, outcome: AuditOutcome.Success, details: { collectionsEmptied: emptied.collections, recordsDeleted: emptied.records } });
    await staffOnlySeed();
    expect(await Staff.find().sort({ email: 1 }).lean()).toEqual(staffBefore);
    expect(await Member.countDocuments()).toBe(0);
    const accounts = await Account.find().lean();
    expect(accounts.length).toBe(Object.values(GlCode).length);
    expect(accounts.every(({ balanceCents }) => balanceCents === 0)).toBe(true);
    const audit = await AuditLog.find().sort({ seq: 1 }).lean();
    expect(audit.map(({ action }) => action)).toEqual([AuditAction.SystemReset]);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });
});
