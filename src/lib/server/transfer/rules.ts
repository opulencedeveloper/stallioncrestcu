import { ClientSession, Types } from "mongoose";
import { formatCents } from "../../../utils/money";
import { AccountStatus, AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditActorType } from "../audit/enum";
import { IStoredAnswer } from "../idempotency/interface";
import { JobName } from "../job/enum";
import { IInitiator } from "../ledger/interface";
import { idempotencyService } from "../idempotency/service";
import { onDuplicateRetry } from "../ledger/error";
import { MemberStatus } from "../member/enum";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { Schedule } from "../schedule/entity";
import { Transfer, TransferUsage } from "./entity";
import { TransferKind, TransferRefusal, UsageKind } from "./enum";
import { TransferRefused } from "./error";
import { ITransfer, ITransferAccountDto, ITransferContext } from "./interface";
import { MEMBER_ROLE } from "../utils/auth";

export const CERTIFICATE_REFUSED = "A certificate can't be used for this. Money moves in or out of a certificate only by opening or closing it. Nothing moved.";

// What every transfer needs, between accounts here and with other banks.
// All of it runs inside the money transaction.
class TransferRules {
  // The answer this key already got (D39). Looked up before anything else,
  // so a repeat is answered even if the money or the confirmation is gone.
  // Without the stored answer (48 hours) it is built from the transfer.
  public async earlierAnswer(
    { memberId, key }: ITransferContext,
    requestHash: string,
    answer: (transfer: ITransfer, own: AccountDocument[]) => IStoredAnswer,
    session: ClientSession,
  ): Promise<IStoredAnswer | null> {
    const stored = await idempotencyService.find(this.scope(memberId), key, session);
    const transfer = stored ? null : await Transfer.findOne({ memberId, idempotencyKey: key }, null, { session }).lean();
    const before = stored ?? transfer;
    if (!before) {
      // A key a schedule used, long ago, is still taken (D54).
      const scheduled = await Schedule.exists({ memberId, $or: [{ idempotencyKey: key }, { changeKeys: key }] }).session(session);
      if (scheduled) throw new TransferRefused(TransferRefusal.KeyMismatch, 422, "This request was already used for a different transfer. Nothing moved.");
      return null;
    }
    if (before.requestHash !== requestHash) {
      throw new TransferRefused(TransferRefusal.KeyMismatch, 422, "This request was already used for a different transfer. Nothing moved.");
    }
    if (stored) return { status: stored.responseStatus, body: stored.responseBody };
    return answer(transfer!, await accountService.listForMember(memberId, session));
  }

  // The member, or the schedules job on a schedule's date (D54).
  public initiator({ memberId, schedule }: ITransferContext): IInitiator {
    return schedule ? { type: AuditActorType.Job, id: JobName.Schedules } : { type: AuditActorType.Member, id: memberId };
  }

  // For the audit record: a member has a role, a job doesn't.
  public actor(context: ITransferContext) {
    const by = this.initiator(context);
    return { ...by, ...(by.type === AuditActorType.Member && { role: MEMBER_ROLE }) };
  }

  // What a transfer made for a schedule's date keeps (D54).
  public scheduledFields({ schedule }: ITransferContext) {
    return schedule ? { scheduleId: schedule.scheduleId, scheduledFor: schedule.date } : {};
  }

  public storeAnswer({ memberId, key }: ITransferContext, requestHash: string, answer: IStoredAnswer, session: ClientSession) {
    return idempotencyService.store(this.scope(memberId), key, requestHash, answer, session);
  }

  // Read inside the money transaction (D72): a transfer racing a staff lock
  // either took its snapshot before the lock committed, and is ordered
  // before it, or is refused here. A lock has its own reason, so a
  // schedule's date says why it was skipped.
  public async activeMember(memberId: string, session: ClientSession): Promise<MemberDocument> {
    const member = await memberService.findById(memberId, session);
    if (member?.status === MemberStatus.Active) return member;
    const reason = member?.status === MemberStatus.Locked ? TransferRefusal.MemberLocked : TransferRefusal.MemberNotActive;
    throw new TransferRefused(reason, 403, "Your membership can't move money right now. Nothing moved.");
  }

  // Someone else's account, an internal one and an unknown id: one 404.
  // A certificate takes part in no transfer, payment, schedule or deposit
  // (D60): only its own opening and closing name one, through
  // certificateService.
  // `fields`: the request's field for each id, named in a refusal.
  public async ownAccounts(memberId: string, ids: string[], session: ClientSession, fields?: string[]) {
    const own = await accountService.listForMember(memberId, session);
    return ids.map((id, index) => {
      const account = own.find(({ publicId }) => publicId === id);
      if (!account) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
      if (account.type === AccountType.Certificate) {
        throw new TransferRefused(TransferRefusal.CertificateNotAllowed, 422, CERTIFICATE_REFUSED, { field: fields?.[index] ?? (ids.length > 1 && index > 0 ? "toAccountId" : "fromAccountId") });
      }
      return account;
    });
  }

  public checkOpen(account: AccountDocument, field: string) {
    if (account.status === AccountStatus.Open) return;
    throw new TransferRefused(TransferRefusal.AccountNotOpen, 422, "This account can't be used for transfers right now. Nothing moved.", { field });
  }

  public notEnough(availableCents: number) {
    return new TransferRefused(TransferRefusal.InsufficientFunds, 422, `You have ${formatCents(availableCents)} available in this account. Nothing moved.`, {
      field: "amountCents",
      availableCents,
    });
  }

  public available(account: AccountDocument) {
    return Math.max(0, account.balanceCents - account.holdsCents);
  }

  public nameOf(account: AccountDocument) {
    return `${account.type} ${accountService.maskedNumber(account)}`;
  }

  public usageOn(date: string, memberId: string, kind: TransferKind | UsageKind, session?: ClientSession) {
    return TransferUsage.findOne({ memberId, kind, date }, null, { session }).lean();
  }

  // A transfer that ran at the same time makes this one start over on the
  // new number (D40).
  public async countOn(date: string, memberId: string, kind: TransferKind | UsageKind, amountCents: number, session: ClientSession) {
    const usage = await this.usageOn(date, memberId, kind, session);
    await onDuplicateRetry("Another transfer counted towards the limit first", async () => {
      if (!usage) {
        await TransferUsage.create([{ memberId, kind, date, sentCents: amountCents, count: 1 }], { session });
        return;
      }
      const { modifiedCount } = await TransferUsage.updateOne({ _id: usage._id, sentCents: usage.sentCents }, { $inc: { sentCents: amountCents, count: 1 } }, { session });
      if (modifiedCount !== 1) throw new Error("The day's usage changed inside its own transaction");
    });
  }

  // A cancelled transfer gives its amount back to the day it was sent.
  public async giveBackOn(date: string, memberId: string, kind: TransferKind | UsageKind, amountCents: number, session: ClientSession) {
    const usage = await this.usageOn(date, memberId, kind, session);
    if (!usage || usage.sentCents < amountCents) throw new Error("The day's usage doesn't hold this transfer");
    await TransferUsage.updateOne({ _id: usage._id }, { $inc: { sentCents: -amountCents, count: -1 } }, { session });
  }

  public accountDto(id: Types.ObjectId | undefined, own: AccountDocument[]): ITransferAccountDto | null {
    const account = id && own.find((candidate) => candidate.id === String(id));
    return account ? { id: account.publicId!, type: account.type, maskedNumber: accountService.maskedNumber(account) } : null;
  }

  private scope(memberId: string) {
    return `member:${memberId}`;
  }
}

export const transferRules = new TransferRules();
