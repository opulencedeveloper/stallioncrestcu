import mongoose, { ClientSession } from "mongoose";
import config from "../config";
import { AccountKind, AccountStatus, AccountType, GlCode } from "../account/enum";
import { IAccount } from "../account/interface";
import { AuditAction } from "../audit/enum";
import AuditLog from "../audit/entity";
import Card from "../card/entity";
import { CardStatus } from "../card/enum";
import FeeDecision from "../fee/entity";
import { FeeResult } from "../fee/enum";
import { feeRules } from "../fee/rules";
import { certificateRules } from "../certificate/rules";
import { InterestAccrual, InterestPosting } from "../interest/entity";
import { InterestPostingKind } from "../interest/enum";
import { interestRules } from "../interest/rules";
import Notification from "../notification/entity";
import { NotificationKind } from "../notification/enum";
import { clock } from "../clock/service";
import { calendarDate } from "../utils/calendar-date";
import { EntrySide, JournalType } from "./enum";

export interface MonthAccount {
  name: string;
  account: IAccount;
}
export interface MonthJournal {
  reference: string;
  type: JournalType;
}
export interface Move {
  accountId: string;
  side: EntrySide;
  amountCents: number;
}
// Each account's running balance after each entry, in version order (which
// is date order, D36).
export type DaySeries = Map<string, { date: string; balanceCents: number }[]>;

// The kinds that tell of money that moved: each points at its journal (D55).
const MONEY_KINDS = [
  NotificationKind.MoneyReceived,
  NotificationKind.TransferPosted,
  NotificationKind.BillPaymentDelivered,
  NotificationKind.InterestPaid,
  NotificationKind.FeeCharged,
  NotificationKind.TransactionReversed,
  NotificationKind.DisputeProvisionalCredit,
  NotificationKind.DisputeResolvedForMember,
  NotificationKind.CashDeposit,
  NotificationKind.CashWithdrawal,
];

// The part of ledger:verify about Phase 5A (architecture.md §4 rule 7):
// interest accruals and postings, monthly fee decisions, cards and the
// journals of money notifications. Everything is worked out again from the
// entries. Reads only, from the caller's snapshot.
class MonthVerifier {
  // `penaltyCents`: the early withdrawal penalties the certificate check
  // worked out, which FEE_INCOME holds too (D62), less the fees reversed
  // (D75).
  public async run(accounts: Map<string, MonthAccount>, journals: Map<string, MonthJournal>, moves: Map<string, Move[]>, series: DaySeries, session: ClientSession, penaltyCents = 0) {
    const problems: string[] = [];
    const notes: string[] = [];
    const glId = (code: GlCode) => [...accounts].find(([, { account }]) => account.glCode === code)?.[0];
    await this.interest(accounts, journals, moves, series, glId(GlCode.InterestExpense), problems, notes, session);
    await this.fees(accounts, journals, moves, series, glId(GlCode.FeeIncome), problems, session, penaltyCents);
    const cards = await this.cards(accounts, problems, notes, session);
    const moneyNotifications = await this.notifications(journals, problems, session);
    return { problems, notes, cards, moneyNotifications };
  }

  private async interest(
    accounts: Map<string, MonthAccount>,
    journals: Map<string, MonthJournal>,
    moves: Map<string, Move[]>,
    series: DaySeries,
    expenseId: string | undefined,
    problems: string[],
    notes: string[],
    session: ClientSession,
  ) {
    const today = calendarDate.of(clock.now());
    const accrued = new Map<string, Map<string, number>>();
    const dates = new Map<string, string[]>();
    for await (const accrual of InterestAccrual.find({}, null, { session }).sort({ accountId: 1, date: 1 }).lean().cursor()) {
      const id = String(accrual.accountId);
      const known = accounts.get(id);
      const where = `${known?.name ?? "An unknown account"}, interest for ${accrual.date}`;
      if (!known || !this.earns(known.account)) {
        problems.push(`${where}: accrued on an account that isn't a member's savings or certificate`);
        continue;
      }
      const balanceCents = this.balanceOn(series.get(id), accrual.date);
      const expected = this.accrualOn(known.account, balanceCents, accrual.date);
      if (!expected) {
        problems.push(`${where}: accrued outside the certificate's terms`);
        continue;
      }
      if (accrual.endOfDayCents !== balanceCents) problems.push(`${where}: the balance used is ${accrual.endOfDayCents}, the end of that day was ${balanceCents}`);
      if (accrual.rateBps !== expected.rateBps || accrual.daysInYear !== expected.daysInYear) problems.push(`${where}: the rate or the days in the year are wrong`);
      if (accrual.accruedMicros !== expected.accruedMicros) problems.push(`${where}: accrued ${accrual.accruedMicros}, the balance gives ${expected.accruedMicros}`);
      if (accrual.date >= today) problems.push(`${where}: accrued before the day was over`);
      if (accrual.month !== calendarDate.monthOf(accrual.date)) problems.push(`${where}: filed under the month ${accrual.month}`);
      if (String(accrual.memberId) !== String(known.account.memberId)) problems.push(`${where}: filed under another member`);
      const months = accrued.get(id) ?? new Map<string, number>();
      months.set(accrual.month, (months.get(accrual.month) ?? 0) + accrual.accruedMicros);
      accrued.set(id, months);
      dates.set(id, [...(dates.get(id) ?? []), accrual.date]);
    }
    // Every day from the opening to the day close, each once (D57, D59).
    for (const [id, days] of dates) {
      const { name, account } = accounts.get(id)!;
      let expected = account.openedOn;
      for (const date of days) {
        if (date !== expected) {
          problems.push(`${name}: interest for ${expected} is missing or out of order (found ${date})`);
          break;
        }
        expected = calendarDate.addDays(date, 1);
      }
      if (days.at(-1) !== account.closedThrough) problems.push(`${name}: interest accrued through ${days.at(-1)}, the day close is ${account.closedThrough ?? "not set"}`);
    }
    // Days that are over and not accrued yet wait for the next run of
    // interest-accrual: not a mistake, but said.
    for (const [id, { name, account }] of accounts) {
      if (!this.earns(account) || account.status === AccountStatus.Closed) continue;
      const from = dates.get(id)?.length ? calendarDate.addDays(dates.get(id)!.at(-1)!, 1) : account.openedOn;
      // A certificate's days from its maturity wait for certificate-maturity.
      const until = account.certificate && account.certificate.maturesOn < today ? account.certificate.maturesOn : today;
      let waiting = 0;
      for (let date = from; date < until; date = calendarDate.addDays(date, 1)) waiting += 1;
      if (waiting) notes.push(`${name}: ${waiting} day(s) waiting for interest-accrual`);
    }

    const posted = new Set<string>();
    let paidTotal = 0;
    let previous: { id: string; month: string; carryOutMicros: number; isFinal: boolean } | null = null;
    for await (const posting of InterestPosting.find({}, null, { session }).sort({ accountId: 1, month: 1, kind: -1 }).lean().cursor()) {
      const id = String(posting.accountId);
      const known = accounts.get(id);
      const where = `${known?.name ?? "An unknown account"}, interest for ${posting.month}`;
      if (!known || !this.earns(known.account)) {
        problems.push(`${where}: posted to an account that isn't a member's savings or certificate`);
        continue;
      }
      const isFirst: boolean = previous?.id !== id;
      if (!isFirst && previous!.isFinal) problems.push(`${where}: posted after the final interest`);
      // A certificate's final posting (D62): every accrual after the last
      // month posted, with its carry; what isn't a whole cent is recorded,
      // not paid.
      if (posting.kind === InterestPostingKind.Final) {
        const certificate = known.account.certificate;
        if (!certificate) problems.push(`${where}: a final posting on savings`);
        else if (certificate.closedOn && posting.month !== calendarDate.monthOf(certificate.closedOn)) problems.push(`${where}: the final posting is filed under ${posting.month}, closed ${certificate.closedOn}`);
        const after = isFirst ? "" : previous!.month;
        let sum = 0;
        for (const [month, micros] of accrued.get(id) ?? []) if (month > after) sum += micros;
        const carryIn = isFirst ? 0 : previous!.carryOutMicros;
        if (posting.accruedMicros !== sum) problems.push(`${where}: ${posting.accruedMicros} accrued at the close, the days add up to ${sum}`);
        if (posting.carryInMicros !== carryIn) problems.push(`${where}: carried in ${posting.carryInMicros}, the month before left ${carryIn}`);
        const pay = interestRules.pay(posting.accruedMicros, posting.carryInMicros);
        if (posting.paidCents !== pay.paidCents || (posting.notPaidMicros ?? 0) !== pay.carryOutMicros || posting.carryOutMicros !== 0) {
          problems.push(`${where}: the final posting paid ${posting.paidCents} and left ${posting.notPaidMicros} unpaid, expected ${pay.paidCents} and ${pay.carryOutMicros}`);
        }
        this.checkJournal(where, posting.journalId, posting.paidCents, JournalType.Interest, id, EntrySide.Credit, journals, moves, posted, problems);
        paidTotal += posting.paidCents;
        previous = { id, month: posting.month, carryOutMicros: 0, isFinal: true };
        continue;
      }
      const expectedMonth: string = isFirst ? calendarDate.monthOf(known.account.openedOn) : calendarDate.nextMonth(previous!.month);
      if (posting.month !== expectedMonth) problems.push(`${where}: expected the month ${expectedMonth} next`);
      const carryIn = isFirst ? 0 : previous!.carryOutMicros;
      if (posting.carryInMicros !== carryIn) problems.push(`${where}: carried in ${posting.carryInMicros}, the month before left ${carryIn}`);
      const sum = accrued.get(id)?.get(posting.month) ?? 0;
      if (posting.accruedMicros !== sum) problems.push(`${where}: ${posting.accruedMicros} accrued, the days add up to ${sum}`);
      const pay = interestRules.pay(posting.accruedMicros, posting.carryInMicros);
      if (posting.paidCents !== pay.paidCents || posting.carryOutMicros !== pay.carryOutMicros) problems.push(`${where}: paid ${posting.paidCents} and carried ${posting.carryOutMicros}, expected ${pay.paidCents} and ${pay.carryOutMicros}`);
      if (!known.account.closedThrough || known.account.closedThrough < calendarDate.lastDay(posting.month)) problems.push(`${where}: posted before its last day was closed`);
      this.checkJournal(where, posting.journalId, posting.paidCents, JournalType.Interest, id, EntrySide.Credit, journals, moves, posted, problems);
      paidTotal += posting.paidCents;
      previous = { id, month: posting.month, carryOutMicros: posting.carryOutMicros, isFinal: false };
    }
    this.checkUnmatched(JournalType.Interest, "no month's interest record", journals, posted, problems);
    this.checkGl(GlCode.InterestExpense, expenseId, EntrySide.Debit, paidTotal, "the interest paid", moves, problems);
  }

  private async fees(
    accounts: Map<string, MonthAccount>,
    journals: Map<string, MonthJournal>,
    moves: Map<string, Move[]>,
    series: DaySeries,
    incomeId: string | undefined,
    problems: string[],
    session: ClientSession,
    penaltyCents: number,
  ) {
    const audited = new Set<string>();
    for await (const record of AuditLog.find({ action: AuditAction.FeeDecided }, { details: 1 }, { session }).lean().cursor()) {
      const decision = (record.details as { decision?: string } | undefined)?.decision;
      if (decision) audited.add(decision);
    }
    const charged = new Set<string>();
    let feeTotal = 0;
    let previous: { id: string; month: string } | null = null;
    for await (const decision of FeeDecision.find({}, null, { session }).sort({ accountId: 1, month: 1 }).lean().cursor()) {
      const id = String(decision.accountId);
      const known = accounts.get(id);
      const where = `${known?.name ?? "An unknown account"}, the fee for ${decision.month}`;
      if (!known || known.account.kind !== AccountKind.Member || known.account.type !== AccountType.Checking) {
        problems.push(`${where}: decided for an account that isn't a member's checking`);
        continue;
      }
      const isFirst: boolean = previous?.id !== id;
      const expectedMonth: string = isFirst ? calendarDate.monthOf(known.account.openedOn) : calendarDate.nextMonth(previous!.month);
      if (decision.month !== expectedMonth) problems.push(`${where}: expected the month ${expectedMonth} next`);
      const days = calendarDate.daysInMonth(decision.month);
      if (decision.days !== days) problems.push(`${where}: counted ${decision.days} days, the month has ${days}`);
      const isOpeningMonth = decision.month === calendarDate.monthOf(known.account.openedOn);
      if (isOpeningMonth) {
        if (decision.result !== FeeResult.OpeningMonth) problems.push(`${where}: the opening month decided ${decision.result}`);
      } else {
        const sum = this.balanceSum(series.get(id), decision.month);
        if (decision.balanceSumCents !== sum) problems.push(`${where}: the end-of-day balances add up to ${sum}, the decision used ${decision.balanceSumCents}`);
        if (decision.averageCents !== Math.floor(sum / days)) problems.push(`${where}: the average shown is ${decision.averageCents}`);
        const met = feeRules.isBalanceMet(sum, days);
        const allowed = met ? [FeeResult.BalanceMet] : [FeeResult.Charged, FeeResult.NotEnoughAvailable, FeeResult.AccountNotOpen];
        if (!allowed.includes(decision.result)) problems.push(`${where}: decided ${decision.result} with ${met ? "the balance met" : "the balance below the line"}`);
        if (decision.result === FeeResult.NotEnoughAvailable && decision.availableCents >= config.fees.monthlyCents) problems.push(`${where}: not charged with ${decision.availableCents} available`);
        if (!known.account.closedThrough || known.account.closedThrough < calendarDate.lastDay(decision.month)) problems.push(`${where}: decided before its last day was closed`);
      }
      const feeCents = decision.result === FeeResult.Charged ? config.fees.monthlyCents : 0;
      if (decision.feeCents !== feeCents) problems.push(`${where}: a fee of ${decision.feeCents} for ${decision.result}`);
      this.checkJournal(where, decision.journalId, decision.feeCents, JournalType.Fee, id, EntrySide.Debit, journals, moves, charged, problems);
      if (!audited.has(String(decision._id))) problems.push(`${where}: no audit record`);
      feeTotal += decision.feeCents;
      previous = { id, month: decision.month };
    }
    this.checkUnmatched(JournalType.Fee, "no fee decision", journals, charged, problems);
    this.checkGl(GlCode.FeeIncome, incomeId, EntrySide.Credit, feeTotal + penaltyCents, "the fees charged and the certificate penalties", moves, problems);
  }

  // One current card for each open checking account; a lost card has
  // exactly one replacement, which points back at it (D56).
  private async cards(accounts: Map<string, MonthAccount>, problems: string[], notes: string[], session: ClientSession) {
    const issued = new Set<string>();
    for await (const record of AuditLog.find({ action: AuditAction.CardIssued }, { target: 1 }, { session }).lean().cursor()) {
      if (record.target) issued.add(record.target.id);
    }
    const all = await Card.find({}, null, { session }).lean();
    const byId = new Map(all.map((card) => [String(card._id), card]));
    const current = new Map<string, number>();
    const anyCard = new Set<string>();
    for (const card of all) {
      const id = String(card._id);
      const known = accounts.get(String(card.accountId));
      const where = `Card ••${card.last4} (${known?.name ?? "an unknown account"})`;
      anyCard.add(String(card.accountId));
      if (!known || known.account.kind !== AccountKind.Member || known.account.type !== AccountType.Checking) problems.push(`${where}: on an account that isn't a member's checking`);
      else if (String(known.account.memberId) !== String(card.memberId)) problems.push(`${where}: filed under another member`);
      if (!/^\d{4}$/.test(card.last4)) problems.push(`${where}: the last 4 aren't four digits`);
      if (!issued.has(id)) problems.push(`${where}: no audit record of its issue`);
      const isCurrent = card.current === true;
      if (isCurrent !== (card.status !== CardStatus.Lost)) problems.push(`${where}: ${card.status} but ${isCurrent ? "" : "not "}current`);
      if (isCurrent) current.set(String(card.accountId), (current.get(String(card.accountId)) ?? 0) + 1);
      if (card.status === CardStatus.Lost) {
        const replacement = card.replacedById ? byId.get(String(card.replacedById)) : undefined;
        if (!replacement) problems.push(`${where}: reported lost without a replacement`);
        else if (String(replacement.replacesCardId) !== id) problems.push(`${where}: its replacement doesn't point back at it`);
        else if (String(replacement.accountId) !== String(card.accountId)) problems.push(`${where}: replaced on another account`);
      } else if (card.replacedById) {
        problems.push(`${where}: ${card.status} but replaced`);
      }
      if (card.replacesCardId) {
        const replaced = byId.get(String(card.replacesCardId));
        if (!replaced || String(replaced.replacedById) !== id) problems.push(`${where}: replaces a card that doesn't name it`);
      }
    }
    for (const [id, { name, account }] of accounts) {
      if (account.kind !== AccountKind.Member || account.type !== AccountType.Checking) continue;
      const count = current.get(id) ?? 0;
      if (count > 1) problems.push(`${name}: ${count} current cards`);
      // Members from before Phase 5A get theirs at their next sign-in.
      else if (count === 0 && !anyCard.has(id)) notes.push(`${name}: waiting for its card (issued at the next sign-in)`);
      else if (count === 0) problems.push(`${name}: no current card`);
    }
    return all.length;
  }

  private async notifications(journals: Map<string, MonthJournal>, problems: string[], session: ClientSession) {
    let count = 0;
    for await (const notification of Notification.find({ kind: mongoose.trusted({ $in: MONEY_KINDS }) }, { kind: 1, journalId: 1 }, { session }).lean().cursor()) {
      count += 1;
      if (!notification.journalId || !journals.has(String(notification.journalId))) problems.push(`A ${notification.kind} notification (${String(notification._id)}) has no journal`);
    }
    return count;
  }

  private checkJournal(
    where: string,
    journalId: unknown,
    amountCents: number,
    type: JournalType,
    accountId: string,
    side: EntrySide,
    journals: Map<string, MonthJournal>,
    moves: Map<string, Move[]>,
    seen: Set<string>,
    problems: string[],
  ) {
    if (amountCents === 0) {
      if (journalId) problems.push(`${where}: a journal for nothing`);
      return;
    }
    const id = journalId ? String(journalId) : null;
    const journal = id ? journals.get(id) : undefined;
    if (!id || !journal) {
      problems.push(`${where}: ${amountCents} without its journal`);
      return;
    }
    if (seen.has(id)) problems.push(`${where}: shares journal ${journal.reference} with another month`);
    seen.add(id);
    if (journal.type !== type) problems.push(`${where}: journal ${journal.reference} is a ${journal.type}`);
    const own = (moves.get(id) ?? []).filter((move) => move.accountId === accountId && move.side === side);
    if (own.length !== 1 || own[0].amountCents !== amountCents) problems.push(`${where}: journal ${journal.reference} doesn't move ${amountCents} on the account`);
  }

  private checkUnmatched(type: JournalType, what: string, journals: Map<string, MonthJournal>, seen: Set<string>, problems: string[]) {
    for (const [id, journal] of journals) if (journal.type === type && !seen.has(id)) problems.push(`Journal ${journal.reference}: ${what}`);
  }

  // The internal account holds exactly what the records say went through it.
  private checkGl(code: GlCode, glId: string | undefined, side: EntrySide, expected: number, what: string, moves: Map<string, Move[]>, problems: string[]) {
    let net = 0;
    if (glId) for (const list of moves.values()) for (const move of list) if (move.accountId === glId) net += move.side === side ? move.amountCents : -move.amountCents;
    if (net !== expected) problems.push(`Internal account ${code}: moved ${net}, ${what} add up to ${expected}`);
  }

  // Savings, and share certificates (D60).
  private earns(account: IAccount) {
    return account.kind === AccountKind.Member && (account.type === AccountType.Savings || account.type === AccountType.Certificate);
  }

  // Savings: the rate table on that day. A certificate: the locked rate of
  // the term the day belongs to, never a day from that term's maturity on
  // while it waits, nor a day from its close.
  private accrualOn(account: IAccount, balanceCents: number, date: string) {
    if (!account.certificate) return interestRules.accrualOn(balanceCents, date);
    const term = certificateRules.termOn(account.certificate, date);
    if (!term || date >= term.maturesOn || (account.certificate.closedOn && date >= account.certificate.closedOn)) return null;
    const daysInYear = calendarDate.daysInYear(date);
    return { rateBps: term.rateBps, daysInYear, accruedMicros: interestRules.accrual(balanceCents, term.rateBps, daysInYear) };
  }

  // The end-of-day balance: after the last entry dated that day or before.
  private balanceOn(list: { date: string; balanceCents: number }[] | undefined, date: string) {
    let low = 0;
    let high = list?.length ?? 0;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (list![mid].date <= date) low = mid + 1;
      else high = mid;
    }
    return low ? list![low - 1].balanceCents : 0;
  }

  private balanceSum(list: { date: string; balanceCents: number }[] | undefined, month: string) {
    let sum = 0;
    const last = calendarDate.lastDay(month);
    for (let date = calendarDate.firstDay(month); date <= last; date = calendarDate.addDays(date, 1)) sum += this.balanceOn(list, date);
    return sum;
  }
}

export const monthVerifier = new MonthVerifier();
