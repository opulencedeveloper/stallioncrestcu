import { ClientSession, Types } from "mongoose";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { HoldReason } from "../hold/enum";
import { holdService } from "../hold/service";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { onDuplicateRetry } from "../ledger/error";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { linkedAccountService } from "../linked-account/service";
import { Transfer } from "../transfer/entity";
import { TransferKind, TransferRefusal, TransferRequestType, TransferStatus } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ExternalKind, ITransfer, ITransferContext } from "../transfer/interface";
import { transferRules } from "../transfer/rules";
import { MEMBER_ROLE } from "../utils/auth";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { IExternalScheduleDto, IExternalTransfer, IExternalTransferBody, ISteppedTransfer } from "./interface";
import { externalTransferRules } from "./rules";

// How the answer to a key is built, now or from the transfer later.
type Answer = (transfer: ITransfer, own: AccountDocument[]) => IStoredAnswer;

const AUDIT_ACTIONS = {
  ach: {
    [TransferStatus.Pending]: AuditAction.ExternalTransferPending,
    [TransferStatus.Processing]: AuditAction.ExternalTransferProcessing,
    [TransferStatus.Posted]: AuditAction.ExternalTransferPosted,
    [TransferStatus.Returned]: AuditAction.ExternalTransferReturned,
    [TransferStatus.Cancelled]: AuditAction.ExternalTransferCancelled,
    [TransferStatus.Failed]: AuditAction.ExternalTransferFailed,
  },
  billpay: {
    [TransferStatus.Pending]: AuditAction.BillPaymentPending,
    [TransferStatus.Processing]: AuditAction.BillPaymentProcessing,
    [TransferStatus.Posted]: AuditAction.BillPaymentPosted,
    [TransferStatus.Returned]: AuditAction.BillPaymentReturned,
    [TransferStatus.Cancelled]: AuditAction.BillPaymentCancelled,
    [TransferStatus.Failed]: AuditAction.BillPaymentFailed,
  },
  international: {
    [TransferStatus.Pending]: AuditAction.InternationalTransferPending,
    [TransferStatus.Processing]: AuditAction.InternationalTransferProcessing,
    [TransferStatus.Posted]: AuditAction.InternationalTransferPosted,
    [TransferStatus.Returned]: AuditAction.InternationalTransferReturned,
    [TransferStatus.Cancelled]: AuditAction.InternationalTransferCancelled,
    [TransferStatus.Failed]: AuditAction.InternationalTransferFailed,
  },
};

// Transfers with other banks, as far as the member does something (D50).
// Simulated: the other banks exist only in linked-account/constant.ts. The
// jobs take them through the rest (steps.ts).
class ExternalTransferService {
  // Pending. Out: the amount goes on hold. In: nothing else changes yet.
  public async submit(body: IExternalTransferBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction((session) => this.submitIn(body, context, answer, session));
  }

  // Inside a transaction: also a schedule's date, with what the job records
  // in the same transaction (D54).
  public async submitIn(body: IExternalTransferBody, context: ITransferContext, answer: Answer, session: ClientSession): Promise<IStoredAnswer> {
    const { memberId, key } = context;
    const { kind, amountCents } = body;
    const requestHash = idempotencyService.requestHash(TransferRequestType.External, body);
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
    const by = transferRules.initiator(context);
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
            history: [{ status: TransferStatus.Pending, at: now, by: { type: by.type, id: by.id ?? null } }],
            completedAt: null,
            idempotencyKey: key,
            requestHash,
            ...transferRules.scheduledFields(context),
            createdAt: now,
          },
        ],
        { session },
      ),
    );
    return this.submitted(transfer.toObject() as IExternalTransfer, context, requestHash, answer, session);
  }

  // The end of every submit: audit, the schedule's record, the answer.
  public async submitted(transfer: ISteppedTransfer, context: ITransferContext, requestHash: string, answer: Answer, session: ClientSession) {
    await this.audit(transfer, TransferStatus.Pending, transferRules.initiator(context), session, context.sessionId);
    if (context.schedule) await context.schedule.record(transfer, session);
    const result = answer(transfer, await accountService.listForMember(context.memberId, session));
    await transferRules.storeAnswer(context, requestHash, result, session);
    return result;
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
      if (!transfer || !externalTransferRules.isStepped(transfer)) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
      const what = externalTransferRules.isBillPay(transfer) ? "payment" : "transfer";
      const own = () => accountService.listForMember(memberId, session);
      // The stored answer is gone after 48 hours; the key is still here.
      if (transfer.cancelKey === key) return answer(transfer, await own());
      const now = clock.now();
      if (transfer.status === TransferStatus.Cancelled) {
        throw new TransferRefused(TransferRefusal.NotCancellable, 409, `This ${what} is already cancelled.`);
      }
      if (!externalTransferRules.canCancel(transfer, now)) {
        throw new TransferRefused(TransferRefusal.NotCancellable, 409, `It's too late to cancel this ${what}.`);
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
  // With a date: the dates of a schedule's transfer on that day; the limits
  // are still today's.
  public async schedule(memberId: string, on?: string): Promise<IExternalScheduleDto> {
    const now = clock.now();
    const today = calendarDate.of(now);
    const { delay, ...dates } = on ? externalTransferRules.datesOn(on) : { ...externalTransferRules.datesFor(now), delay: undefined };
    const left = async (kind: ExternalKind) => this.leftCents(kind, (await transferRules.usageOn(today, memberId, kind))?.sentCents);
    return {
      today,
      ...dates,
      cutoffAt: businessCalendar.cutoff(dates.businessDate).toISOString(),
      delay: delay === undefined ? externalTransferRules.delayOf(now, dates.businessDate) : delay,
      leftTodayCents: {
        [TransferKind.ExternalOut]: await left(TransferKind.ExternalOut),
        [TransferKind.ExternalIn]: await left(TransferKind.ExternalIn),
        [TransferKind.BillPay]: Math.max(0, config.transfers.billPay.perDayCents - ((await transferRules.usageOn(today, memberId, TransferKind.BillPay))?.sentCents ?? 0)),
      },
    };
  }

  // One state on, only from the state that was read, with its history and
  // audit record. For the steps in steps.ts too.
  public async move<T extends ISteppedTransfer>(
    transfer: T,
    status: TransferStatus,
    values: Partial<ISteppedTransfer>,
    by: IInitiator,
    now: Date,
    session: ClientSession,
    sessionId?: string,
  ): Promise<T> {
    const moved = await Transfer.findOneAndUpdate(
      { _id: transfer._id, status: transfer.status, completedAt: null },
      { $set: { status, ...values }, $push: { history: { status, at: now, by: { type: by.type, id: by.id ?? null } } } },
      { session, returnDocument: "after" },
    ).lean();
    if (!moved) throw new Error("The transfer changed inside its own transaction");
    await this.audit(moved as unknown as T, status, by, session, sessionId);
    return moved as unknown as T;
  }

  public expectEnded(ended: unknown) {
    if (!ended) throw new Error("The hold of this transfer is already over");
  }

  public async accountName({ memberId, fromAccountId, toAccountId }: ITransfer, session?: ClientSession) {
    const own = await accountService.listForMember(String(memberId), session);
    return transferRules.nameOf(own.find(({ id }) => id === String(fromAccountId ?? toAccountId))!);
  }

  private async checkLimits(memberId: string, kind: ExternalKind, amountCents: number, today: string, session: ClientSession) {
    const { perTransferCents, perDayCents } = this.limitsOf(kind);
    const leftTodayCents = this.leftCents(kind, (await transferRules.usageOn(today, memberId, kind, session))?.sentCents);
    const refuse = (reason: TransferRefusal, limitCents: number, message: string) =>
      new TransferRefused(reason, 422, message, { field: "amountCents", limitCents, leftTodayCents });
    if (amountCents > perTransferCents) throw refuse(TransferRefusal.OverTransferLimit, perTransferCents, "That amount is too large.");
    if (amountCents > leftTodayCents) throw refuse(TransferRefusal.OverDailyLimit, perDayCents, "That amount is too large.");
  }

  private leftCents(kind: ExternalKind, sentCents = 0) {
    return Math.max(0, this.limitsOf(kind).perDayCents - sentCents);
  }

  // Money brought in has no limit (owner, 2026-12-25).
  private limitsOf(kind: ExternalKind) {
    return kind === TransferKind.ExternalIn ? config.transfers.externalIn : config.transfers.external;
  }

  private audit(transfer: ISteppedTransfer, status: TransferStatus, by: IInitiator, session: ClientSession, sessionId?: string) {
    const { kind, reference, amountCents, returnCode, failure } = transfer;
    return auditService.record(
      {
        actor: { ...by, ...(by.type === AuditActorType.Member && { role: MEMBER_ROLE }) },
        action: AUDIT_ACTIONS[externalTransferRules.isInternational(transfer) ? "international" : externalTransferRules.isBillPay(transfer) ? "billpay" : "ach"][status as keyof (typeof AUDIT_ACTIONS)["ach"]],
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
