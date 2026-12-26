import mongoose, { AnyBulkWriteOperation, ClientSession, Types } from "mongoose";
import Account from "../account/entity";
import { AccountKind, GlCode, NormalSide } from "../account/enum";
import AuditLog from "../audit/entity";
import { AuditAction, AuditActorType, AuditOutcome } from "../audit/enum";
import Card from "../card/entity";
import { CashDay, CashRequest } from "../cash/entity";
import { Check, CheckDeposit } from "../check-deposit/entity";
import Device from "../device/entity";
import { Dispute } from "../dispute/entity";
import EmailOutbox from "../email/entity";
import FeeDecision from "../fee/entity";
import Hold from "../hold/entity";
import IdempotencyKey from "../idempotency/entity";
import { InterestAccrual, InterestPosting } from "../interest/entity";
import { JournalClaim } from "../ledger/claim";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import LinkedAccount from "../linked-account/entity";
import { lockoutService } from "../lockout/service";
import Member from "../member/entity";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import Notification from "../notification/entity";
import Payee from "../payee/entity";
import PendingSignIn from "../pending-sign-in/entity";
import RateLimit from "../rate-limit/entity";
import { ReversalRequest } from "../reversal/entity";
import { Schedule, ScheduleDate } from "../schedule/entity";
import Session from "../session/entity";
import { SessionSubjectType } from "../session/enum";
import { P2pRecipient, RecipientConfirmation, Transfer, TransferUsage } from "../transfer/entity";
import { TransferKind } from "../transfer/enum";
import { utils } from "../utils";
import { RateLimitBucket } from "../utils/enum";
import { logger } from "../utils/logger";

type Id = Types.ObjectId;
type Row = Record<string, unknown> & { _id: Id };

// What is left to do once the transaction has committed.
export interface IErasedMember {
  memberId: Id;
  accountIds: Id[];
  email: string;
  // Every id, reference and number that pointed at the member.
  marks: Set<string>;
}

// What a payment with another member says once this one is gone.
const NEUTRAL_MEMO = "Transfer";
// Words long enough to be an id, a public id, a reference or a Member number.
const WORDS = /[A-Za-z0-9-]{8,}/g;
// Each erased record of these leaves its ids behind in audit records.
const OWNED = [Card, CashDay, CashRequest, Check, CheckDeposit, Device, Dispute, FeeDecision, InterestAccrual, InterestPosting, LinkedAccount, Payee, Schedule, ScheduleDate, Transfer, TransferUsage] as unknown as mongoose.Model<Row>[];
const BATCH = 1000;

// Deletes a member as if they had never joined (owner, 2026-12-26): every
// record of theirs, their ledger entries and what others' records say of
// them. The only code that deletes from the append-only collections, so it
// goes to the collections directly, past the models' hooks.
//
// Three things are kept, with nothing of the member in them:
// - a payment to or from another member stays in that member's history and
//   balance; the other side becomes PAST_ACTIVITY_SIM and the text neutral;
// - an audit record becomes an empty line (`erased`), so the chain of the
//   records around it still verifies;
// - the staff member's own act of deleting, without saying whom.
class MemberErasureService {
  public async eraseIn(member: MemberDocument, session: ClientSession): Promise<IErasedMember> {
    const memberId = member._id as Id;
    const inTx = { session };
    const accounts = await Account.collection.find({ memberId }, { session, projection: { publicId: 1 } }).toArray();
    const accountIds = accounts.map(({ _id }) => _id as Id);
    const marks = new Set<string>([String(memberId), memberService.memberNumber(member), member.demoId]);
    if (member.publicId) marks.add(member.publicId);
    const mark = (rows: { _id: unknown; publicId?: unknown; reference?: unknown }[]) => {
      for (const { _id, publicId, reference } of rows) for (const each of [_id, publicId, reference]) if (each) marks.add(String(each));
    };
    mark(accounts);

    // What other members have about this one: payments to them, and
    // schedules that pay them.
    const paidIn = await Transfer.collection.find({ recipientMemberId: memberId }, inTx).toArray();
    const theirSchedules = await Schedule.collection.find({ recipientMemberId: memberId }, inTx).toArray();
    mark(paidIn as Row[]);
    mark(theirSchedules as Row[]);

    const linkedJournals = await this.eraseLedger(memberId, accountIds, paidIn.flatMap(({ journalIds }) => journalIds as Id[]), marks, session);

    // The sender's day limit no longer counts a payment that is gone.
    for (const { memberId: sender, effectiveDate, amountCents } of paidIn) {
      await TransferUsage.collection.updateOne({ memberId: sender, kind: TransferKind.P2p, date: effectiveDate }, { $inc: { sentCents: -amountCents, count: -1 } }, inTx);
    }
    await Transfer.collection.deleteMany({ recipientMemberId: memberId }, inTx);
    await ScheduleDate.collection.deleteMany({ scheduleId: { $in: theirSchedules.map(({ _id }) => _id) } }, inTx);
    await Schedule.collection.deleteMany({ recipientMemberId: memberId }, inTx);
    await P2pRecipient.collection.deleteMany({ $or: [{ memberId }, { recipientMemberId: memberId }] }, inTx);

    const requests = await ReversalRequest.collection.find({ $or: [{ memberIds: memberId }, { journalId: { $in: linkedJournals } }] }, inTx).toArray();
    mark(requests as Row[]);
    await ReversalRequest.collection.deleteMany({ _id: { $in: requests.map(({ _id }) => _id) } }, inTx);

    // Their own records.
    for (const model of OWNED) {
      mark((await model.collection.find({ memberId }, { session, projection: { publicId: 1, reference: 1 } }).toArray()) as Row[]);
      await model.collection.deleteMany({ memberId }, inTx);
    }
    mark((await Hold.collection.find({ accountId: { $in: accountIds } }, { session, projection: { publicId: 1 } }).toArray()) as Row[]);
    mark((await Session.collection.find({ subjectType: SessionSubjectType.Member, subjectId: memberId }, { session, projection: { publicId: 1 } }).toArray()) as Row[]);
    await Hold.collection.deleteMany({ accountId: { $in: accountIds } }, inTx);
    await Notification.collection.deleteMany({ $or: [{ journalId: { $in: linkedJournals } }, { "link.id": { $in: [...marks] } }] }, inTx);
    await Account.collection.deleteMany({ memberId }, inTx);
    const { deletedCount } = await Member.collection.deleteOne({ _id: memberId }, inTx);
    if (deletedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The member changed at the same moment");

    const erased = { memberId, accountIds, email: member.email, marks };
    await this.eraseTraces(erased, session);
    return erased;
  }

  // Again after the commit: a sign-in, a page or a job that had read the
  // member a moment before may have written one more record.
  public async sweep(erased: IErasedMember): Promise<void> {
    for (const model of OWNED) await model.collection.deleteMany({ memberId: erased.memberId });
    await this.eraseTraces(erased);
    // The address starts over: no lock and no count from before.
    await lockoutService.clear(SessionSubjectType.Member, erased.email);
    const subjects = [erased.email, String(erased.memberId)].map((subject) => utils.sha256(subject.toLowerCase()));
    await RateLimit.collection.deleteMany({ key: { $in: Object.values(RateLimitBucket).flatMap((bucket) => subjects.map((subject) => `${bucket}:${subject}`)) } });
  }

  // Sign-ins, messages, stored answers and audit records.
  private async eraseTraces({ memberId, email, marks }: IErasedMember, session?: ClientSession) {
    const inTx = { session };
    await Session.collection.deleteMany({ subjectType: SessionSubjectType.Member, subjectId: memberId }, inTx);
    await PendingSignIn.collection.deleteMany({ subjectId: memberId }, inTx);
    await Notification.collection.deleteMany({ subjectType: SessionSubjectType.Member, subjectId: memberId }, inTx);
    await RecipientConfirmation.collection.deleteMany({ $or: [{ memberId }, { recipientMemberId: memberId }] }, inTx);
    // The log keeps an address masked, except in the test databases.
    await EmailOutbox.collection.deleteMany({ $or: [{ recipient: email }, { to: logger.maskEmail(email) }] }, inTx);

    const answers: Id[] = [];
    for await (const { _id, scope, responseBody } of IdempotencyKey.collection.find({}, { session, projection: { scope: 1, responseBody: 1 } })) {
      if (this.mentions([scope, responseBody], marks)) answers.push(_id as Id);
    }
    await IdempotencyKey.collection.deleteMany({ _id: { $in: answers } }, inTx);

    const blank = { actor: { type: AuditActorType.System, id: null, role: null }, outcome: AuditOutcome.Success, ip: null, userAgent: null, requestId: null, sessionId: null, reason: null, details: null, erased: true };
    const records: Id[] = [];
    const postings: Id[] = [];
    // A journal that stays (another member's side) keeps its audit record's
    // action and target: ledger:verify asks for one for each journal.
    const kept = new Set<string>();
    for await (const { _id } of Journal.collection.find({ idempotencyKey: { $regex: "^erased:" } }, { session, projection: { _id: 1 } })) kept.add(String(_id));
    for await (const { _id, action, actor, target, sessionId, details } of AuditLog.collection.find({ erased: { $ne: true } }, { session, projection: { action: 1, actor: 1, target: 1, sessionId: 1, details: 1 } })) {
      if (action === AuditAction.JournalPosted && kept.has(target?.id)) postings.push(_id as Id);
      else if (this.mentions([actor, target, sessionId, details], marks)) records.push(_id as Id);
    }
    await AuditLog.collection.updateMany({ _id: { $in: postings } }, { $set: blank }, inTx);
    await AuditLog.collection.updateMany({ _id: { $in: records } }, { $set: { ...blank, action: AuditAction.RecordErased, target: null } }, inTx);
  }

  // ----- The ledger -----

  // Every journal on the member's accounts or made for them. One that touches no other
  // member goes, and the credit union's own accounts are worked out again
  // without it. Returns every journal that was removed or changed.
  private async eraseLedger(memberId: Id, accountIds: Id[], alsoNeutral: Id[], marks: Set<string>, session: ClientSession): Promise<Id[]> {
    const inTx = { session };
    const own = new Set(accountIds.map(String));
    const onAccounts = (await LedgerEntry.collection.distinct("journalId", { accountId: { $in: accountIds } }, inTx)) as Id[];
    // And those only on the credit union's own accounts, made for a record
    // of the member: a settlement, a bill's delivery, a check's collection.
    const sources: Id[] = [];
    for (const model of [Transfer, CheckDeposit, Dispute, CashRequest] as unknown as mongoose.Model<Row>[]) {
      sources.push(...(await model.collection.find({ memberId }, { session, projection: { _id: 1 } }).toArray()).map(({ _id }) => _id as Id));
    }
    const related = await Journal.collection.find({ $or: [{ relatedId: { $in: sources } }, { reversesJournalId: { $in: onAccounts } }] }, { session, projection: { _id: 1 } }).toArray();
    const touched = [...new Map([...onAccounts, ...related.map(({ _id }) => _id as Id)].map((id) => [String(id), id])).values()];
    const entries = await LedgerEntry.collection.find({ journalId: { $in: touched } }, inTx).sort({ _id: 1 }).toArray();
    const internal = new Set((await Account.collection.find({ kind: AccountKind.Internal }, { session, projection: { _id: 1 } }).toArray()).map(({ _id }) => String(_id)));
    const shared = new Set(entries.filter(({ accountId }) => !own.has(String(accountId)) && !internal.has(String(accountId))).map(({ journalId }) => String(journalId)));

    const gone = touched.filter((id) => !shared.has(String(id)));
    // Also the sender's own overdraft move that went with a payment here.
    const neutral = [...new Map([...touched.filter((id) => shared.has(String(id))), ...alsoNeutral].map((id) => [String(id), id])).values()];

    for (const { _id, reference } of await Journal.collection.find({ _id: { $in: [...gone, ...neutral] } }, { session, projection: { reference: 1 } }).toArray()) {
      marks.add(String(reference));
      if (!neutral.some((id) => String(id) === String(_id))) marks.add(String(_id));
    }

    // Removed whole.
    await LedgerEntry.collection.deleteMany({ journalId: { $in: gone } }, inTx);
    await Journal.collection.deleteMany({ _id: { $in: gone } }, inTx);
    const firstRemoved = new Map<string, number>();
    for (const { journalId, accountId, accountVersion } of entries) {
      const id = String(accountId);
      if (shared.has(String(journalId)) || !internal.has(id)) continue;
      firstRemoved.set(id, Math.min(firstRemoved.get(id) ?? Infinity, accountVersion as number));
    }
    for (const [id, version] of firstRemoved) await this.rebuild(new Types.ObjectId(id), version, session);

    // Kept for the other member, naming nobody.
    const mine = entries.filter(({ journalId, accountId }) => shared.has(String(journalId)) && own.has(String(accountId)));
    await this.moveToPastActivity(mine as unknown as Entry[], session);
    await LedgerEntry.collection.updateMany({ journalId: { $in: neutral } }, { $set: { description: NEUTRAL_MEMO } }, inTx);
    await this.inBatches(
      neutral.map((_id) => ({
        updateOne: {
          filter: { _id },
          update: {
            $set: { type: JournalType.PastActivity, memo: NEUTRAL_MEMO, initiator: { type: AuditActorType.System, id: null }, idempotencyKey: `erased:${String(_id)}`, contentHash: "erased", requestId: null, reference: ledgerService.newReference() },
            $unset: { relatedId: 1, reversesJournalId: 1 },
          },
        },
      })),
      (operations) => Journal.collection.bulkWrite(operations as never, { session, ordered: true }),
    );
    await JournalClaim.collection.deleteMany({ _id: { $in: [...gone, ...neutral] } }, inTx);
    return [...gone, ...neutral];
  }

  // One of the credit union's own accounts, from the first entry that went:
  // no version is skipped and every running balance adds up again. Lowest
  // version first, so no two entries ever hold the same one.
  private async rebuild(accountId: Id, from: number, session: ClientSession) {
    const account = (await Account.collection.findOne({ _id: accountId }, { session }))!;
    const before = await LedgerEntry.collection.findOne({ accountId, accountVersion: { $lt: from } }, { session, sort: { accountVersion: -1 } });
    let version = (before?.accountVersion as number) ?? 0;
    let balanceCents = (before?.balanceAfterCents as number) ?? 0;
    const operations: AnyBulkWriteOperation[] = [];
    for await (const entry of LedgerEntry.collection.find({ accountId, accountVersion: { $gt: from } }, { session }).sort({ accountVersion: 1 })) {
      version += 1;
      balanceCents += this.change(account.normalSide, entry as unknown as Entry);
      operations.push({ updateOne: { filter: { _id: entry._id }, update: { $set: { accountVersion: version, balanceAfterCents: balanceCents } } } });
    }
    await this.inBatches(operations, (batch) => LedgerEntry.collection.bulkWrite(batch as never, { session, ordered: true }));
    await this.setBalance(account, version, balanceCents, session);
  }

  // The erased member's side of payments with other members.
  private async moveToPastActivity(entries: Entry[], session: ClientSession) {
    if (!entries.length) return;
    const account = (await Account.collection.findOne({ glCode: GlCode.PastActivity }, { session }))!;
    let version = account.version as number;
    let balanceCents = account.balanceCents as number;
    const operations: AnyBulkWriteOperation[] = entries.map((entry) => {
      version += 1;
      balanceCents += this.change(account.normalSide, entry);
      return { updateOne: { filter: { _id: entry._id }, update: { $set: { accountId: account._id, accountVersion: version, balanceAfterCents: balanceCents } } } };
    });
    await this.inBatches(operations, (batch) => LedgerEntry.collection.bulkWrite(batch as never, { session, ordered: true }));
    await this.setBalance(account, version, balanceCents, session);
  }

  // Only from the version that was read: a posting at the same moment makes
  // one of the two transactions start over.
  private async setBalance(account: Record<string, unknown>, version: number, balanceCents: number, session: ClientSession) {
    const accountId = account._id as Id;
    const last = await LedgerEntry.collection.findOne({ accountId }, { session, sort: account.glCode === GlCode.PastActivity ? { effectiveDate: -1 } : { accountVersion: -1 } });
    const { matchedCount } = await Account.collection.updateOne(
      { _id: accountId, version: account.version as number },
      { $set: { version, balanceCents, lastEffectiveDate: last?.effectiveDate ?? null, updatedAt: new Date() } },
      { session },
    );
    if (matchedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account changed at the same moment");
  }

  private change(normalSide: unknown, { side, amountCents }: Pick<Entry, "side" | "amountCents">) {
    return (normalSide === NormalSide.Debit) === (side === EntrySide.Debit) ? amountCents : -amountCents;
  }

  private async inBatches(operations: AnyBulkWriteOperation[], write: (batch: AnyBulkWriteOperation[]) => Promise<unknown>) {
    for (let at = 0; at < operations.length; at += BATCH) await write(operations.slice(at, at + BATCH));
  }

  private mentions(value: unknown, marks: Set<string>) {
    return (JSON.stringify(value) ?? "").match(WORDS)?.some((word) => marks.has(word)) ?? false;
  }
}

interface Entry {
  _id: Id;
  side: EntrySide;
  amountCents: number;
}

export const memberErasureService = new MemberErasureService();
