import { ClientSession } from "mongoose";
import config from "../config";
import { AccountKind, AccountType } from "../account/enum";
import { IAccount } from "../account/interface";
import { AuditAction, AuditTargetType } from "../audit/enum";
import AuditLog from "../audit/entity";
import { externalTransferRules } from "../external-transfer/rules";
import { ExternalTransferCheck } from "../external-transfer/verifier";
import { LedgerEntry } from "../ledger/entity";
import { Schedule } from "../schedule/entity";
import { ScheduledTransfer, scheduleVerifier } from "../schedule/verifier";
import { EntrySide, JournalType } from "../ledger/enum";
import { P2pRecipient, Transfer, TransferUsage } from "./entity";
import { TransferKind, TransferStatus } from "./enum";
import { ITransfer } from "./interface";

export interface VerifiedAccount {
  name: string;
  account: Pick<IAccount, "kind" | "type" | "memberId" | "glCode" | "balanceCents">;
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
const ACH_TYPES = [
  JournalType.AchOut,
  JournalType.AchIn,
  JournalType.AchSettlement,
  JournalType.AchReturn,
  JournalType.Billpay,
  JournalType.BillpaySettlement,
  JournalType.BillpayReturn,
];

// The part of ledger:verify about transfers (architecture.md §4 rule 7):
// transfers against their journals, both ways, and the limit records
// against the transfers. Reads only, from the caller's snapshot.
class TransferVerifier {
  // `deposits`: what the check deposit check worked out (D63, D65): each
  // day's deposit usage, and the collections EXTERNAL_SETTLEMENT_SIM paid.
  public async run(
    accounts: Map<string, VerifiedAccount>,
    journals: Map<string, VerifiedJournal>,
    session: ClientSession,
    deposits: { usage: Map<string, { sentCents: number; count: number }>; collectedCents: number } = { usage: new Map(), collectedCents: 0 },
  ) {
    const problems: string[] = [];
    const moves = await this.movesOf(journals, session);
    const audited = new Set<string>();
    for await (const { action, target } of AuditLog.find({ "target.type": AuditTargetType.Transfer }, { action: 1, target: 1 }, { session }).lean().cursor()) {
      audited.add(`${action} ${target!.id}`);
    }
    const external = await new ExternalTransferCheck(accounts, audited, problems).load(session);

    const claimed = new Set<string>();
    // A journal that must be there: its type, date, amount and sides.
    const check = (transfer: ITransfer & { _id: unknown }, id: string | undefined, type: JournalType, amountCents: number, date: string, debit: string | null, credit: string) => {
      const name = `Transfer ${transfer.reference}`;
      const journal = id ? journals.get(id) : undefined;
      if (!id || !journal) {
        problems.push(`${name}: its ${type} journal is missing`);
        return undefined;
      }
      if (claimed.has(id)) problems.push(`Journal ${journal.reference}: belongs to more than one transfer`);
      claimed.add(id);
      if (journal.type !== type) problems.push(`${name}: its journal is ${journal.type}, expected ${type}`);
      if (String(journal.relatedId) !== String(transfer._id)) problems.push(`Journal ${journal.reference}: doesn't name its transfer`);
      if (journal.effectiveDate !== date) problems.push(`${name}: dated ${date}, its journal ${journal.effectiveDate}`);
      const move = moves.get(id);
      if (move?.amountCents !== amountCents) problems.push(`${name}: ${amountCents} cents, its ${type} journal moved ${move?.amountCents ?? 0}`);
      if (move?.credit !== credit || (debit !== null && move?.debit !== debit)) problems.push(`${name}: its ${type} journal is on other accounts`);
      return move;
    };
    const count = (transfer: ITransfer, sentCents: number, transfers: number) => {
      const day = `${transfer.memberId} ${transfer.kind} ${transfer.effectiveDate}`;
      const used = usage.get(day) ?? { sentCents: 0, count: 0 };
      usage.set(day, { sentCents: used.sentCents + sentCents, count: used.count + transfers });
    };
    const usage = new Map<string, { sentCents: number; count: number }>();
    const pairs = new Map<string, SentBefore[]>();
    let transfers = 0;
    const scheduled: ScheduledTransfer[] = [];
    for await (const transfer of Transfer.find({}, null, { session }).lean().cursor()) {
      transfers += 1;
      if (transfer.scheduleId) scheduled.push({ id: String(transfer._id), scheduleId: String(transfer.scheduleId), date: transfer.scheduledFor!, idempotencyKey: transfer.idempotencyKey });
      const name = `Transfer ${transfer.reference}`;
      const ids = transfer.journalIds.map(String);
      if (externalTransferRules.isStepped(transfer)) {
        const expected = external.check(transfer);
        if (ids.length !== expected.length) problems.push(`${name}: ${ids.length} journals, expected ${expected.length}`);
        expected.forEach(({ type, debit, credit, date }, index) => check(transfer, ids[index], type, transfer.amountCents, date, debit, credit));
        if (ids[0] && journals.get(ids[0])?.reference !== transfer.reference) problems.push(`${name}: its journal has another reference`);
        // Cancelling gives the amount back to the day's limit.
        const counts = transfer.status !== TransferStatus.Cancelled;
        count(transfer, counts ? transfer.amountCents : 0, counts ? 1 : 0);
        continue;
      }
      const isP2p = transfer.kind === TransferKind.P2p;
      const memberId = String(transfer.memberId);
      const [from, to] = [transfer.fromAccountId, transfer.toAccountId].map((id) => accounts.get(String(id)));
      const owner = String(isP2p ? transfer.recipientMemberId : transfer.memberId);
      if (!this.belongsTo(from, memberId)) problems.push(`${name}: the account it left isn't the sender's`);
      if (!this.belongsTo(to, owner)) problems.push(`${name}: the account it reached isn't the recipient's`);
      if (isP2p ? owner === memberId : String(transfer.fromAccountId) === String(transfer.toAccountId)) problems.push(`${name}: both sides are the same`);

      const hasOverdraft = transfer.overdraftCents > 0;
      if (ids.length !== (hasOverdraft ? 2 : 1)) problems.push(`${name}: ${ids.length} journals, expected ${hasOverdraft ? 2 : 1}`);
      const mainId = ids[ids.length - 1];
      check(transfer, mainId, isP2p ? JournalType.P2pTransfer : JournalType.InternalTransfer, transfer.amountCents, transfer.effectiveDate, String(transfer.fromAccountId), String(transfer.toAccountId));
      if (mainId && journals.get(mainId)?.reference !== transfer.reference) problems.push(`${name}: its journal has another reference`);
      if (hasOverdraft && ids.length > 1) {
        const move = check(transfer, ids[0], JournalType.OverdraftProtection, transfer.overdraftCents, transfer.effectiveDate, null, String(transfer.fromAccountId));
        const source = move?.debit ? accounts.get(move.debit) : undefined;
        if (!isP2p || !this.belongsTo(source, memberId) || source?.account.type !== AccountType.Savings) problems.push(`${name}: the overdraft money isn't from the sender's savings`);
        if (transfer.overdraftCents > transfer.amountCents) problems.push(`${name}: more came from savings than was sent`);
      }
      if (!audited.has(`${AuditAction.TransferPosted} ${transfer._id}`)) problems.push(`${name}: no audit record`);

      if (!isP2p) continue;
      count(transfer, transfer.amountCents, 1);
      const pair = `${memberId} ${owner}`;
      pairs.set(pair, [...(pairs.get(pair) ?? []), { id: String(transfer._id), at: transfer.createdAt.getTime(), amountCents: transfer.amountCents }]);
    }

    // A schedule set up with a linked account or payee used it once (D54).
    for await (const { linkedAccountId, payeeId } of Schedule.find({}, { linkedAccountId: 1, payeeId: 1 }, { session }).lean().cursor()) {
      if (linkedAccountId ?? payeeId) external.countUse(String(linkedAccountId ?? payeeId));
    }

    for (const [id, { reference, type }] of journals) {
      if ([...TRANSFER_TYPES, ...ACH_TYPES].includes(type) && !claimed.has(id)) problems.push(`Journal ${reference}: a ${type} without its transfer`);
    }
    external.finish(deposits.collectedCents);
    for (const [key, used] of deposits.usage) usage.set(key, used);
    problems.push(...(await scheduleVerifier.run(scheduled, session)).problems);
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
      if (![...TRANSFER_TYPES, ...ACH_TYPES].includes(journals.get(id)?.type as JournalType)) continue;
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
