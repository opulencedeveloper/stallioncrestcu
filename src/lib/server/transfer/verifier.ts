import { ClientSession } from "mongoose";
import config from "../config";
import { AccountKind, AccountType } from "../account/enum";
import { IAccount } from "../account/interface";
import { AuditAction } from "../audit/enum";
import AuditLog from "../audit/entity";
import { LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType } from "../ledger/enum";
import { P2pRecipient, Transfer, TransferUsage } from "./entity";
import { TransferKind } from "./enum";

export interface VerifiedAccount {
  name: string;
  account: Pick<IAccount, "kind" | "type" | "memberId">;
}
export interface VerifiedJournal {
  reference: string;
  type: JournalType;
  effectiveDate: string;
  relatedId?: unknown;
}
interface Move {
  debit?: string;
  credit?: string;
  amountCents: number;
}

interface SentBefore {
  id: string;
  at: number;
  amountCents: number;
}

// Phase 3 let the database set the time of the two records one after the
// other, within the same transaction.
const SAME_WRITE_MS = 60_000;
const TRANSFER_TYPES = [JournalType.InternalTransfer, JournalType.P2pTransfer, JournalType.OverdraftProtection];

// The part of ledger:verify about transfers (architecture.md §4 rule 7):
// transfers against their journals, both ways, and the limit records
// against the transfers. Reads only, from the caller's snapshot.
class TransferVerifier {
  public async run(accounts: Map<string, VerifiedAccount>, journals: Map<string, VerifiedJournal>, session: ClientSession) {
    const problems: string[] = [];
    const moves = await this.movesOf(journals, session);
    const audited = new Set<string>();
    for await (const record of AuditLog.find({ action: AuditAction.TransferPosted }, { target: 1 }, { session }).lean().cursor()) {
      if (record.target) audited.add(record.target.id);
    }

    const claimed = new Set<string>();
    const usage = new Map<string, { sentCents: number; count: number }>();
    const pairs = new Map<string, SentBefore[]>();
    let transfers = 0;
    for await (const transfer of Transfer.find({}, null, { session }).lean().cursor()) {
      transfers += 1;
      const name = `Transfer ${transfer.reference}`;
      const isP2p = transfer.kind === TransferKind.P2p;
      const memberId = String(transfer.memberId);
      const [from, to] = [transfer.fromAccountId, transfer.toAccountId].map((id) => accounts.get(String(id)));
      const owner = String(isP2p ? transfer.recipientMemberId : transfer.memberId);
      if (!this.belongsTo(from, memberId)) problems.push(`${name}: the account it left isn't the sender's`);
      if (!this.belongsTo(to, owner)) problems.push(`${name}: the account it reached isn't the recipient's`);
      if (isP2p ? owner === memberId : String(transfer.fromAccountId) === String(transfer.toAccountId)) problems.push(`${name}: both sides are the same`);

      const hasOverdraft = transfer.overdraftCents > 0;
      const ids = transfer.journalIds.map(String);
      if (ids.length !== (hasOverdraft ? 2 : 1)) problems.push(`${name}: ${ids.length} journals, expected ${hasOverdraft ? 2 : 1}`);
      const check = (id: string | undefined, type: JournalType, amountCents: number, debit: string | null, credit: string) => {
        const journal = id ? journals.get(id) : undefined;
        if (!id || !journal) return problems.push(`${name}: its ${type} journal is missing`);
        if (claimed.has(id)) problems.push(`Journal ${journal.reference}: belongs to more than one transfer`);
        claimed.add(id);
        if (journal.type !== type) problems.push(`${name}: its journal is ${journal.type}, expected ${type}`);
        if (String(journal.relatedId) !== String(transfer._id)) problems.push(`Journal ${journal.reference}: doesn't name its transfer`);
        if (journal.effectiveDate !== transfer.effectiveDate) problems.push(`${name}: dated ${transfer.effectiveDate}, its journal ${journal.effectiveDate}`);
        const move = moves.get(id);
        if (move?.amountCents !== amountCents) problems.push(`${name}: ${amountCents} cents, its ${type} journal moved ${move?.amountCents ?? 0}`);
        if (move?.credit !== credit || (debit !== null && move?.debit !== debit)) problems.push(`${name}: its ${type} journal is on other accounts`);
        return move;
      };
      const mainId = ids[ids.length - 1];
      check(mainId, isP2p ? JournalType.P2pTransfer : JournalType.InternalTransfer, transfer.amountCents, String(transfer.fromAccountId), String(transfer.toAccountId));
      if (mainId && journals.get(mainId)?.reference !== transfer.reference) problems.push(`${name}: its journal has another reference`);
      if (hasOverdraft && ids.length > 1) {
        const move = check(ids[0], JournalType.OverdraftProtection, transfer.overdraftCents, null, String(transfer.fromAccountId));
        const source = typeof move === "object" && move?.debit ? accounts.get(move.debit) : undefined;
        if (!isP2p || !this.belongsTo(source, memberId) || source?.account.type !== AccountType.Savings) problems.push(`${name}: the overdraft money isn't from the sender's savings`);
        if (transfer.overdraftCents > transfer.amountCents) problems.push(`${name}: more came from savings than was sent`);
      }
      if (!audited.has(String(transfer._id))) problems.push(`${name}: no audit record`);

      if (!isP2p) continue;
      const day = `${memberId} ${transfer.kind} ${transfer.effectiveDate}`;
      const used = usage.get(day) ?? { sentCents: 0, count: 0 };
      usage.set(day, { sentCents: used.sentCents + transfer.amountCents, count: used.count + 1 });
      const pair = `${memberId} ${owner}`;
      pairs.set(pair, [...(pairs.get(pair) ?? []), { id: String(transfer._id), at: transfer.createdAt.getTime(), amountCents: transfer.amountCents }]);
    }

    for (const [id, { reference, type }] of journals) {
      if (TRANSFER_TYPES.includes(type) && !claimed.has(id)) problems.push(`Journal ${reference}: a ${type} without its transfer`);
    }
    const usageRecords = await this.checkUsage(usage, problems, session);
    await this.checkRecipients(pairs, problems, session);
    return { transfers, usageRecords, problems };
  }

  // Limit records name no member in a message: the day and the amounts do.
  private async checkUsage(expected: Map<string, { sentCents: number; count: number }>, problems: string[], session: ClientSession) {
    let records = 0;
    for await (const { memberId, kind, date, sentCents, count } of TransferUsage.find({}, null, { session }).lean().cursor()) {
      records += 1;
      const key = `${memberId} ${kind} ${date}`;
      const { sentCents: cents, count: number } = expected.get(key) ?? { sentCents: 0, count: 0 };
      expected.delete(key);
      if (sentCents !== cents || count !== number) problems.push(`Limit usage on ${date}: ${sentCents} cents in ${count}, the transfers add up to ${cents} in ${number}`);
    }
    for (const [key, { sentCents }] of expected) problems.push(`Limit usage on ${key.split(" ")[2]}: no record for ${sentCents} cents sent`);
    return records;
  }

  // Also the total of the first 24 hours (D47), where a record has one: one
  // from before that rule gets it with the next transfer in those hours.
  private async checkRecipients(pairs: Map<string, SentBefore[]>, problems: string[], session: ClientSession) {
    for await (const { memberId, recipientMemberId, firstTransferId, firstDayCents, createdAt } of P2pRecipient.find({}, null, { session }).lean().cursor()) {
      const pair = `${memberId} ${recipientMemberId}`;
      const sent = pairs.get(pair);
      pairs.delete(pair);
      if (!sent) {
        problems.push("A recipient counts as known without a transfer to them");
        continue;
      }
      const first = sent.reduce((earliest, transfer) => (transfer.at < earliest.at ? transfer : earliest));
      if (first.id !== String(firstTransferId) || Math.abs(first.at - createdAt.getTime()) > SAME_WRITE_MS) {
        problems.push("The first 24 hours to a new recipient don't start at the first transfer");
      }
      const end = createdAt.getTime() + config.transfers.p2p.newRecipientMs;
      const total = sent.filter(({ at }) => at < end).reduce((sum, { amountCents }) => sum + amountCents, 0);
      if (firstDayCents !== undefined && firstDayCents !== total) problems.push(`The first 24 hours to a new recipient: ${firstDayCents} cents, the transfers add up to ${total}`);
    }
    if (pairs.size) problems.push(`${pairs.size} recipient(s) were sent money and still count as new`);
  }

  // Which way each transfer journal's money went.
  private async movesOf(journals: Map<string, VerifiedJournal>, session: ClientSession) {
    const moves = new Map<string, Move>();
    for await (const entry of LedgerEntry.find({}, { journalId: 1, accountId: 1, side: 1, amountCents: 1 }, { session }).lean().cursor()) {
      const id = String(entry.journalId);
      if (!TRANSFER_TYPES.includes(journals.get(id)?.type as JournalType)) continue;
      const move = moves.get(id) ?? { amountCents: 0 };
      if (entry.side === EntrySide.Debit) move.debit = String(entry.accountId);
      else move.credit = String(entry.accountId);
      move.amountCents = entry.amountCents;
      moves.set(id, move);
    }
    return moves;
  }

  private belongsTo(found: VerifiedAccount | undefined, memberId: string) {
    return found?.account.kind === AccountKind.Member && String(found.account.memberId) === memberId;
  }
}

export const transferVerifier = new TransferVerifier();
