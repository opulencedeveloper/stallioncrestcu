import mongoose, { ClientSession } from "mongoose";
import { AccountKind } from "../account/enum";
import { IAccount } from "../account/interface";
import AuditLog from "../audit/entity";
import { AuditAction } from "../audit/enum";
import config from "../config";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType } from "../ledger/enum";
import Staff from "../staff/entity";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { REVERSIBLE_TYPES } from "./constant";
import { ReversalRequest } from "./entity";
import { ReversalStatus } from "./enum";

interface KnownAccount {
  name: string;
  account: IAccount;
}

// The part of ledger:verify about reversals (D75): read only, from the
// caller's snapshot. Also returns the reversed fees, which FEE_INCOME no
// longer holds.
class ReversalVerifier {
  public async run(accounts: Map<string, KnownAccount>, session: ClientSession) {
    const problems: string[] = [];
    let reversals = 0;
    let reversedFeeCents = 0;
    const reversalJournals = await Journal.find({ type: JournalType.Reversal }, { reference: 1, reversesJournalId: 1 }, { session }).lean();
    const originals = new Map(
      (await Journal.find({ _id: mongoose.trusted({ $in: reversalJournals.map((journal) => journal.reversesJournalId).filter(Boolean) }) }, { reference: 1, type: 1 }, { session }).lean()).map((journal) => [String(journal._id), journal]),
    );
    const requests = new Map((await ReversalRequest.find({}, null, { session }).lean()).map((request) => [String(request.reversalJournalId ?? request._id), request]));
    const audited = new Set<string>();
    for await (const record of AuditLog.find({ action: mongoose.trusted({ $in: [AuditAction.ReversalPosted, AuditAction.ReversalApproved] }) }, { details: 1 }, { session }).lean().cursor()) {
      const id = (record.details as { reversalJournalId?: string } | undefined)?.reversalJournalId;
      if (id) audited.add(id);
    }
    const staff = new Map((await Staff.find({}, { role: 1 }, { session }).lean()).map((each) => [String(each._id), each]));
    const seenOriginals = new Set<string>();

    for (const reversal of reversalJournals) {
      reversals += 1;
      const id = String(reversal._id);
      const name = `Reversal ${reversal.reference}`;
      const original = reversal.reversesJournalId ? originals.get(String(reversal.reversesJournalId)) : undefined;
      if (!original) {
        problems.push(`${name}: its original journal is missing`);
        continue;
      }
      const originalId = String(original._id);
      if (seenOriginals.has(originalId)) problems.push(`${name}: journal ${original.reference} is reversed more than once`);
      seenOriginals.add(originalId);
      if (!REVERSIBLE_TYPES.includes(original.type)) problems.push(`${name}: reverses a ${original.type}, which can't be reversed`);

      const own = await LedgerEntry.find({ journalId: reversal._id }, { accountId: 1, side: 1, amountCents: 1 }, { session }).lean();
      const theirs = await LedgerEntry.find({ journalId: original._id }, { accountId: 1, side: 1, amountCents: 1 }, { session }).lean();
      const swap = (side: EntrySide) => (side === EntrySide.Debit ? EntrySide.Credit : EntrySide.Debit);
      const key = (entry: { accountId: unknown; side: EntrySide; amountCents: number }, swapped = false) => `${String(entry.accountId)}:${swapped ? swap(entry.side) : entry.side}:${entry.amountCents}`;
      const mine = own.map((entry) => key(entry)).sort();
      const mirrored = theirs.map((entry) => key(entry, true)).sort();
      if (mine.join("|") !== mirrored.join("|")) problems.push(`${name}: its entries don't mirror journal ${original.reference}`);
      if (original.type === JournalType.Fee) {
        for (const entry of own) if (accounts.get(String(entry.accountId))?.account.glCode && entry.side === EntrySide.Debit) reversedFeeCents += entry.amountCents;
      }

      const request = requests.get(id);
      if (!request || request.status !== ReversalStatus.Posted || String(request.journalId) !== originalId) {
        problems.push(`${name}: no posted reversal request`);
        continue;
      }
      if (!request.requestedBy?.staffId || !staff.has(String(request.requestedBy.staffId))) problems.push(`${name}: requested by no staff member`);
      if (!audited.has(id)) problems.push(`${name}: no audit record`);
      const total = theirs.filter((entry) => entry.side === EntrySide.Debit).reduce((sum, entry) => sum + entry.amountCents, 0);
      if (total !== request.amountCents) problems.push(`${name}: the request says ${request.amountCents}, the journal moved ${total}`);
      const needsSecond = total >= config.staff.reversals.secondApproverFromCents;
      if (needsSecond) {
        const approver = request.approvedBy?.staffId ? String(request.approvedBy.staffId) : null;
        if (!approver) problems.push(`${name}: ${total} without a second approver`);
        else if (approver === String(request.requestedBy.staffId)) problems.push(`${name}: approved by its own requester`);
        else if (!staff.has(approver) || !staffService.can(request.approvedBy!.role, Permission.ReversalsApprove)) problems.push(`${name}: approved by someone who can't approve`);
      } else if (request.approvedBy?.staffId) {
        problems.push(`${name}: under the threshold, yet approved`);
      }
      const debited = new Map<string, number>();
      for (const entry of own) {
        if (entry.side === EntrySide.Debit && accounts.get(String(entry.accountId))?.account.kind === AccountKind.Member) debited.set(String(entry.accountId), (debited.get(String(entry.accountId)) ?? 0) + entry.amountCents);
      }
      const recorded = new Map(request.debits.map((debit) => [String(debit.accountId), debit]));
      for (const [accountId, cents] of debited) {
        const debit = recorded.get(accountId);
        const where = accounts.get(accountId)?.name ?? "an account";
        if (!debit || debit.amountCents !== cents) problems.push(`${name}: the debit of ${where} isn't recorded`);
        else if (debit.amountCents > debit.availableBeforeCents) problems.push(`${name}: took ${where} below zero available`);
      }
    }
    for (const request of requests.values()) {
      if (request.status === ReversalStatus.Posted && (!request.reversalJournalId || !reversalJournals.some((journal) => String(journal._id) === String(request.reversalJournalId)))) {
        problems.push(`Reversal request ${request.publicId}: posted without its journal`);
      }
      if (request.status !== ReversalStatus.Posted && request.reversalJournalId) problems.push(`Reversal request ${request.publicId}: ${request.status} with a journal`);
    }
    return { problems, reversals, reversedFeeCents };
  }
}

export const reversalVerifier = new ReversalVerifier();
