import mongoose, { ClientSession } from "mongoose";
import { AccountKind, GlCode } from "../account/enum";
import { IAccount } from "../account/interface";
import config from "../config";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType } from "../ledger/enum";
import { ReversalRequest } from "../reversal/entity";
import { ReversalStatus } from "../reversal/enum";
import Staff from "../staff/entity";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { CashDay, CashRequest } from "./entity";
import { CashDirection, CashStatus } from "./enum";

interface KnownAccount {
  name: string;
  account: IAccount;
}

const CASH_TYPES = [JournalType.CashDeposit, JournalType.CashWithdrawal];
const TYPE_OF: Record<CashDirection, JournalType> = { [CashDirection.Deposit]: JournalType.CashDeposit, [CashDirection.Withdrawal]: JournalType.CashWithdrawal };

// The part of ledger:verify about cash at the counter (D105-D109): read
// only, from the caller's snapshot.
class CashVerifier {
  public async run(accounts: Map<string, KnownAccount>, session: ClientSession) {
    const problems: string[] = [];
    const cashAccount = [...accounts.values()].find(({ account }) => account.glCode === GlCode.TellerCash);
    const cashAccountId = cashAccount ? String((cashAccount.account as IAccount & { _id: unknown })._id) : null;

    const journals = await Journal.find({ type: mongoose.trusted({ $in: CASH_TYPES }) }, { reference: 1, type: 1, relatedId: 1, effectiveDate: 1, postedAt: 1 }, { session }).sort({ postedAt: 1, _id: 1 }).lean();
    const journalIds = journals.map((journal) => journal._id);
    const entries = await LedgerEntry.find({ journalId: mongoose.trusted({ $in: journalIds }) }, { journalId: 1, accountId: 1, side: 1, amountCents: 1 }, { session }).lean();
    const entriesOf = new Map<string, typeof entries>();
    for (const entry of entries) entriesOf.set(String(entry.journalId), [...(entriesOf.get(String(entry.journalId)) ?? []), entry]);
    const requests = await CashRequest.find({}, null, { session }).lean();
    const byId = new Map(requests.map((request) => [String(request._id), request]));
    const staff = new Map((await Staff.find({}, { role: 1 }, { session }).lean()).map((each) => [String(each._id), each]));

    // Every cash journal has its posted request with the same amount,
    // account and direction.
    const journalOfRequest = new Map<string, (typeof journals)[number]>();
    let cashNetCents = 0;
    // Running totals per member, day and direction, in posting order.
    const running = new Map<string, number>();
    const days = new Map<string, { depositedCents: number; withdrawnCents: number; postings: number }>();
    for (const journal of journals) {
      const name = `Cash journal ${journal.reference}`;
      const own = entriesOf.get(String(journal._id)) ?? [];
      const request = journal.relatedId ? byId.get(String(journal.relatedId)) : undefined;
      if (!request) {
        problems.push(`${name}: no cash request`);
        continue;
      }
      if (journalOfRequest.has(String(request._id))) problems.push(`Cash request ${request.publicId}: more than one journal`);
      journalOfRequest.set(String(request._id), journal);
      if (request.status !== CashStatus.Posted || String(request.journalId) !== String(journal._id)) problems.push(`${name}: its request ${request.publicId} isn't posted with it`);
      if (TYPE_OF[request.direction] !== journal.type) problems.push(`${name}: a ${journal.type} for a ${request.direction}`);
      const memberSide = request.direction === CashDirection.Deposit ? EntrySide.Credit : EntrySide.Debit;
      const memberEntry = own.find((entry) => accounts.get(String(entry.accountId))?.account.kind === AccountKind.Member);
      const cashEntry = own.find((entry) => String(entry.accountId) === cashAccountId);
      if (own.length !== 2 || !memberEntry || !cashEntry) problems.push(`${name}: not one member entry and one TELLER_CASH entry`);
      else {
        if (String(memberEntry.accountId) !== String(request.accountId) || memberEntry.side !== memberSide || memberEntry.amountCents !== request.amountCents) problems.push(`${name}: the member's entry doesn't match request ${request.publicId}`);
        if (cashEntry.amountCents !== request.amountCents || cashEntry.side === memberSide) problems.push(`${name}: the TELLER_CASH entry doesn't match request ${request.publicId}`);
      }
      cashNetCents += request.direction === CashDirection.Deposit ? request.amountCents : -request.amountCents;

      // The threshold, judged on what was really posted before it that day.
      const dayKey = `${String(request.memberId)}:${journal.effectiveDate}`;
      const runKey = `${dayKey}:${request.direction}`;
      const before = running.get(runKey) ?? 0;
      running.set(runKey, before + request.amountCents);
      const day = days.get(dayKey) ?? { depositedCents: 0, withdrawnCents: 0, postings: 0 };
      day[request.direction === CashDirection.Deposit ? "depositedCents" : "withdrawnCents"] += request.amountCents;
      day.postings += 1;
      days.set(dayKey, day);
      const approver = request.approvedBy?.staffId ? String(request.approvedBy.staffId) : null;
      // Deposits have no threshold from 2026-12-25 (owner); one asked for
      // before then keeps what it stored.
      const secondApproverFromCents = config.staff.cash[request.direction].secondApproverFromCents;
      if (secondApproverFromCents !== null) {
        if (!approver && before + request.amountCents >= secondApproverFromCents) problems.push(`Cash request ${request.publicId}: ${before + request.amountCents} in the day without a second person`);
        if (request.requiresSecondApprover !== request.postedBeforeCents + request.amountCents >= secondApproverFromCents) problems.push(`Cash request ${request.publicId}: its threshold doesn't follow from its own numbers`);
      }
      if (request.requiresSecondApprover && !approver) problems.push(`Cash request ${request.publicId}: posted without its second person`);
      if (approver) {
        if (approver === String(request.requestedBy.staffId)) problems.push(`Cash request ${request.publicId}: approved by its own requester`);
        else if (!staff.has(approver) || !staffService.can(request.approvedBy!.role, Permission.CashApprove)) problems.push(`Cash request ${request.publicId}: approved by someone who isn't a Manager`);
      }
      if (!request.requestedBy?.staffId || !staff.has(String(request.requestedBy.staffId))) problems.push(`Cash request ${request.publicId}: requested by no staff member`);
      if (request.direction === CashDirection.Withdrawal) {
        if (request.availableBeforeCents === null || request.availableBeforeCents === undefined || request.amountCents > request.availableBeforeCents) problems.push(`Cash request ${request.publicId}: more than the available balance`);
        if (request.idChecked !== true) problems.push(`Cash request ${request.publicId}: a withdrawal without the ID check`);
      }
    }
    for (const request of requests) {
      const journal = journalOfRequest.get(String(request._id));
      if (request.status === CashStatus.Posted && !journal) problems.push(`Cash request ${request.publicId}: posted without its journal`);
      if (request.status !== CashStatus.Posted && (journal || request.journalId)) problems.push(`Cash request ${request.publicId}: ${request.status} with a journal`);
    }

    // The day records equal the postings, within the limits.
    const records = await CashDay.find({}, null, { session }).lean();
    const seen = new Set<string>();
    for (const record of records) {
      const key = `${String(record.memberId)}:${record.date}`;
      seen.add(key);
      const day = days.get(key) ?? { depositedCents: 0, withdrawnCents: 0, postings: 0 };
      if (record.depositedCents !== day.depositedCents || record.withdrawnCents !== day.withdrawnCents || record.postings !== day.postings) problems.push(`Cash day ${record.date}: the record doesn't equal that day's postings`);
      if (record.depositedCents > config.staff.cash.deposit.perDayCents || record.withdrawnCents > config.staff.cash.withdrawal.perDayCents) problems.push(`Cash day ${record.date}: over the day's limit`);
    }
    for (const key of days.keys()) if (!seen.has(key)) problems.push(`Cash day ${key.split(":")[1]}: postings without a record`);

    // TELLER_CASH: the deposits less the withdrawals, after their reversals.
    const cashJournalIds = new Set(journals.map((journal) => String(journal._id)));
    const reversals = await Journal.find({ type: JournalType.Reversal, reversesJournalId: mongoose.trusted({ $in: journalIds }) }, { reversesJournalId: 1, relatedId: 1 }, { session }).lean();
    const reversalRequests = new Map((await ReversalRequest.find({ status: ReversalStatus.Posted, journalId: mongoose.trusted({ $in: journalIds }) }, null, { session }).lean()).map((each) => [String(each.journalId), each]));
    for (const reversal of reversals) {
      const original = journals.find((journal) => String(journal._id) === String(reversal.reversesJournalId));
      if (!original || !cashJournalIds.has(String(original._id))) continue;
      const request = byId.get(String(original.relatedId));
      if (!request) continue;
      cashNetCents += request.direction === CashDirection.Deposit ? -request.amountCents : request.amountCents;
      const asked = reversalRequests.get(String(original._id));
      const cashRequester = String(request.requestedBy.staffId);
      if (asked && (String(asked.requestedBy.staffId) === cashRequester || (asked.approvedBy?.staffId && String(asked.approvedBy.staffId) === cashRequester))) {
        problems.push(`Cash request ${request.publicId}: reversed by the staff member who asked for it`);
      }
    }
    if (cashAccount) {
      const touching = await LedgerEntry.distinct("journalId", { accountId: (cashAccount.account as IAccount & { _id: mongoose.Types.ObjectId })._id }, { session });
      const others = touching.filter((id) => !cashJournalIds.has(String(id)) && !reversals.some((reversal) => String(reversal._id) === String(id)));
      if (others.length) problems.push(`Internal account TELLER_CASH: touched by ${others.length} journal(s) that aren't cash`);
      if (cashAccount.account.balanceCents !== cashNetCents) problems.push(`Internal account TELLER_CASH: holds ${cashAccount.account.balanceCents}, the cash deposits less withdrawals are ${cashNetCents}`);
    } else if (journals.length) {
      problems.push("Internal account TELLER_CASH: missing");
    }
    return { problems, cashRequests: requests.length, cashJournals: journals.length };
  }
}

export const cashVerifier = new CashVerifier();
