import { spawnSync } from "node:child_process";
import mongoose, { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import type { AccountDocument } from "@/lib/server/account/interface";
import { AuditAction } from "@/lib/server/audit/enum";
import { holdService } from "@/lib/server/hold/service";
import { ledgerService } from "@/lib/server/ledger/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { ledgerCheck, openAccounts, recordTransfer, staffHoldRequest } from "../../support/ledger";

const raw = (name: string) => mongoose.connection.db!.collection(name);
let checking: AccountDocument;
let savings: AccountDocument;
let masked: string;

beforeEach(async () => {
  const { memberId, ...accounts } = await openAccounts();
  ({ checking, savings } = accounts);
  for (const amountCents of [25000, 1000]) await recordTransfer({ memberId, fromId: checking.id, toId: savings.id, amountCents });
  await ledgerService.transaction((session) => holdService.place(staffHoldRequest(checking.id, 700), session));
  masked = `Account ••••${checking.accountNumber!.slice(-4)} (checking)`;
});

const entryOf = (version: number) => ({ accountId: checking._id, accountVersion: version });

// Planted through the raw driver, as only someone with the database itself
// could: the app has no way to do any of these.
const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "a wrong cached balance": {
    plant: () => raw("accounts").updateOne({ _id: checking._id }, { $inc: { balanceCents: 1 } }),
    says: () => `${masked}: the balance is 474001, the entries add up to 474000`,
  },
  "wrong holds": {
    plant: () => raw("accounts").updateOne({ _id: checking._id }, { $set: { holdsCents: 0 } }),
    says: () => `${masked}: holds are 0, the active holds add up to 700`,
  },
  "a hold released without its account": {
    plant: () => raw("holds").updateOne({ accountId: checking._id }, { $set: { status: "released" } }),
    says: () => `${masked}: holds are 700, the active holds add up to 0`,
  },
  "an unbalanced journal": {
    plant: () => raw("ledger_entries").updateOne(entryOf(3), { $set: { amountCents: 999 } }),
    says: () => "debits 999 and credits 1000 differ",
  },
  "a missing entry": {
    plant: () => raw("ledger_entries").deleteOne(entryOf(3)),
    says: () => "1 entries, expected 2",
  },
  "a missing journal": {
    plant: async () => raw("journals").deleteOne({ _id: (await raw("ledger_entries").findOne(entryOf(2)))!.journalId }),
    says: () => `${masked}, version 2: the entry has no journal`,
  },
  "a journal without entries": {
    plant: async () => {
      const journal = (await raw("journals").findOne({}))!;
      await raw("journals").insertOne({ ...journal, _id: new Types.ObjectId(), reference: "PLANTED", idempotencyKey: "planted" });
    },
    says: () => "Journal PLANTED: 0 entries, expected 2",
  },
  "a version gap": {
    plant: () => raw("ledger_entries").updateOne(entryOf(3), { $set: { accountVersion: 4 } }),
    says: () => `${masked}: version gap, expected 3 and found 4`,
  },
  "a wrong account version": {
    plant: () => raw("accounts").updateOne({ _id: checking._id }, { $set: { version: 9 } }),
    says: () => `${masked}: the version is 9, the last entry is 3`,
  },
  "a wrong running balance": {
    plant: () => raw("ledger_entries").updateOne(entryOf(2), { $inc: { balanceAfterCents: 5 } }),
    says: () => `${masked}, version 2: the running balance is 475005, the entries add up to 475000`,
  },
  "a date that goes back": {
    plant: () => raw("ledger_entries").updateOne(entryOf(3), { $set: { effectiveDate: "2020-01-01" } }),
    says: () => `${masked}, version 3: dated 2020-01-01, before the entry it follows`,
  },
  "an edited audit record": {
    plant: () => raw("audit_logs").updateOne({ seq: 2 }, { $set: { reason: "nothing to see" } }),
    says: () => "Audit chain: broken at record 2",
  },
  "a removed audit record": {
    // The first journal's record (from Phase 5A, record 2 is the card issued with checking).
    plant: () => raw("audit_logs").deleteOne({ action: AuditAction.JournalPosted }),
    says: () => "no audit record",
  },
};

describe("ledger:verify (LED-005)", () => {
  it("finds nothing wrong with a ledger that is right, and counts what it read", async () => {
    // Phase 5A: two more internal accounts, the card issued with checking; 5B: CHECK_CLEARING; 6A: the staff hold counted; 6B: DISPUTE_PROVISIONAL and DISPUTE_LOSS (D81), no reversals or disputes; 7C: TELLER_CASH, no cash requests; PAST_ACTIVITY_SIM (owner, 2026-12-25).
    expect(await ledgerVerifier.run()).toEqual({ accounts: 13, journals: 4, entries: 8, activeHolds: 1, transfers: 2, usageRecords: 0, auditRecords: 9, cards: 1, moneyNotifications: 0, certificates: 0, checkDeposits: 0, staffHolds: 1, reversals: 0, disputes: 0, cashRequests: 0, problems: [], notes: [] });
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant();
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says())), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(checking.accountNumber);
  });

  it("the script exits 0 on a right ledger, and 1 on a wrong one with the masked account, changing nothing", async () => {
    ledgerCheck.skipNext = true;
    const script = () =>
      spawnSync("node", ["--conditions=react-server", "--import", "tsx", "scripts/ledger-verify.ts"], { env: process.env, encoding: "utf8" });
    const good = script();
    expect(good.stdout).toMatch(/ledger:verify \S+_test: OK \(accounts 13, journals 4, entries 8/);
    expect(good.status).toBe(0);
    await MISTAKES["a wrong cached balance"].plant();
    const before = await raw("accounts").find().toArray();
    const bad = script();
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain(masked);
    expect(bad.stdout).toContain("FAILED, 1 problem(s)");
    expect(bad.stdout + bad.stderr).not.toMatch(/SC\d{10}|mongodb:/);
    expect(await raw("accounts").find().toArray()).toEqual(before);
  }, 60_000);
});
