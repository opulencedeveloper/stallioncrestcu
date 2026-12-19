import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import Account from "@/lib/server/account/entity";
import { GlCode } from "@/lib/server/account/enum";
import { FeeResult } from "@/lib/server/fee/enum";
import FeeDecision from "@/lib/server/fee/entity";
import { feeService } from "@/lib/server/fee/service";
import { InterestAccrual, InterestPosting } from "@/lib/server/interest/entity";
import { interestService } from "@/lib/server/interest/service";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { goTo, runJobs } from "../../support/external";
import { account, DEPOSITS, entriesOf, openAccounts, recordTransfer } from "../../support/ledger";
import { withWrites } from "../../support/writes";

const MONTH_JOBS = [JobName.InterestAccrual, JobName.InterestPosting, JobName.MonthlyFee];
const run = async () => {
  await JobLock.deleteMany({});
  return runJobs(MONTH_JOBS);
};
const accrualsOf = (accountId: mongoose.Types.ObjectId) => InterestAccrual.find({ accountId }).sort({ date: 1 }).lean();
const postingsOf = (accountId: mongoose.Types.ObjectId) => InterestPosting.find({ accountId }).sort({ month: 1 }).lean();
const raw = (name: string) => mongoose.connection.db!.collection(name);
const everything = async () =>
  JSON.stringify(await Promise.all(["accounts", "journals", "ledger_entries", "interest_accruals", "interest_postings", "fee_decisions", "notifications", "audit_logs"].map((name) => raw(name).find().sort({ _id: 1 }).toArray())));

describe("savings interest and the monthly fee as jobs (D57 to D59, MOV-014, MOV-015)", () => {
  it("after 40 days with no run, one run accrues each day once from its own end-of-day balance, in order, and posts the finished month dated that day", async () => {
    await goTo("2027-10-15");
    const { memberId, checking, savings } = await openAccounts();
    await goTo("2027-10-20", 14);
    await recordTransfer({ memberId, fromId: checking.id, toId: savings.id, amountCents: 2_500_00 });
    await goTo("2027-11-24", 3);
    const [accrual, posting, fee] = await run();
    expect([accrual.done, posting.done, fee.done, accrual.failed + posting.failed + fee.failed]).toEqual([1, 1, 1, 0]);
    const accruals = await accrualsOf(savings._id);
    expect(accruals).toHaveLength(40);
    expect(accruals[0].date).toBe("2027-10-15");
    expect(accruals.at(-1)!.date).toBe("2027-11-23");
    expect(accruals.map(({ endOfDayCents }) => endOfDayCents)).toEqual([...Array(5).fill(10_000_00), ...Array(35).fill(12_500_00)]);
    expect(accruals.slice(0, 6).map(({ accruedMicros }) => accruedMicros)).toEqual([...Array(5).fill(547_945), 684_931]);
    // October: 5 × 547,945 + 12 × 684,931 = 10,958,897 → $10.95, 8,897 carried.
    expect(await postingsOf(savings._id)).toMatchObject([{ month: "2027-10", accruedMicros: 10_958_897, paidCents: 1095, carryOutMicros: 8_897, postedOn: "2027-11-24" }]);
    const [entry] = (await entriesOf(savings.id)).filter(({ description }) => description === "Interest for October");
    expect([entry.effectiveDate, entry.amountCents]).toEqual(["2027-11-24", 1095]);
    // October is the opening month: no fee.
    expect(await FeeDecision.findOne({ accountId: checking._id }).lean()).toMatchObject({ month: "2027-10", result: FeeResult.OpeningMonth });
    expect((await account(savings.id)).closedThrough).toBe("2027-11-23");
    // Again the same day: nothing more.
    expect((await run()).map(({ done }) => done)).toEqual([0, 0, 0]);
  });

  it("a year: both daylight saving days and the year end accrue once each, February 2028 divides by 366, every first posts dated itself whatever the weekday or holiday", async () => {
    await goTo("2027-03-01");
    const { checking, savings } = await openAccounts();
    let carry = 0;
    for (let month = "2027-03"; month <= "2028-02"; month = calendarDate.nextMonth(month)) {
      const first = calendarDate.firstDay(calendarDate.nextMonth(month));
      await goTo(first, 0, 5);
      await run();
      const accruals = await InterestAccrual.find({ accountId: savings._id, month }).lean();
      const days = calendarDate.daysInMonth(month);
      expect(accruals, month).toHaveLength(days);
      // Nothing moved savings but the interest of earlier months.
      const daily = accruals.map(({ accruedMicros }) => accruedMicros);
      const posting = (await InterestPosting.findOne({ accountId: savings._id, month }).lean())!;
      expect(posting.accruedMicros).toBe(daily.reduce((sum, micros) => sum + micros, 0));
      expect(posting.carryInMicros).toBe(carry);
      expect([posting.postedOn, posting.paidCents]).toEqual([first, Math.floor((posting.accruedMicros + carry) / 10_000)]);
      carry = posting.carryOutMicros;
      expect(accruals.every(({ daysInYear }) => daysInYear === (month.startsWith("2028") ? 366 : 365)), month).toBe(true);
    }
    const dates = (await accrualsOf(savings._id)).map(({ date }) => date);
    for (const date of ["2027-03-14", "2027-11-07", "2027-12-31", "2028-01-01", "2028-02-29"]) expect(dates.filter((d) => d === date), date).toHaveLength(1);
    expect(new Set(dates).size).toBe(dates.length);
    // 1 May 2027 is a Saturday, 1 January 2028 a Saturday and a Federal holiday: posted that day all the same.
    expect(calendarDate.weekday("2027-05-01")).toBe(6);
    expect((await InterestPosting.findOne({ accountId: savings._id, month: "2027-04" }).lean())!.postedOn).toBe("2027-05-01");
    expect((await InterestPosting.findOne({ accountId: savings._id, month: "2027-12" }).lean())!.postedOn).toBe("2028-01-01");
    // Checking stayed at $5,000.00: never charged.
    expect((await FeeDecision.find({ accountId: checking._id }).lean()).map(({ result }) => result)).toEqual([FeeResult.OpeningMonth, ...Array(11).fill(FeeResult.BalanceMet)]);
    const gl = (await Account.findOne({ glCode: GlCode.InterestExpense }).lean())!;
    const paid = (await postingsOf(savings._id)).reduce((sum, { paidCents }) => sum + paidCents, 0);
    expect(gl.balanceCents).toBe(paid);
    expect((await account(savings.id)).balanceCents).toBe(DEPOSITS.savings + paid);
    expect(await Notification.countDocuments({ kind: NotificationKind.InterestPaid })).toBe(12);
  }, 120_000);

  it("the fee: charged below the line, with a notification; never below zero; a transfer taking the same money at once leaves exactly one decision", async () => {
    await goTo("2027-10-15");
    const { memberId, checking, savings } = await openAccounts();
    await goTo("2027-10-20");
    await recordTransfer({ memberId, fromId: checking.id, toId: savings.id, amountCents: DEPOSITS.checking - 5_00 });
    await goTo("2027-12-01", 1);
    await JobLock.deleteMany({});
    await runJobs([JobName.InterestAccrual]);
    // $5.00 left: the fee and a $5.00 transfer race for it.
    const results = await Promise.allSettled([
      feeService.run(checking.id),
      recordTransfer({ memberId, fromId: checking.id, toId: savings.id, amountCents: 5_00 }),
    ]);
    const decisions = await FeeDecision.find({ accountId: checking._id }).sort({ month: 1 }).lean();
    expect(decisions.map(({ month }) => month)).toEqual(["2027-10", "2027-11"]);
    const after = await account(checking.id);
    expect(after.balanceCents).toBe(0);
    const november = decisions[1];
    if (november.result === FeeResult.Charged) {
      expect(results[1].status).toBe("rejected");
      expect(await Notification.countDocuments({ kind: NotificationKind.FeeCharged })).toBe(1);
    } else {
      expect(november.result).toBe(FeeResult.NotEnoughAvailable);
      expect(results[1].status).toBe("fulfilled");
      expect(await Notification.countDocuments({ kind: NotificationKind.FeeCharged })).toBe(0);
    }
    expect((await entriesOf(checking.id)).every(({ balanceAfterCents }) => balanceAfterCents >= 0)).toBe(true);
  });

  it("a posting racing the accrual across midnight: the accrual reads the day without it, and the posting commits dated the next day", async () => {
    await goTo("2027-10-15");
    const { checking, savings } = await openAccounts();
    await goTo("2027-10-16", 0, 0);
    await runJobs([JobName.InterestAccrual]);
    await goTo("2027-10-16", 23, 59);
    let release!: () => void;
    const paused = new Promise<void>((resolve) => (release = resolve));
    let reached!: () => void;
    const atWrite = new Promise<void>((resolve) => (reached = resolve));
    const original = Account.findOneAndUpdate.bind(Account);
    let first = true;
    const spy = vi.spyOn(Account, "findOneAndUpdate").mockImplementation(((...args: Parameters<typeof original>) => {
      const query = original(...args);
      const exec = query.exec.bind(query);
      query.exec = (async () => {
        if (first && String((args[0] as { _id?: unknown })?._id) === savings.id) {
          first = false;
          reached();
          await paused;
        }
        return exec();
      }) as typeof query.exec;
      return query;
    }) as typeof original);
    try {
      const posting = (async () => {
        const { ledgerService } = await import("@/lib/server/ledger/service");
        const { transferRequest } = await import("../../support/ledger");
        return ledgerService.transaction((session) => ledgerService.post(transferRequest(checking.id, savings.id, 1_000_00), session));
      })();
      await atWrite;
      await goTo("2027-10-17", 0, 1);
      await JobLock.deleteMany({});
      await runJobs([JobName.InterestAccrual]);
      release();
      const { journal } = await posting;
      expect(journal.effectiveDate).toBe("2027-10-17");
    } finally {
      spy.mockRestore();
    }
    const [day] = await InterestAccrual.find({ accountId: savings._id, date: "2027-10-16" }).lean();
    expect(day.endOfDayCents).toBe(DEPOSITS.savings);
    expect((await account(savings.id)).closedThrough).toBe("2027-10-16");
    const { problems } = await ledgerVerifier.run();
    expect(problems.filter((problem) => !/ without its transfer$/.test(problem))).toEqual([]);
    const { ledgerCheck } = await import("../../support/ledger");
    ledgerCheck.directPostings = true;
  });

  it("each job twice at once, and each account's steps twice at once: the same as once", async () => {
    await goTo("2027-10-15");
    const accounts = await Promise.all(Array.from({ length: 3 }, () => openAccounts()));
    await goTo("2027-12-02");
    const runs = await Promise.all([runJobs(MONTH_JOBS), runJobs(MONTH_JOBS)]);
    expect(runs.flat().some(({ status }) => status === "skipped")).toBe(true);
    await Promise.all(accounts.flatMap(({ checking, savings }) => [interestService.accrue(savings.id), interestService.accrue(savings.id), interestService.post(savings.id), interestService.post(savings.id), feeService.run(checking.id), feeService.run(checking.id)]));
    await JobLock.deleteMany({});
    await runJobs(MONTH_JOBS);
    for (const { checking, savings } of accounts) {
      expect(await accrualsOf(savings._id)).toHaveLength(48);
      expect((await postingsOf(savings._id)).map(({ month }) => month)).toEqual(["2027-10", "2027-11"]);
      expect((await FeeDecision.find({ accountId: checking._id }).lean()).map(({ month }) => month)).toEqual(["2027-10", "2027-11"]);
    }
    expect(await Journal.countDocuments({ type: JournalType.Interest })).toBe(6);
  });

  it("twenty savings accounts posting to INTEREST_EXPENSE at once: every one once, the internal account right", async () => {
    await goTo("2027-10-15");
    const accounts = await Promise.all(Array.from({ length: 20 }, () => openAccounts()));
    await goTo("2027-11-01", 2);
    await runJobs([JobName.InterestAccrual]);
    await Promise.all(accounts.map(({ savings }) => interestService.post(savings.id)));
    const gl = (await Account.findOne({ glCode: GlCode.InterestExpense }).lean())!;
    // 17 days of October at 547,945: 9,315,065 → $9.31 each.
    expect([gl.balanceCents, gl.version]).toEqual([20 * 931, 20]);
    expect((await LedgerEntry.find({ accountId: gl._id }).sort({ accountVersion: 1 }).lean()).map(({ accountVersion }) => accountVersion)).toEqual(Array.from({ length: 20 }, (_, n) => n + 1));
  });

  // Each set up so that the job has exactly one transaction to make.
  it.each([
    ["interest-accrual", JobName.InterestAccrual, ["interest_accruals", "accounts"]],
    ["interest-posting", JobName.InterestPosting, ["accounts", "journals", "ledger_entries", "audit_logs", "notifications", "interest_postings"]],
    ["monthly-fee", JobName.MonthlyFee, ["accounts", "journals", "ledger_entries", "audit_logs", "notifications", "fee_decisions"]],
  ] as const)("%s: a failure after each write leaves nothing behind, and the next run does it", async (_, name, collections) => {
    await goTo("2027-10-15");
    const { memberId, checking, savings } = await openAccounts();
    // $100.00 left in checking: November's fee is charged.
    await recordTransfer({ memberId, fromId: checking.id, toId: savings.id, amountCents: DEPOSITS.checking - 100_00 });
    if (name === JobName.InterestAccrual) {
      await goTo("2027-10-16", 0, 1);
    } else if (name === JobName.InterestPosting) {
      await goTo("2027-11-01", 0, 1);
      await runJobs([JobName.InterestAccrual]);
    } else {
      await goTo("2027-11-01", 0, 1);
      await run();
      await goTo("2027-12-01", 0, 1);
      await JobLock.deleteMany({});
      await runJobs([JobName.InterestAccrual, JobName.InterestPosting]);
    }
    const before = await everything();
    let writes = 0;
    for (let failAfter = 1; ; failAfter++) {
      await JobLock.deleteMany({});
      const { result, seen } = await withWrites(failAfter, () => runJobs([name]));
      expect(result[0].done + result[0].failed).toBe(1);
      if (result[0].failed === 0) {
        writes = seen.length;
        expect(new Set(seen)).toEqual(new Set(collections));
        break;
      }
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
      expect((await ledgerVerifier.run()).problems).toEqual([]);
    }
    expect(writes).toBeGreaterThan(1);
    if (name === JobName.InterestAccrual) expect(await accrualsOf(savings._id)).toHaveLength(1);
    if (name === JobName.InterestPosting) expect(await postingsOf(savings._id)).toMatchObject([{ month: "2027-10" }]);
    if (name === JobName.MonthlyFee) expect(await FeeDecision.findOne({ accountId: checking._id, month: "2027-11" }).lean()).toMatchObject({ result: FeeResult.Charged, feeCents: 500 });
  });
});
