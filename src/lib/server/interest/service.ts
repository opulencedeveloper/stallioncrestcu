import mongoose, { ClientSession, Types } from "mongoose";
import Account from "../account/entity";
import { AccountKind, AccountType, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditActorType } from "../audit/enum";
import { clock } from "../clock/service";
import { JobName } from "../job/enum";
import { dayBalances } from "../ledger/day-balances";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError, onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { calendarDate } from "../utils/calendar-date";
import { formatCents } from "../../../utils/money";
import { InterestAccrual, InterestPosting } from "./entity";
import { IInterestSummaryDto, IStatementInterestDto } from "./interface";
import { interestRules } from "./rules";

const MEMO = "Interest";
const savingsFilter = { kind: AccountKind.Member, type: AccountType.Savings };

// Savings interest (D57, D59): the jobs `interest-accrual` and
// `interest-posting`, and what the screens show. Each account and day, and
// each account and month, in its own transaction, from the state it
// expects: safe twice, at once, after a crash and after days with no run.
class InterestService {
  // Savings accounts with a day that is over and not accrued.
  public async dueAccruals(now: Date): Promise<string[]> {
    const yesterday = calendarDate.addDays(calendarDate.of(now), -1);
    const found = await Account.find({ ...savingsFilter, $or: [{ closedThrough: null }, { closedThrough: mongoose.trusted({ $lt: yesterday }) }] }, { _id: 1 }).sort({ _id: 1 }).lean();
    return found.map(({ _id }) => String(_id));
  }

  // Each missed day once, in date order, each from its own end-of-day
  // balance.
  public async accrue(id: string): Promise<boolean> {
    let didSomething = false;
    while (await this.accrueDay(id)) didSomething = true;
    return didSomething;
  }

  // One day: its record and the day close, together (D59). The close
  // writes the account's own document, so a posting dated that day that
  // commits at the same moment aborts one of the two, and the loser starts
  // over: the posting then gets the next day's date, the accrual the new
  // balance.
  private async accrueDay(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const account = await Account.findOne({ _id: id, ...savingsFilter }, null, { session }).lean();
      // After the first read, so no later date can be in this snapshot.
      const today = calendarDate.of(clock.now());
      if (!account) return false;
      const date = account.closedThrough ? calendarDate.addDays(account.closedThrough, 1) : account.openedOn;
      if (date >= today) return false;
      const endOfDayCents = await dayBalances.on(account._id, date, session);
      const { rateBps, daysInYear, accruedMicros } = interestRules.accrualOn(endOfDayCents, date);
      await onDuplicateRetry("This day was accrued at the same moment", () =>
        InterestAccrual.create(
          [{ accountId: account._id, memberId: account.memberId, date, month: calendarDate.monthOf(date), endOfDayCents, rateBps, daysInYear, accruedMicros, createdAt: new Date() }],
          { session },
        ),
      );
      const { modifiedCount } = await Account.updateOne({ _id: account._id, closedThrough: account.closedThrough ?? null }, { $set: { closedThrough: date } }, { session });
      if (modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account's day close moved at the same moment");
      return true;
    });
  }

  // Savings accounts with a finished month not posted yet.
  public async duePostings(now: Date): Promise<string[]> {
    const thisMonth = calendarDate.monthOf(calendarDate.of(now));
    const accounts = await Account.find({ ...savingsFilter, openedOn: mongoose.trusted({ $lt: calendarDate.firstDay(thisMonth) }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    const due: string[] = [];
    for (const { _id } of accounts) {
      const last = await InterestPosting.findOne({ accountId: _id }, { month: 1 }).sort({ month: -1 }).lean();
      if (!last || calendarDate.nextMonth(last.month) < thisMonth) due.push(String(_id));
    }
    return due;
  }

  // Each missed month once, in order, each dated the day it really posts.
  public async post(id: string): Promise<boolean> {
    let didSomething = false;
    while (await this.postMonth(id)) didSomething = true;
    return didSomething;
  }

  // One month: its accruals plus the carry, paid in whole cents, rounded
  // down; the rest carried. One journal at most, and the month's record
  // whatever it paid.
  private async postMonth(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const account = await Account.findOne({ _id: id, ...savingsFilter }, null, { session }).select("+accountNumber");
      const today = calendarDate.of(clock.now());
      if (!account) return false;
      const last = await InterestPosting.findOne({ accountId: account._id }, null, { session }).sort({ month: -1 }).lean();
      const month = last ? calendarDate.nextMonth(last.month) : calendarDate.monthOf(account.openedOn);
      if (month >= calendarDate.monthOf(today)) return false;
      // Every day of it accrued first (the accrual job runs before this one).
      if (!account.closedThrough || account.closedThrough < calendarDate.lastDay(month)) return false;
      const [sum] = await InterestAccrual.aggregate<{ micros: number; days: number }>([
        { $match: { accountId: account._id, month } },
        { $group: { _id: null, micros: { $sum: "$accruedMicros" }, days: { $sum: 1 } } },
      ]).session(session);
      const accruedMicros = sum?.micros ?? 0;
      const carryInMicros = last?.carryOutMicros ?? 0;
      const { paidCents, carryOutMicros } = interestRules.pay(accruedMicros, carryInMicros);
      const journalId = paidCents > 0 ? await this.postJournal(account, month, paidCents, session) : null;
      await onDuplicateRetry("This month was posted at the same moment", () =>
        InterestPosting.create(
          [{ accountId: account._id, memberId: account.memberId, month, accruedMicros, carryInMicros, paidCents, carryOutMicros, journalId, postedOn: today, createdAt: new Date() }],
          { session },
        ),
      );
      return true;
    });
  }

  private async postJournal(account: AccountDocument, month: string, paidCents: number, session: ClientSession): Promise<Types.ObjectId> {
    const description = `Interest for ${calendarDate.monthName(month)}`;
    const { journal, replayed } = await ledgerService.post(
      {
        type: JournalType.Interest,
        memo: MEMO,
        initiator: { type: AuditActorType.Job, id: JobName.InterestPosting },
        idempotencyKey: `interest:${account.id}:${month}`,
        entries: [
          { accountId: await accountService.internalId(GlCode.InterestExpense, session), side: EntrySide.Debit, amountCents: paidCents },
          { accountId: account.id, side: EntrySide.Credit, amountCents: paidCents, description },
        ],
      },
      session,
    );
    // Can't happen: the journal and the month's record commit together.
    if (replayed) throw new Error("This month's interest was posted without its record");
    await notificationService.notify(
      {
        memberId: String(account.memberId),
        kind: NotificationKind.InterestPaid,
        title: "Interest paid",
        body: `${formatCents(paidCents)} interest for ${calendarDate.monthName(month)} was paid into your savings ${accountService.maskedNumber(account)}.`,
        link: { type: NotificationLinkType.Statement, id: `${account.publicId}/${month}` },
        journalId: String(journal._id),
      },
      session,
    );
    return journal._id;
  }

  // The savings page (D57).
  public async summary(account: AccountDocument): Promise<IInterestSummaryDto> {
    const today = calendarDate.of(clock.now());
    const month = calendarDate.monthOf(today);
    const { rateBps, apyBps } = interestRules.rateOn(today);
    const [[sum], last] = await Promise.all([
      InterestAccrual.aggregate<{ micros: number }>([{ $match: { accountId: account._id, month } }, { $group: { _id: null, micros: { $sum: "$accruedMicros" } } }]),
      InterestPosting.findOne({ accountId: account._id, month: mongoose.trusted({ $lt: month }) }).sort({ month: -1 }).lean(),
    ]);
    // Months that are over but not posted yet still count as earned.
    const unposted = await InterestAccrual.aggregate<{ micros: number }>([
      { $match: { accountId: account._id, month: mongoose.trusted({ $lt: month, ...(last && { $gt: last.month }) }) } },
      { $group: { _id: null, micros: { $sum: "$accruedMicros" } } },
    ]);
    const { paidCents: earnedThisMonthCents } = interestRules.pay((sum?.micros ?? 0) + (unposted[0]?.micros ?? 0), last?.carryOutMicros ?? 0);
    const year = today.slice(0, 4);
    const [paid] = await LedgerEntry.aggregate<{ cents: number }>([
      { $match: { accountId: account._id, side: EntrySide.Credit, effectiveDate: mongoose.trusted({ $gte: `${year}-01-01`, $lte: `${year}-12-31` }) } },
      { $lookup: { from: Journal.collection.name, localField: "journalId", foreignField: "_id", as: "journal" } },
      { $match: { "journal.type": JournalType.Interest } },
      { $group: { _id: null, cents: { $sum: "$amountCents" } } },
    ]);
    return { rateBps, apyBps, earnedThisMonthCents, paidThisYearCents: paid?.cents ?? 0 };
  }

  // What a savings statement says about its month (D57).
  public async forStatement(account: AccountDocument, month: string): Promise<IStatementInterestDto> {
    const posting = await InterestPosting.findOne({ accountId: account._id, month }).lean();
    if (posting) return { earnedCents: posting.paidCents, paidOn: posting.journalId ? posting.postedOn : null, isPending: false };
    const previous = await InterestPosting.findOne({ accountId: account._id, month: mongoose.trusted({ $lt: month }) }).sort({ month: -1 }).lean();
    const [sum] = await InterestAccrual.aggregate<{ micros: number }>([{ $match: { accountId: account._id, month } }, { $group: { _id: null, micros: { $sum: "$accruedMicros" } } }]);
    return { earnedCents: interestRules.pay(sum?.micros ?? 0, previous?.carryOutMicros ?? 0).paidCents, paidOn: null, isPending: true };
  }
}

export const interestService = new InterestService();
