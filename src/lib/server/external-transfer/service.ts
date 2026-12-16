import { ClientSession, Types } from "mongoose";
import { formatCents } from "../../../utils/money";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { emailService } from "../email/service";
import { HoldReason } from "../hold/enum";
import { holdService } from "../hold/service";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { onDuplicateRetry } from "../ledger/error";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { linkedAccountService } from "../linked-account/service";
import { memberService } from "../member/service";
import { Transfer } from "../transfer/entity";
import { TransferKind, TransferRefusal, TransferRequestType, TransferStatus } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ExternalKind, ITransfer, ITransferContext } from "../transfer/interface";
import { transferRules } from "../transfer/rules";
import { MEMBER_ROLE } from "../utils/auth";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { IExternalScheduleDto, IExternalTransfer, IExternalTransferBody } from "./interface";
import { externalTransferRules } from "./rules";

// How the answer to a key is built, now or from the transfer later.
type Answer = (transfer: ITransfer, own: AccountDocument[]) => IStoredAnswer;

const AUDIT_ACTIONS = {
  [TransferStatus.Pending]: AuditAction.ExternalTransferPending,
  [TransferStatus.Processing]: AuditAction.ExternalTransferProcessing,
  [TransferStatus.Posted]: AuditAction.ExternalTransferPosted,
  [TransferStatus.Returned]: AuditAction.ExternalTransferReturned,
  [TransferStatus.Cancelled]: AuditAction.ExternalTransferCancelled,
  [TransferStatus.Failed]: AuditAction.ExternalTransferFailed,
};

// Transfers with other banks, as far as the member does something (D50).
// Simulated: the other banks exist only in linked-account/constant.ts. The
// jobs take them through the rest (steps.ts).
class ExternalTransferService {
  // Pending. Out: the amount goes on hold. In: nothing else changes yet.
  public async submit(body: IExternalTransferBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    const { memberId, sessionId, key } = context;
    const { kind, amountCents } = body;
    const requestHash = idempotencyService.requestHash(TransferRequestType.External, body);
    return ledgerService.transaction(async (session) => {
      const earlier = await transferRules.earlierAnswer(context, requestHash, answer, session);
      if (earlier) return earlier;
      const now = clock.now();
      await transferRules.activeMember(memberId, session);
      const isOut = kind === TransferKind.ExternalOut;
      const [account] = await transferRules.ownAccounts(memberId, [body.accountId], session);
      const linked = await linkedAccountService.use(memberId, body.linkedAccountId, session);
      if (!linked) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
      transferRules.checkOpen(account, "accountId");
      await this.checkLimits(memberId, kind, amountCents, calendarDate.of(now), session);

      const transferId = new Types.ObjectId();
      const by: IInitiator = { type: AuditActorType.Member, id: memberId };
      const { availableOn, ...dates } = externalTransferRules.datesFor(now);
      let holdId: Types.ObjectId | null = null;
      if (isOut) {
        const availableCents = transferRules.available(account);
        if (amountCents > availableCents) throw transferRules.notEnough(availableCents);
        const hold = await holdService.place({ accountId: account.id, amountCents, reason: HoldReason.AchPending, placedBy: by, relatedId: transferId.toString(), releaseOn: dates.businessDate }, session);
        holdId = hold._id;
      }
      const effectiveDate = calendarDate.of(now);
      await transferRules.countOn(effectiveDate, memberId, kind, amountCents, session);
      const [transfer] = await onDuplicateRetry("This key was used a moment ago", () =>
        Transfer.create(
          [
            {
              _id: transferId,
              reference: ledgerService.newReference(),
              kind,
              status: TransferStatus.Pending,
              memberId,
              ...(isOut ? { fromAccountId: account._id } : { toAccountId: account._id, availableOn }),
              linkedAccountId: linked.id,
              bankName: linked.bank.name,
              otherAccount: { name: linked.account.name, maskedNumber: linked.account.maskedNumber },
              otherBankResult: (isOut ? linked.account.send : linked.account.bring) ?? null,
              amountCents,
              overdraftCents: 0,
              effectiveDate,
              ...dates,
              holdId,
              journalIds: [],
              history: [{ status: TransferStatus.Pending, at: now, by: { type: by.type, id: memberId } }],
              completedAt: null,
              idempotencyKey: key,
              requestHash,
              createdAt: now,
            },
          ],
          { session },
        ),
      );
      await this.audit(transfer, TransferStatus.Pending, by, session, sessionId);
      const result = answer(transfer.toObject(), await accountService.listForMember(memberId, session));
      await transferRules.storeAnswer(context, requestHash, result, session);
      return result;
    });
  }

  // While it is pending and before the cut-off moment of its business day,
  // by the clock. The cut-off job and this change the same record from the
  // same state, so only one of them can win.
  public async cancel(reference: string, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    const { memberId, sessionId, key } = context;
    const requestHash = idempotencyService.requestHash(TransferRequestType.Cancel, { reference });
    return ledgerService.transaction(async (session) => {
      const earlier = await transferRules.earlierAnswer(context, requestHash, answer, session);
      if (earlier) return earlier;
      await transferRules.activeMember(memberId, session);
      const transfer = await Transfer.findOne({ memberId, reference }, null, { session }).lean();
      if (!transfer || !externalTransferRules.isExternal(transfer)) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
      const own = () => accountService.listForMember(memberId, session);
      // The stored answer is gone after 48 hours; the key is still here.
      if (transfer.cancelKey === key) return answer(transfer, await own());
      const now = clock.now();
      if (transfer.status === TransferStatus.Cancelled) {
        throw new TransferRefused(TransferRefusal.NotCancellable, 409, "This transfer is already cancelled.");
      }
      if (!externalTransferRules.canCancel(transfer, now)) {
        throw new TransferRefused(TransferRefusal.NotCancellable, 409, "It's too late to cancel this transfer.");
      }
      const by: IInitiator = { type: AuditActorType.Member, id: memberId };
      if (transfer.holdId) await this.expectEnded(await holdService.release(String(transfer.holdId), by, session, String(transfer._id)));
      await transferRules.giveBackOn(transfer.effectiveDate, memberId, transfer.kind, transfer.amountCents, session);
      const cancelled = await this.move(transfer, TransferStatus.Cancelled, { completedAt: now, cancelKey: key }, by, now, session, sessionId);
      const result = answer(cancelled, await own());
      await transferRules.storeAnswer(context, requestHash, result, session);
      return result;
    });
  }

  // What a transfer sent now would do, for the review step. The server
  // works all of it out again when it is sent.
  public async schedule(memberId: string): Promise<IExternalScheduleDto> {
    const now = clock.now();
    const today = calendarDate.of(now);
    const dates = externalTransferRules.datesFor(now);
    const left = async (kind: ExternalKind) => this.leftCents((await transferRules.usageOn(today, memberId, kind))?.sentCents);
    return {
      today,
      ...dates,
      cutoffAt: businessCalendar.cutoff(dates.businessDate).toISOString(),
      delay: externalTransferRules.delayOf(now, dates.businessDate),
      leftTodayCents: { [TransferKind.ExternalOut]: await left(TransferKind.ExternalOut), [TransferKind.ExternalIn]: await left(TransferKind.ExternalIn) },
    };
  }

  // One state on, only from the state that was read, with its history and
  // audit record. For the steps in steps.ts too.
  public async move(
    transfer: IExternalTransfer,
    status: TransferStatus,
    values: Partial<IExternalTransfer>,
    by: IInitiator,
    now: Date,
    session: ClientSession,
    sessionId?: string,
  ): Promise<IExternalTransfer> {
    const moved = await Transfer.findOneAndUpdate(
      { _id: transfer._id, status: transfer.status, completedAt: null },
      { $set: { status, ...values }, $push: { history: { status, at: now, by: { type: by.type, id: by.id ?? null } } } },
      { session, returnDocument: "after" },
    ).lean();
    if (!moved) throw new Error("The transfer changed inside its own transaction");
    await this.audit(moved, status, by, session, sessionId);
    return moved as IExternalTransfer;
  }

  public expectEnded(ended: unknown) {
    if (!ended) throw new Error("The hold of this transfer is already over");
  }

  // After the transactions that returned or failed a transfer. Each email is
  // taken first and then sent, so two runs never send it twice. One that
  // can't be sent isn't tried again: the alert stays on the Security page.
  public async sendDueEmails(): Promise<number> {
    for (let count = 0; ; count++) {
      const transfer = await Transfer.findOneAndUpdate({ emailDue: true }, { $unset: { emailDue: 1 } }, { returnDocument: "after" }).lean();
      if (!transfer || !externalTransferRules.isExternal(transfer)) return count;
      const member = await memberService.findById(String(transfer.memberId));
      if (!member) continue;
      const { title, body } = externalTransferRules.bad(transfer, await this.accountName(transfer));
      await emailService.sendSecurityAlert(member.email, title, body);
    }
  }

  public async accountName({ memberId, fromAccountId, toAccountId }: ITransfer, session?: ClientSession) {
    const own = await accountService.listForMember(String(memberId), session);
    return transferRules.nameOf(own.find(({ id }) => id === String(fromAccountId ?? toAccountId))!);
  }

  private async checkLimits(memberId: string, kind: ExternalKind, amountCents: number, today: string, session: ClientSession) {
    const { perTransferCents, perDayCents } = config.transfers.external;
    const leftTodayCents = this.leftCents((await transferRules.usageOn(today, memberId, kind, session))?.sentCents);
    const what = kind === TransferKind.ExternalOut ? "send to other banks" : "bring from other banks";
    const refuse = (reason: TransferRefusal, limitCents: number, message: string) =>
      new TransferRefused(reason, 422, `${message} You have ${formatCents(leftTodayCents)} left today.`, { field: "amountCents", limitCents, leftTodayCents });
    if (amountCents > perTransferCents) throw refuse(TransferRefusal.OverTransferLimit, perTransferCents, `You can ${what} up to ${formatCents(perTransferCents)} at a time.`);
    if (amountCents > leftTodayCents) throw refuse(TransferRefusal.OverDailyLimit, perDayCents, `You can ${what} up to ${formatCents(perDayCents)} a day.`);
  }

  private leftCents(sentCents = 0) {
    return Math.max(0, config.transfers.external.perDayCents - sentCents);
  }

  private audit(transfer: ITransfer & { _id: Types.ObjectId }, status: TransferStatus, by: IInitiator, session: ClientSession, sessionId?: string) {
    const { kind, reference, amountCents, returnCode, failure } = transfer;
    return auditService.record(
      {
        actor: { ...by, ...(by.type === AuditActorType.Member && { role: MEMBER_ROLE }) },
        action: AUDIT_ACTIONS[status],
        outcome: status === TransferStatus.Returned || status === TransferStatus.Failed ? AuditOutcome.Failure : AuditOutcome.Success,
        target: { type: AuditTargetType.Transfer, id: String(transfer._id) },
        sessionId,
        reason: returnCode ?? failure ?? null,
        details: { kind, reference, amountCents },
      },
      session,
    );
  }
}

export const externalTransferService = new ExternalTransferService();
