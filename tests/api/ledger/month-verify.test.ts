import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import type { AccountDocument } from "@/lib/server/account/interface";
import { AuditAction } from "@/lib/server/audit/enum";
import { FeeResult } from "@/lib/server/fee/enum";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { NotificationKind } from "@/lib/server/notification/enum";
import { goTo, runJobs } from "../../support/external";
import { ledgerCheck, openAccounts, recordTransfer } from "../../support/ledger";

const raw = (name: string) => mongoose.connection.db!.collection(name);
const MONTH_JOBS = [JobName.InterestAccrual, JobName.InterestPosting, JobName.MonthlyFee];
let checking: AccountDocument;
let savings: AccountDocument;
let checkingName: string;
let savingsName: string;

// Opened on 15 October 2027, $400.00 left in checking from the 20th: on 2
// December the jobs accrue every day through 1 December, post October and
// November, and charge November's fee (October is the opening month).
beforeEach(async () => {
  await goTo("2027-10-15");
  const { memberId, ...accounts } = await openAccounts();
  ({ checking, savings } = accounts);
  await goTo("2027-10-20");
  await recordTransfer({ memberId, fromId: checking.id, toId: savings.id, amountCents: 4600_00 });
  await goTo("2027-12-02");
  await runJobs(MONTH_JOBS);
  checkingName = `Account ••••${checking.accountNumber!.slice(-4)} (checking)`;
  savingsName = `Account ••••${savings.accountNumber!.slice(-4)} (savings)`;
});

const accrual = (date: string) => ({ accountId: savings._id, date });
const posting = (month: string) => ({ accountId: savings._id, month });
const decision = (month: string) => ({ accountId: checking._id, month });

// Planted through the raw driver: the app has no way to do any of these.
const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "an accrual worked out wrong": {
    plant: () => raw("interest_accruals").updateOne(accrual("2027-11-03"), { $inc: { accruedMicros: 1 } }),
    says: () => `${savingsName}, interest for 2027-11-03: accrued 800001, the balance gives 800000`,
  },
  "an accrual from the wrong balance": {
    plant: () => raw("interest_accruals").updateOne(accrual("2027-10-16"), { $set: { endOfDayCents: 1 } }),
    says: () => `${savingsName}, interest for 2027-10-16: the balance used is 1, the end of that day was 1000000`,
  },
  "an accrual from the wrong rate": {
    plant: () => raw("interest_accruals").updateOne(accrual("2027-10-16"), { $set: { rateBps: 300 } }),
    says: () => `${savingsName}, interest for 2027-10-16: the rate or the days in the year are wrong`,
  },
  "a day not accrued": {
    plant: () => raw("interest_accruals").deleteOne(accrual("2027-11-10")),
    says: () => `${savingsName}: interest for 2027-11-10 is missing or out of order (found 2027-11-11)`,
  },
  "a day close behind the accruals": {
    plant: () => raw("accounts").updateOne({ _id: savings._id }, { $set: { closedThrough: "2027-11-15" } }),
    says: () => `${savingsName}: interest accrued through 2027-12-01, the day close is 2027-11-15`,
  },
  "a month paid wrong": {
    plant: () => raw("interest_postings").updateOne(posting("2027-11"), { $inc: { paidCents: 1 } }),
    says: () => `${savingsName}, interest for 2027-11: paid 2401 and carried`,
  },
  "a carry lost between months": {
    plant: () => raw("interest_postings").updateOne(posting("2027-10"), { $set: { carryOutMicros: 0 } }),
    says: () => `${savingsName}, interest for 2027-11: carried in`,
  },
  "a month's accruals changed after posting": {
    plant: () => raw("interest_accruals").deleteOne(accrual("2027-11-30")),
    says: () => `${savingsName}, interest for 2027-11:`,
  },
  "a month missing between postings": {
    plant: () => raw("interest_postings").deleteOne(posting("2027-10")),
    says: () => `${savingsName}, interest for 2027-11: expected the month 2027-10 next`,
  },
  "an interest journal without its month": {
    plant: () => raw("interest_postings").updateOne(posting("2027-11"), { $set: { journalId: null } }),
    says: () => "no month's interest record",
  },
  "interest paid on the internal account but not recorded": {
    plant: () => raw("interest_postings").deleteMany({ accountId: savings._id }),
    says: () => "Internal account INTEREST_EXPENSE: moved",
  },
  "a fee decided against the balance": {
    plant: () => raw("fee_decisions").updateOne(decision("2027-11"), { $set: { result: FeeResult.BalanceMet, feeCents: 0, journalId: null } }),
    says: () => `${checkingName}, the fee for 2027-11: decided balance_met with the balance below the line`,
  },
  "a fee decided from the wrong balances": {
    plant: () => raw("fee_decisions").updateOne(decision("2027-11"), { $inc: { balanceSumCents: 1 } }),
    says: () => `${checkingName}, the fee for 2027-11: the end-of-day balances add up to 1200000, the decision used 1200001`,
  },
  "a fee charged in the opening month": {
    plant: () => raw("fee_decisions").updateOne(decision("2027-10"), { $set: { result: FeeResult.Charged } }),
    says: () => `${checkingName}, the fee for 2027-10: the opening month decided charged`,
  },
  "a fee journal without its decision": {
    plant: () => raw("fee_decisions").deleteOne(decision("2027-11")),
    says: () => "no fee decision",
  },
  "a fee decided without its audit record": {
    plant: () => raw("audit_logs").deleteOne({ action: AuditAction.FeeDecided, "details.month": "2027-11" }),
    says: () => `${checkingName}, the fee for 2027-11: no audit record`,
  },
  "a lost card without a replacement": {
    plant: () => raw("cards").updateOne({ accountId: checking._id }, { $set: { status: "lost" }, $unset: { current: "" } }),
    says: () => "reported lost without a replacement",
  },
  "an active card that isn't current": {
    plant: () => raw("cards").updateOne({ accountId: checking._id }, { $unset: { current: "" } }),
    says: () => `${checkingName}: no current card`,
  },
  "a card with more than its last 4": {
    plant: () => raw("cards").updateOne({ accountId: checking._id }, { $set: { last4: "123456" } }),
    says: () => "the last 4 aren't four digits",
  },
  "a money notification without its journal": {
    plant: () => raw("notifications").updateOne({ kind: NotificationKind.InterestPaid }, { $set: { journalId: null } }),
    says: () => `A ${NotificationKind.InterestPaid} notification`,
  },
};

describe("ledger:verify for interest, fees and cards (LED-005, D55 to D59)", () => {
  it("finds nothing wrong after the month jobs, and counts the cards and money notifications", async () => {
    const report = await ledgerVerifier.run();
    expect(report.problems).toEqual([]);
    expect(report.notes).toEqual([]);
    expect(report).toMatchObject({ cards: 1, moneyNotifications: 3 });
    // E13's way: 15 to 19 October at $10,000.00 (547,945 a day), then
    // $14,600.00 (800,000 a day); November all at $14,600.00.
    expect(await raw("interest_postings").findOne(posting("2027-10"))).toMatchObject({ accruedMicros: 12_339_725, carryInMicros: 0, paidCents: 1233, carryOutMicros: 9725 });
    expect(await raw("interest_postings").findOne(posting("2027-11"))).toMatchObject({ accruedMicros: 24_000_000, carryInMicros: 9725, paidCents: 2400, carryOutMicros: 9725, postedOn: "2027-12-02" });
    // Field by field: what the checks above worked out again.
    const charged = await raw("fee_decisions").findOne(decision("2027-11"));
    expect(charged).toMatchObject({ result: FeeResult.Charged, days: 30, balanceSumCents: 1_200_000, averageCents: 40_000, feeCents: 500 });
    expect(await raw("fee_decisions").findOne(decision("2027-10"))).toMatchObject({ result: FeeResult.OpeningMonth, feeCents: 0, journalId: null });
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant();
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says())), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(checking.accountNumber);
    expect(problems.join("\n")).not.toContain(savings.accountNumber);
  });

  it("a checking account with no card at all is waiting for it, not wrong (members from before Phase 5A)", async () => {
    await raw("cards").deleteMany({});
    const { problems, notes } = await ledgerVerifier.run();
    expect(problems).toEqual([]);
    expect(notes).toEqual([`${checkingName}: waiting for its card (issued at the next sign-in)`]);
    ledgerCheck.skipNext = true;
  });
});
