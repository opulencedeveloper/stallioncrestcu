import { ClientSession } from "mongoose";
import { GlCode } from "../account/enum";
import { IAccount } from "../account/interface";
import config from "../config";
import { LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType } from "../ledger/enum";
import { calendarDate } from "../utils/calendar-date";
import { Dispute } from "./entity";
import { DisputeStatus } from "./enum";

interface KnownAccount {
  name: string;
  account: IAccount;
}
interface KnownJournal {
  reference: string;
  type: JournalType;
  relatedId?: unknown;
}
type Line = { accountId: string; side: EntrySide; amountCents: number };
type Wanted = Map<string, { name: string; lines: Line[] }>;

const DISPUTE_TYPES = [JournalType.DisputeCredit, JournalType.DisputeResolution, JournalType.DisputeReversal];

// The part of ledger:verify about disputes (D76, D77): read only, from the
// caller's snapshot. The GL accounts are debit-normal, so their balance is
// what was debited less what was credited.
class DisputeVerifier {
  public async run(accounts: Map<string, KnownAccount>, journals: Map<string, KnownJournal>, session: ClientSession) {
    const problems: string[] = [];
    const glId = (code: GlCode) => [...accounts].find(([, { account }]) => account.glCode === code)?.[0];
    const provisionalId = glId(GlCode.DisputeProvisional);
    const lossId = glId(GlCode.DisputeLoss);
    let provisionalOpen = 0;
    let lossExpected = 0;
    let disputes = 0;
    const claimed = new Set<string>();
    const counting = new Set<string>();
    const wanted: Wanted = new Map();

    for await (const dispute of Dispute.find({}, null, { session }).sort({ _id: 1 }).lean().cursor()) {
      disputes += 1;
      const id = String(dispute._id);
      const name = `Dispute ${dispute.publicId.slice(0, 8)}`;
      const amount = dispute.amountCents;
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > dispute.entryAmountCents) problems.push(`${name}: ${amount} for an entry of ${dispute.entryAmountCents}`);
      if (dispute.counts) {
        if (counting.has(String(dispute.entryId))) problems.push(`${name}: its entry has another dispute that counts`);
        counting.add(String(dispute.entryId));
      }
      if (dispute.status === DisputeStatus.Withdrawn ? dispute.counts : !dispute.counts) problems.push(`${name}: ${dispute.status} and ${dispute.counts ? "counts" : "doesn't count"}`);
      if (calendarDate.addDays(dispute.entryDate, config.disputes.windowDays) < dispute.submittedOn) problems.push(`${name}: opened more than ${config.disputes.windowDays} days after the entry`);
      const entry = await LedgerEntry.findById(dispute.entryId, { journalId: 1, accountId: 1, side: 1, amountCents: 1 }, { session }).lean();
      if (!entry || String(entry.journalId) !== String(dispute.journalId) || String(entry.accountId) !== String(dispute.accountId) || entry.side !== EntrySide.Debit || entry.amountCents !== dispute.entryAmountCents) {
        problems.push(`${name}: doesn't match its entry`);
      }

      const isOpenWithCredit = dispute.status === DisputeStatus.ProvisionalCredit;
      const hadCredit = dispute.provisionalCents > 0;
      if (hadCredit && dispute.provisionalCents !== amount) problems.push(`${name}: a provisional credit of ${dispute.provisionalCents} for ${amount}`);
      if (hadCredit !== Boolean(dispute.provisionalJournalId)) problems.push(`${name}: the provisional credit and its journal disagree`);
      if ([DisputeStatus.Submitted, DisputeStatus.Withdrawn].includes(dispute.status) && (hadCredit || dispute.resolutionJournalId)) problems.push(`${name}: ${dispute.status} with money moved`);
      if (isOpenWithCredit) provisionalOpen += amount;

      const memberId = String(dispute.accountId);
      if (dispute.provisionalJournalId) {
        this.expect(name, "dispute_credit", String(dispute.provisionalJournalId), id, JournalType.DisputeCredit, [
          { accountId: provisionalId!, side: EntrySide.Debit, amountCents: amount },
          { accountId: memberId, side: EntrySide.Credit, amountCents: amount },
        ], journals, claimed, wanted, problems);
      }
      const needsResolution = dispute.status === DisputeStatus.ResolvedMember || (dispute.status === DisputeStatus.ResolvedBank && hadCredit);
      if (needsResolution !== Boolean(dispute.resolutionJournalId)) problems.push(`${name}: ${dispute.status} ${needsResolution ? "without" : "with"} a resolution journal`);
      if (dispute.resolutionJournalId && dispute.status === DisputeStatus.ResolvedMember) {
        lossExpected += amount;
        this.expect(name, "dispute_resolution", String(dispute.resolutionJournalId), id, JournalType.DisputeResolution, [
          { accountId: lossId!, side: EntrySide.Debit, amountCents: amount },
          hadCredit ? { accountId: provisionalId!, side: EntrySide.Credit, amountCents: amount } : { accountId: memberId, side: EntrySide.Credit, amountCents: amount },
        ], journals, claimed, wanted, problems);
      }
      if (dispute.resolutionJournalId && dispute.status === DisputeStatus.ResolvedBank) {
        const takenBack = dispute.takenBackCents ?? 0;
        const shortfall = dispute.shortfallCents ?? 0;
        if (takenBack < 0 || shortfall < 0 || takenBack + shortfall !== amount) problems.push(`${name}: took back ${takenBack} and wrote off ${shortfall} of ${amount}`);
        if (dispute.availableAtResolutionCents !== null && takenBack > Math.max(0, dispute.availableAtResolutionCents)) problems.push(`${name}: took back more than was available`);
        lossExpected += shortfall;
        this.expect(name, "dispute_reversal", String(dispute.resolutionJournalId), id, JournalType.DisputeReversal, [
          ...(takenBack > 0 ? [{ accountId: memberId, side: EntrySide.Debit, amountCents: takenBack }] : []),
          ...(shortfall > 0 ? [{ accountId: lossId!, side: EntrySide.Debit, amountCents: shortfall }] : []),
          { accountId: provisionalId!, side: EntrySide.Credit, amountCents: amount },
        ], journals, claimed, wanted, problems);
      }
    }

    for (const [id, journal] of journals) if (DISPUTE_TYPES.includes(journal.type) && !claimed.has(id)) problems.push(`Journal ${journal.reference}: a ${journal.type} without its dispute`);
    await this.checkLines(journals, claimed, wanted, session, problems);
    const balanceOf = (glAccountId: string | undefined) => (glAccountId ? (accounts.get(glAccountId)?.account.balanceCents ?? 0) : 0);
    if (balanceOf(provisionalId) !== provisionalOpen) problems.push(`Internal account ${GlCode.DisputeProvisional}: holds ${balanceOf(provisionalId)}, the open provisional credits add up to ${provisionalOpen}`);
    if (balanceOf(lossId) !== lossExpected) problems.push(`Internal account ${GlCode.DisputeLoss}: holds ${balanceOf(lossId)}, the disputes resolved for members and the shortfalls add up to ${lossExpected}`);
    return { problems, disputes };
  }

  private expect(name: string, what: string, journalId: string, disputeId: string, type: JournalType, lines: Line[], journals: Map<string, KnownJournal>, claimed: Set<string>, wanted: Wanted, problems: string[]) {
    const journal = journals.get(journalId);
    if (!journal) {
      problems.push(`${name}: its ${what} journal is missing`);
      return;
    }
    if (claimed.has(journalId)) problems.push(`${name}: shares journal ${journal.reference} with another dispute`);
    claimed.add(journalId);
    if (journal.type !== type) problems.push(`${name}: journal ${journal.reference} is a ${journal.type}, expected ${what}`);
    if (String(journal.relatedId) !== disputeId) problems.push(`${name}: journal ${journal.reference} doesn't name its dispute`);
    wanted.set(journalId, { name, lines });
  }

  // Every dispute journal moves exactly the lines its dispute's state requires.
  private async checkLines(journals: Map<string, KnownJournal>, claimed: Set<string>, wanted: Wanted, session: ClientSession, problems: string[]) {
    const key = (line: { accountId: unknown; side: EntrySide; amountCents: number }) => `${String(line.accountId)}:${line.side}:${line.amountCents}`;
    for (const [journalId, { name, lines }] of wanted) {
      if (!claimed.has(journalId)) continue;
      const found = await LedgerEntry.find({ journalId }, { accountId: 1, side: 1, amountCents: 1 }, { session }).lean();
      if (found.map(key).sort().join("|") !== lines.map(key).sort().join("|")) problems.push(`${name}: journal ${journals.get(journalId)!.reference} doesn't move what its state requires`);
    }
  }
}

export const disputeVerifier = new DisputeVerifier();
