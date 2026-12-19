import { ClientSession } from "mongoose";
import config from "../config";
import { AccountKind, AccountStatus, AccountType, CertificateTermResult, GlCode } from "../account/enum";
import { IAccount } from "../account/interface";
import { InterestPosting } from "../interest/entity";
import { InterestPostingKind } from "../interest/enum";
import { EntrySide, JournalType } from "../ledger/enum";
import { calendarDate } from "../utils/calendar-date";
import { certificateRules } from "./rules";

interface Known {
  name: string;
  account: IAccount;
}
interface KnownJournal {
  reference: string;
  type: JournalType;
  effectiveDate: string;
}
interface Move {
  accountId: string;
  side: EntrySide;
  amountCents: number;
}
type Series = Map<string, { date: string; balanceCents: number }[]>;

// The journals that may touch a certificate, and the side each takes on it.
const ALLOWED: Partial<Record<JournalType, EntrySide>> = {
  [JournalType.CertificateOpen]: EntrySide.Credit,
  [JournalType.Interest]: EntrySide.Credit,
  [JournalType.CertificatePenalty]: EntrySide.Debit,
  [JournalType.CertificatePayout]: EntrySide.Debit,
};
const OWN_TYPES = [JournalType.CertificateOpen, JournalType.CertificatePenalty, JournalType.CertificatePayout];
const CLOSED_RESULTS = [CertificateTermResult.PaidOut, CertificateTermResult.ClosedEarly, CertificateTermResult.ClosedInGrace];

// The part of ledger:verify about share certificates (architecture.md §4
// rule 7, D60-D62): the terms and their dates, the journals each may have,
// the opening, the penalty and the payout worked out again, and at most 5
// open. Reads only, from the caller's snapshot.
class CertificateVerifier {
  public async run(accounts: Map<string, Known>, journals: Map<string, KnownJournal>, moves: Map<string, Move[]>, series: Series, session: ClientSession) {
    const problems: string[] = [];
    const feeIncomeId = [...accounts].find(([, { account }]) => account.glCode === GlCode.FeeIncome)?.[0];
    // Each certificate's moves, by journal.
    const byCertificate = new Map<string, { journalId: string; journal: KnownJournal; own: Move; others: Move[] }[]>();
    const seen = new Set<string>();
    for (const [journalId, list] of moves) {
      const journal = journals.get(journalId);
      if (!journal) continue;
      for (const move of list) {
        if (accounts.get(move.accountId)?.account.type !== AccountType.Certificate) continue;
        seen.add(journalId);
        byCertificate.set(move.accountId, [...(byCertificate.get(move.accountId) ?? []), { journalId, journal, own: move, others: list.filter((other) => other !== move) }]);
      }
    }
    for (const [id, journal] of journals) if (OWN_TYPES.includes(journal.type) && !seen.has(id)) problems.push(`Journal ${journal.reference}: a ${journal.type} without a certificate`);

    const finals = new Map<string, { term: number }[]>();
    for await (const posting of InterestPosting.find({ kind: InterestPostingKind.Final }, { accountId: 1, term: 1 }, { session }).lean().cursor()) {
      const id = String(posting.accountId);
      finals.set(id, [...(finals.get(id) ?? []), { term: posting.term ?? 0 }]);
    }

    const openPerMember = new Map<string, number[]>();
    let certificates = 0;
    let penaltyCents = 0;
    for (const [id, { name, account }] of accounts) {
      if (account.type !== AccountType.Certificate) continue;
      certificates += 1;
      const certificate = account.certificate;
      if (account.kind !== AccountKind.Member || !account.memberId || !certificate) {
        problems.push(`${name}: a certificate without its member or its terms`);
        continue;
      }
      const memberId = String(account.memberId);
      const ownMember = (accountId: string) => {
        const other = accounts.get(accountId)?.account;
        return Boolean(other && other.kind === AccountKind.Member && String(other.memberId) === memberId && [AccountType.Checking, AccountType.Savings].includes(other.type));
      };

      // The terms, one after the other.
      const terms = certificate.terms;
      if (!terms.length) problems.push(`${name}: no terms`);
      terms.forEach((term, index) => {
        const where = `${name}, term ${term.term}`;
        if (term.term !== index + 1) problems.push(`${where}: expected term ${index + 1}`);
        const previous = terms[index - 1];
        const startedOn = previous ? previous.maturesOn : account.openedOn;
        if (term.startedOn !== startedOn) problems.push(`${where}: started ${term.startedOn}, expected ${startedOn}`);
        if (term.maturesOn !== certificateRules.maturityOf(term.startedOn)) problems.push(`${where}: matures ${term.maturesOn}, 12 months from ${term.startedOn} is ${certificateRules.maturityOf(term.startedOn)}`);
        const rate = certificateRules.rateOn(term.startedOn);
        if (term.rateBps !== rate.rateBps || term.apyBps !== rate.apyBps) problems.push(`${where}: locked ${term.rateBps} bps (APY ${term.apyBps}), that day's rate is ${rate.rateBps} (APY ${rate.apyBps})`);
        if (previous) {
          if (previous.result !== CertificateTermResult.Renewed || previous.endedOn !== previous.maturesOn) problems.push(`${where}: follows a term that didn't renew at its maturity`);
          const balance = this.balanceOn(series.get(id), calendarDate.addDays(term.startedOn, -1));
          if (term.startingBalanceCents !== balance) problems.push(`${where}: started with ${term.startingBalanceCents}, the balance the day before was ${balance}`);
        }
        const isLast = index === terms.length - 1;
        if (!isLast && term.result !== CertificateTermResult.Renewed) problems.push(`${where}: ${term.result ?? "not ended"} but another term follows`);
      });
      const last = terms.at(-1);
      if (!last) continue;
      const current = { term: certificate.term, startedOn: certificate.startedOn, maturesOn: certificate.maturesOn, rateBps: certificate.rateBps, apyBps: certificate.apyBps, startingBalanceCents: certificate.startingBalanceCents };
      const fromTerm = { term: last.term, startedOn: last.startedOn, maturesOn: last.maturesOn, rateBps: last.rateBps, apyBps: last.apyBps, startingBalanceCents: last.startingBalanceCents };
      if (JSON.stringify(current) !== JSON.stringify(fromTerm)) problems.push(`${name}: the current term doesn't match its record`);
      const grace = last.term > 1 ? certificateRules.graceEndOf(last.startedOn) : null;
      if (certificate.graceEndsOn !== grace) problems.push(`${name}: the grace period ends ${certificate.graceEndsOn ?? "never"}, expected ${grace ?? "none"}`);

      // Its journals: only these four, each on its own side.
      const list = byCertificate.get(id) ?? [];
      for (const { journal, own } of list) {
        if (ALLOWED[journal.type] !== own.side) problems.push(`Journal ${journal.reference}: a ${journal.type} ${own.side} on certificate ${name}`);
      }
      const opens = list.filter(({ journal }) => journal.type === JournalType.CertificateOpen);
      const penalties = list.filter(({ journal }) => journal.type === JournalType.CertificatePenalty);
      const payouts = list.filter(({ journal }) => journal.type === JournalType.CertificatePayout);
      const interestCents = list.filter(({ journal }) => journal.type === JournalType.Interest).reduce((sum, { own }) => sum + own.amountCents, 0);
      if (opens.length !== 1) problems.push(`${name}: ${opens.length} openings`);
      for (const { journal, own, others } of opens) {
        const { minOpenCents, maxOpenCents } = config.certificates;
        if (own.amountCents !== terms[0].startingBalanceCents) problems.push(`Journal ${journal.reference}: opened with ${own.amountCents}, the first term started with ${terms[0].startingBalanceCents}`);
        if (own.amountCents < minOpenCents || own.amountCents > maxOpenCents) problems.push(`Journal ${journal.reference}: opened with ${own.amountCents}, outside ${minOpenCents} to ${maxOpenCents}`);
        if (journal.effectiveDate !== account.openedOn) problems.push(`Journal ${journal.reference}: dated ${journal.effectiveDate}, the certificate opened ${account.openedOn}`);
        if (others.length !== 1 || others[0].side !== EntrySide.Debit || !ownMember(others[0].accountId)) problems.push(`Journal ${journal.reference}: not from the member's own checking or savings`);
      }

      // Open, or closed at $0.00 with its result.
      const isClosed = account.status === AccountStatus.Closed;
      if (isClosed) {
        if (!last.result || !CLOSED_RESULTS.includes(last.result) || !last.endedOn) problems.push(`${name}: closed, but the last term says ${last.result ?? "nothing"}`);
        if (account.balanceCents !== 0) problems.push(`${name}: closed with ${account.balanceCents}`);
        if (certificate.slot !== undefined && certificate.slot !== null) problems.push(`${name}: closed but still holds slot ${certificate.slot}`);
        if (!certificate.closedOn) problems.push(`${name}: closed without a date`);
      } else {
        if (last.result || last.endedOn) problems.push(`${name}: open, but the last term ended (${last.result})`);
        if (account.status === AccountStatus.Open) openPerMember.set(memberId, [...(openPerMember.get(memberId) ?? []), certificate.slot ?? 0]);
        if (penalties.length || payouts.length) problems.push(`${name}: open with a penalty or a payout`);
      }
      const closedOn = certificate.closedOn ?? "";
      if (last.result === CertificateTermResult.PaidOut && (last.endedOn !== last.maturesOn || closedOn < last.maturesOn)) problems.push(`${name}: paid out on ${closedOn}, the term matured ${last.maturesOn}`);
      if (last.result === CertificateTermResult.ClosedEarly && (last.endedOn !== closedOn || closedOn >= last.maturesOn || certificateRules.isInGrace(certificate, closedOn))) problems.push(`${name}: closed early on ${closedOn}, which isn't before maturity and outside a grace period`);
      if (last.result === CertificateTermResult.ClosedInGrace && (last.endedOn !== closedOn || !certificateRules.isInGrace(certificate, closedOn))) problems.push(`${name}: closed in a grace period on ${closedOn}, which isn't in one`);

      // The penalty: 90 days at the locked rate on the term's starting
      // balance, never more than is there, and none outside an early close.
      const beforeClose = opens.reduce((sum, { own }) => sum + own.amountCents, 0) + interestCents;
      const penalty = last.result === CertificateTermResult.ClosedEarly ? Math.min(beforeClose, certificateRules.penaltyCents(last.startingBalanceCents, last.rateBps)) : 0;
      const taken = penalties.reduce((sum, { own }) => sum + own.amountCents, 0);
      if (taken !== penalty || penalties.length > 1) problems.push(`${name}: a penalty of ${taken} in ${penalties.length} journal(s), expected ${penalty}`);
      for (const { journal, others } of penalties) {
        if (others.length !== 1 || others[0].accountId !== feeIncomeId || others[0].side !== EntrySide.Credit) problems.push(`Journal ${journal.reference}: the penalty didn't go to FEE_INCOME`);
        if (journal.effectiveDate !== closedOn) problems.push(`Journal ${journal.reference}: dated ${journal.effectiveDate}, closed ${closedOn}`);
      }
      penaltyCents += taken;
      const payout = isClosed ? beforeClose - penalty : 0;
      const paid = payouts.reduce((sum, { own }) => sum + own.amountCents, 0);
      if (paid !== payout || payouts.length > 1 || (payout > 0 && payouts.length !== 1)) problems.push(`${name}: paid out ${paid} in ${payouts.length} journal(s), expected ${payout}`);
      for (const { journal, others } of payouts) {
        if (others.length !== 1 || others[0].side !== EntrySide.Credit || !ownMember(others[0].accountId)) problems.push(`Journal ${journal.reference}: not paid to the member's own checking or savings`);
        if (journal.effectiveDate !== closedOn) problems.push(`Journal ${journal.reference}: dated ${journal.effectiveDate}, closed ${closedOn}`);
      }

      // One final interest posting, for the last term, only when closed.
      const own = finals.get(id) ?? [];
      if (isClosed ? own.length !== 1 || own[0].term !== last.term : own.length) problems.push(`${name}: ${own.length} final interest posting(s) while ${account.status}`);
    }

    // At most 5 open per member, each in its own slot (D60).
    for (const [memberId, slots] of openPerMember) {
      if (slots.length > config.certificates.maxOpen) problems.push(`Member ${memberId.slice(-6)}: ${slots.length} open certificates`);
      if (new Set(slots).size !== slots.length || slots.some((slot) => slot < 1 || slot > config.certificates.maxOpen)) problems.push(`Member ${memberId.slice(-6)}: open certificates share or lack a slot`);
    }
    return { problems, certificates, penaltyCents };
  }

  private balanceOn(list: { date: string; balanceCents: number }[] | undefined, date: string) {
    let balance = 0;
    for (const day of list ?? []) {
      if (day.date > date) break;
      balance = day.balanceCents;
    }
    return balance;
  }
}

export const certificateVerifier = new CertificateVerifier();
