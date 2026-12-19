import mongoose, { ClientSession, Types } from "mongoose";
import { AccountStatus, AccountType, GlCode } from "../account/enum";
import { AccountDocument, InterestAccountType } from "../account/interface";
import { accountService } from "../account/service";
import { AuditActorType } from "../audit/enum";
import { certificateRules } from "../certificate/rules";
import { clock } from "../clock/service";
import { JobName } from "../job/enum";
import { dayBalances } from "../ledger/day-balances";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType } from "../ledger/enum";
import { onDuplicateRetry } from "../ledger/error";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { calendarDate } from "../utils/calendar-date";
import { formatCents } from "../../../utils/money";
import { InterestAccrual, InterestPosting } from "./entity";
import { InterestPostingKind } from "./enum";
import { IFinalInterest, IInterestSummaryDto, IStatementInterestDto } from "./interface";
import { interestRules } from "./rules";

const MEMO = "Interest";
const TYPES: InterestAccountType[] = [AccountType.Savings, AccountType.Certificate];

// Savings and certificate interest (D57, D59, D62): the jobs
// `interest-accrual` and `interest-posting`, a certificate's final posting,
// and what the screens show. Each account and day, and each account and
// month, in its own transaction, from the state it expects: safe twice, at
// once, after a crash and after days with no run.
class InterestService {
  // Savings accounts and open certificates with a day that is over and not
  // accrued.
  public async dueAccruals(now: Date): Promise<string[]> {
    const yesterday = calendarDate.addDays(calendarDate.of(now), -1);
    const lists = await Promise.all(TYPES.map((type) => accountService.idsClosedBefore(type, yesterday)));
    return lists.flat();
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
      const account = await accountService.findForJob(id, TYPES, session);
      // After the first read, so no later date can be in this snapshot.
      const today = calendarDate.of(clock.now());
      if (!account || !this.earns(account)) return false;
      const date = this.nextDay(account);
      if (date >= today || this.waitsForMaturity(account, date)) return false;
      await this.accrueOn(account, date, session);
      await accountService.closeDay(account, date, session);
      return true;
    });
  }

  // Inside a certificate's close or maturity: every day before `before`
  // that the job hasn't accrued yet, each with its day close, so the final
  // posting is the same whether or not the job ran first (D62).
  public async accrueMissingIn(account: AccountDocument, before: string, session: ClientSession): Promise<void> {
    for (let date = this.nextDay(account); date < before; date = calendarDate.addDays(date, 1)) {
      await this.accrueOn(account, date, session);
      await accountService.closeDay(account, date, session);
    }
  }

  // Savings accounts and open certificates with a finished month not
  // posted yet.
  public async duePostings(now: Date): Promise<string[]> {
    const thisMonth = calendarDate.monthOf(calendarDate.of(now));
    const lists = await Promise.all(TYPES.map((type) => accountService.idsOpenedBefore(type, calendarDate.firstDay(thisMonth))));
    const due: string[] = [];
    for (const _id of lists.flat()) {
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
  // whatever it paid. A closed certificate's final posting paid it all.
  private async postMonth(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const account = await accountService.findForJob(id, TYPES, session);
      const today = calendarDate.of(clock.now());
      if (!account || !this.earns(account)) return false;
      const last = await InterestPosting.findOne({ accountId: account._id }, null, { session }).sort({ month: -1 }).lean();
      if (last?.kind === InterestPostingKind.Final) return false;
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
          [{ accountId: account._id, memberId: account.memberId, month, accruedMicros, carryInMicros, paidCents, carryOutMicros, journalId, postedOn: today, kind: InterestPostingKind.Monthly, createdAt: new Date() }],
          { session },
        ),
      );
      return true;
    });
  }

  // What a certificate's final posting would pay: every accrual not paid by
  // a monthly posting, plus the carry, rounded down; days before `before`
  // not accrued yet are worked out the same way without writing them. The
  // confirm dialog shows this; the close writes the days first and gets
  // the same figures (D62).
  public async finalInterest(account: AccountDocument, before: string, session?: ClientSession): Promise<IFinalInterest> {
    const last = await InterestPosting.findOne({ accountId: account._id, kind: mongoose.trusted({ $ne: InterestPostingKind.Final }) }, null, { session }).sort({ month: -1 }).lean();
    const [sum] = await InterestAccrual.aggregate<{ micros: number }>([
      { $match: { accountId: account._id, ...(last && { month: mongoose.trusted({ $gt: last.month }) }) } },
      { $group: { _id: null, micros: { $sum: "$accruedMicros" } } },
    ]).session(session ?? null);
    let accruedMicros = sum?.micros ?? 0;
    for (let date = this.nextDay(account); date < before; date = calendarDate.addDays(date, 1)) {
      accruedMicros += this.accrualFor(account, date, await dayBalances.on(account._id, date, session)).accruedMicros;
    }
    const carryInMicros = last?.carryOutMicros ?? 0;
    const { paidCents, carryOutMicros } = interestRules.pay(accruedMicros, carryInMicros);
    return { accruedMicros, carryInMicros, paidCents, notPaidMicros: carryOutMicros };
  }

  // A certificate's final posting, inside its close or maturity (D62):
  // missing days before `before` (today, or the maturity date when that
  // came first) first, then one journal dated today for what can be paid
  // and the record of what can't. Key `interest-final:<accountId>:<term>`.
  public async postFinalIn(account: AccountDocument, before: string, today: string, by: IInitiator, session: ClientSession): Promise<IFinalInterest & { journalId: Types.ObjectId | null }> {
    const certificate = account.certificate!;
    await this.accrueMissingIn(account, before, session);
    const final = await this.finalInterest(account, before, session);
    let journalId: Types.ObjectId | null = null;
    if (final.paidCents > 0) {
      const { journal, replayed } = await ledgerService.post(
        {
          type: JournalType.Interest,
          memo: MEMO,
          initiator: by,
          idempotencyKey: `interest-final:${account.id}:${certificate.term}`,
          entries: [
            { accountId: await accountService.internalId(GlCode.InterestExpense, session), side: EntrySide.Debit, amountCents: final.paidCents },
            { accountId: account.id, side: EntrySide.Credit, amountCents: final.paidCents, description: "Interest to date" },
          ],
        },
        session,
      );
      if (replayed) throw new Error("This certificate's final interest was posted without its close");
      journalId = journal._id;
    }
    await onDuplicateRetry("This certificate's final interest was recorded at the same moment", () =>
      InterestPosting.create(
        [
          {
            accountId: account._id,
            memberId: account.memberId,
            month: calendarDate.monthOf(today),
            accruedMicros: final.accruedMicros,
            carryInMicros: final.carryInMicros,
            paidCents: final.paidCents,
            carryOutMicros: 0,
            notPaidMicros: final.notPaidMicros,
            kind: InterestPostingKind.Final,
            term: certificate.term,
            journalId,
            postedOn: today,
            createdAt: new Date(),
          },
        ],
        { session },
      ),
    );
    return { ...final, journalId };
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
        body: `${formatCents(paidCents)} interest for ${calendarDate.monthName(month)} was paid into your ${account.type} ${accountService.maskedNumber(account)}.`,
        link: { type: NotificationLinkType.Statement, id: `${account.publicId}/${month}` },
        journalId: String(journal._id),
      },
      session,
    );
    return journal._id;
  }

  // The savings and certificate pages (D57, D60).
  public async summary(account: AccountDocument): Promise<IInterestSummaryDto> {
    const today = calendarDate.of(clock.now());
    const month = calendarDate.monthOf(today);
    const { rateBps, apyBps } = account.certificate ? account.certificate : interestRules.rateOn(today);
    const [[sum], last] = await Promise.all([
      InterestAccrual.aggregate<{ micros: number }>([{ $match: { accountId: account._id, month } }, { $group: { _id: null, micros: { $sum: "$accruedMicros" } } }]),
      InterestPosting.findOne({ accountId: account._id, month: mongoose.trusted({ $lt: month }) }).sort({ month: -1 }).lean(),
    ]);
    // Months that are over but not posted yet still count as earned.
    const unposted = await InterestAccrual.aggregate<{ micros: number }>([
      { $match: { accountId: account._id, month: mongoose.trusted({ $lt: month, ...(last && { $gt: last.month }) }) } },
      { $group: { _id: null, micros: { $sum: "$accruedMicros" } } },
    ]);
    const isOver = account.status === AccountStatus.Closed;
    const { paidCents } = interestRules.pay((sum?.micros ?? 0) + (unposted[0]?.micros ?? 0), last?.carryOutMicros ?? 0);
    const year = today.slice(0, 4);
    const [[paidThisYear], [paidSoFar]] = await Promise.all([this.interestPaid(account, `${year}-01-01`, `${year}-12-31`), this.interestPaid(account)]);
    return {
      rateBps,
      apyBps,
      earnedThisMonthCents: isOver ? 0 : paidCents,
      paidThisYearCents: paidThisYear?.cents ?? 0,
      paidSoFarCents: paidSoFar?.cents ?? 0,
    };
  }

  // What a savings or certificate statement says about its month (D57).
  public async forStatement(account: AccountDocument, month: string): Promise<IStatementInterestDto> {
    const posting = await InterestPosting.findOne({ accountId: account._id, month }).lean();
    if (posting) return { earnedCents: posting.paidCents, paidOn: posting.journalId ? posting.postedOn : null, isPending: false };
    const previous = await InterestPosting.findOne({ accountId: account._id, month: mongoose.trusted({ $lt: month }) }).sort({ month: -1 }).lean();
    const [sum] = await InterestAccrual.aggregate<{ micros: number }>([{ $match: { accountId: account._id, month } }, { $group: { _id: null, micros: { $sum: "$accruedMicros" } } }]);
    return { earnedCents: interestRules.pay(sum?.micros ?? 0, previous?.carryOutMicros ?? 0).paidCents, paidOn: null, isPending: account.status !== AccountStatus.Closed };
  }

  private interestPaid(account: AccountDocument, from?: string, to?: string) {
    return LedgerEntry.aggregate<{ cents: number }>([
      { $match: { accountId: account._id, side: EntrySide.Credit, ...(from && { effectiveDate: mongoose.trusted({ $gte: from, $lte: to }) }) } },
      { $lookup: { from: Journal.collection.name, localField: "journalId", foreignField: "_id", as: "journal" } },
      { $match: { "journal.type": JournalType.Interest } },
      { $group: { _id: null, cents: { $sum: "$amountCents" } } },
    ]);
  }

  // Savings always; a certificate while it is open (D62).
  private earns(account: AccountDocument) {
    return account.type === AccountType.Savings || account.status === AccountStatus.Open;
  }

  // A certificate's term ends on its maturity date: its days from then on
  // wait until the maturity job has renewed it, so they get the new term's
  // rate (D61). One that paid out has none.
  private waitsForMaturity(account: AccountDocument, date: string) {
    return Boolean(account.certificate && date >= account.certificate.maturesOn);
  }

  private nextDay(account: Pick<AccountDocument, "closedThrough" | "openedOn">) {
    return account.closedThrough ? calendarDate.addDays(account.closedThrough, 1) : account.openedOn;
  }

  private async accrueOn(account: AccountDocument, date: string, session: ClientSession) {
    const endOfDayCents = await dayBalances.on(account._id, date, session);
    const { rateBps, daysInYear, accruedMicros } = this.accrualFor(account, date, endOfDayCents);
    await onDuplicateRetry("This day was accrued at the same moment", () =>
      InterestAccrual.create(
        [{ accountId: account._id, memberId: account.memberId, date, month: calendarDate.monthOf(date), endOfDayCents, rateBps, daysInYear, accruedMicros, createdAt: new Date() }],
        { session },
      ),
    );
  }

  // Savings: the rate table on that day. A certificate: its term's locked
  // rate (D60).
  public accrualFor(account: Pick<AccountDocument, "certificate">, date: string, balanceCents: number) {
    if (!account.certificate) return interestRules.accrualOn(balanceCents, date);
    const term = certificateRules.termOn(account.certificate, date);
    if (!term) throw new Error("A certificate accrued a day before its first term");
    const daysInYear = calendarDate.daysInYear(date);
    return { rateBps: term.rateBps, daysInYear, accruedMicros: interestRules.accrual(balanceCents, term.rateBps, daysInYear) };
  }
}

export const interestService = new InterestService();
