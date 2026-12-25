import { ClientSession, Types } from "mongoose";
import { AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { externalTransferRules } from "../external-transfer/rules";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { LedgerErrorCode } from "../ledger/enum";
import { LedgerError, onDuplicateRetry } from "../ledger/error";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { linkedAccountService } from "../linked-account/service";
import { memberService } from "../member/service";
import { payeeService } from "../payee/service";
import { Transfer } from "../transfer/entity";
import { TransferKind, TransferRefusal } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransferContext } from "../transfer/interface";
import { transferRecords } from "../transfer/records";
import { transferRules } from "../transfer/rules";
import { transferService } from "../transfer/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { scheduleRules } from "./rules";
import { MEMBER_ROLE } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { MessageResponse } from "../utils/enum";
import { randomCode } from "../utils/random-code";
import { scheduleDates } from "./dates";
import { Schedule, ScheduleDate } from "./entity";
import { ScheduleAction, ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleRefusal, ScheduleSkipReason, ScheduleStatus } from "./enum";
import { ScheduleRefused } from "./error";
import { IScheduleBody, IScheduleChangeBody, IScheduleDetailsDto, IScheduleDto, ISchedule, IScheduleTimingDto, StoredSchedule } from "./interface";

// The kinds that go through the cut-off and business days.
const STEPPED = [TransferKind.ExternalOut, TransferKind.ExternalIn, TransferKind.BillPay];

const REQUEST = { create: "schedule", change: "schedule_change", skip: "schedule_skip", cancel: "schedule_cancel" };
// The per-transfer limit of each kind: checked when a schedule is set up
// or changed. The rest is checked on each date (D54).
const PER_TRANSFER: Record<TransferKind, () => number> = {
  [TransferKind.Internal]: () => config.transfers.internal.perTransferCents,
  [TransferKind.P2p]: () => config.transfers.p2p.perTransferCents,
  [TransferKind.ExternalOut]: () => config.transfers.external.perTransferCents,
  [TransferKind.ExternalIn]: () => config.transfers.externalIn.perTransferCents,
  [TransferKind.BillPay]: () => config.transfers.billPay.perTransferCents,
  // Never scheduled (the validator refuses it); here for completeness.
  [TransferKind.International]: () => config.transfers.international.perTransferCents,
};

// What is set up, after every check of the kind.
interface Parts {
  fromAccountId?: Types.ObjectId;
  toAccountId?: Types.ObjectId;
  recipientMemberId?: Types.ObjectId;
  recipientName?: string;
  note?: string;
  linkedAccountId?: Types.ObjectId;
  payeeId?: Types.ObjectId;
  otherName: string | null;
}

// Scheduled and recurring transfers (D54), as far as the member does
// something. The schedules job makes each date's transfer (steps.ts).
// Nothing here moves, holds or counts money: every change is one
// transaction with its audit record, and each raises the revision, so a
// change and the job at the same moment can't both win.
class ScheduleService {
  public async list(memberId: string): Promise<IScheduleDto[]> {
    const schedules = await Schedule.find({ memberId }).sort({ createdAt: -1, _id: -1 }).limit(config.schedules.pageSize * 4).lean();
    const own = await accountService.listForMember(memberId);
    return schedules.map((schedule) => this.toDto(schedule, own));
  }

  public async details(memberId: string, publicId: string): Promise<IScheduleDetailsDto | null> {
    const schedule = await Schedule.findOne({ memberId, publicId }).lean();
    if (!schedule) return null;
    const own = await accountService.listForMember(memberId);
    const dates = await ScheduleDate.find({ scheduleId: schedule._id }).sort({ date: -1 }).lean();
    const transfers = await Transfer.find({ scheduleId: schedule._id }).sort({ _id: -1 }).lean();
    const references = new Map(transfers.map(({ _id, reference }) => [String(_id), reference]));
    return {
      ...this.toDto(schedule, own),
      dates: dates.map(({ date, result, reason, transferId }) => ({ date, result, reason: reason ?? null, reference: transferId ? (references.get(String(transferId)) ?? null) : null })),
      transfers: transfers.map((transfer) => transferRecords.toRecord(transfer, own, new Map([[String(schedule._id), schedule.publicId]]))),
    };
  }

  // Set up: everything must be usable now and the amount within the kind's
  // per-transfer limit. Nothing is held or counted.
  public async create(body: IScheduleBody, context: ITransferContext): Promise<IStoredAnswer> {
    const { memberId, sessionId, key } = context;
    const requestHash = idempotencyService.requestHash(REQUEST.create, body);
    return ledgerService.transaction(async (session) => {
      const earlier = await this.earlierAnswer(context, requestHash, session, async () => {
        const created = await Schedule.findOne({ memberId, idempotencyKey: key }, null, { session }).lean();
        return created && { requestHash: created.requestHash, answer: () => this.answer(201, "The schedule is set up.", created, session) };
      });
      if (earlier) return earlier;
      const now = clock.now();
      const today = calendarDate.of(now);
      await transferRules.activeMember(memberId, session);
      const rule = this.ruleOf(body);
      this.checkDate(rule, body.startDate, today, "startDate");
      this.checkEnd(rule, body.startDate, 0);
      this.checkAmount(body.kind, body.amountCents);
      const parts = await this.partsOf(body, memberId, session);

      const active = await Schedule.find({ memberId, status: ScheduleStatus.Active }, { slot: 1 }, { session }).lean();
      const slot = Array.from({ length: config.schedules.max }, (_, index) => index + 1).find((free) => active.every((schedule) => schedule.slot !== free));
      if (!slot) throw new ScheduleRefused(ScheduleRefusal.TooMany, 409, `You can have up to ${config.schedules.max} active schedules. Cancel one first.`);
      const by = this.by(memberId);
      const [created] = await onDuplicateRetry("Another schedule was set up first", () =>
        Schedule.create(
          [
            {
              publicId: randomCode(config.accounts.publicIdAlphabet, config.accounts.publicIdLength),
              memberId,
              kind: body.kind,
              ...parts,
              amountCents: body.amountCents,
              ...rule,
              startDate: body.startDate,
              nextDate: body.startDate,
              datesRun: 0,
              status: ScheduleStatus.Active,
              slot,
              revision: 0,
              idempotencyKey: key,
              requestHash,
              changeKeys: [],
              history: [{ action: ScheduleAction.Created, at: now, by }],
              createdAt: now,
            },
          ],
          { session },
        ),
      );
      const schedule = created.toObject() as StoredSchedule;
      await this.audit(AuditAction.ScheduleCreated, schedule, this.initiator(memberId), session, sessionId);
      const result = await this.answer(201, "The schedule is set up.", schedule, session);
      await transferRules.storeAnswer(context, requestHash, result, session);
      return result;
    });
  }

  // The amount, the next date (and a monthly schedule's day) and the end.
  public async change(publicId: string, body: IScheduleChangeBody, context: ITransferContext): Promise<IStoredAnswer> {
    return this.act(publicId, REQUEST.change, body, context, "The schedule is changed.", async (schedule, now) => {
      const today = calendarDate.of(now);
      const rule = {
        frequency: schedule.frequency,
        monthDay: body.monthDay ?? schedule.monthDay,
        end: body.end ? this.endOf(schedule.frequency, body.end) : schedule.end,
      };
      if (body.monthDay !== undefined && schedule.frequency !== ScheduleFrequency.Monthly) {
        throw new ScheduleRefused(ScheduleRefusal.InvalidDate, 422, "Only a monthly schedule has a day of the month.", { field: "monthDay" });
      }
      const nextDate = body.nextDate ?? schedule.nextDate!;
      // A date that is already due keeps its place: the job takes it.
      if (body.nextDate !== undefined || body.monthDay !== undefined) this.checkDate(rule, nextDate, today, "nextDate");
      this.checkEnd(rule, nextDate, schedule.datesRun);
      const amountCents = body.amountCents ?? schedule.amountCents;
      this.checkAmount(schedule.kind, amountCents);
      return { $set: { amountCents, nextDate, monthDay: rule.monthDay, end: rule.end }, action: ScheduleAction.Changed, audit: AuditAction.ScheduleChanged };
    });
  }

  // The next date doesn't make a transfer; the schedule goes on.
  public async skip(publicId: string, context: ITransferContext): Promise<IStoredAnswer> {
    return this.act(publicId, REQUEST.skip, {}, context, "The next date is skipped.", async (schedule, now, session) => {
      const date = schedule.nextDate!;
      await this.recordDate(schedule, date, now, ScheduleDateResult.Skipped, session, { reason: ScheduleSkipReason.SkippedByMember });
      return { ...this.afterDate(schedule, date), action: ScheduleAction.Skipped, date, audit: AuditAction.ScheduleSkipped };
    });
  }

  public async cancel(publicId: string, context: ITransferContext): Promise<IStoredAnswer> {
    return this.act(publicId, REQUEST.cancel, {}, context, "The schedule is cancelled. Nothing more will be made.", async () => ({
      $set: { status: ScheduleStatus.Cancelled, nextDate: null },
      $unset: { slot: 1 },
      action: ScheduleAction.Cancelled,
      audit: AuditAction.ScheduleCancelled,
    }));
  }

  // The schedule after one of its dates came, made or skipped: its next
  // date, or finished. For the job too.
  public afterDate(schedule: StoredSchedule, date: string) {
    const datesRun = schedule.datesRun + 1;
    const nextDate = scheduleDates.next(schedule, date, datesRun);
    return nextDate
      ? { $set: { datesRun, nextDate } }
      : { $set: { datesRun, nextDate: null, status: ScheduleStatus.Finished }, $unset: { slot: 1 }, finished: true };
  }

  // One state on, only from the revision that was read. Another change that
  // won makes this transaction start over and see it.
  public async move(
    schedule: StoredSchedule,
    update: { $set: object; $unset?: object; action: ScheduleAction; date?: string; finished?: boolean },
    by: IInitiator,
    now: Date,
    session: ClientSession,
    key?: string,
  ): Promise<StoredSchedule> {
    const history = [{ action: update.action, at: now, by: { type: by.type, id: by.id ?? null }, ...(update.date && { date: update.date }) }];
    if (update.finished) history.push({ action: ScheduleAction.Finished, at: now, by: { type: by.type, id: by.id ?? null } });
    const moved = await Schedule.findOneAndUpdate(
      { _id: schedule._id, revision: schedule.revision, status: ScheduleStatus.Active },
      { $set: update.$set, ...(update.$unset && { $unset: update.$unset }), $inc: { revision: 1 }, $push: { history: { $each: history }, ...(key && { changeKeys: key }) } },
      { session, returnDocument: "after" },
    ).lean();
    if (!moved) throw new LedgerError(LedgerErrorCode.VersionConflict, "The schedule changed at the same moment");
    if (update.finished) {
      await this.audit(AuditAction.ScheduleFinished, moved, by, session);
      const text = scheduleRules.finished(moved);
      await notificationService.notify({ memberId: String(moved.memberId), kind: NotificationKind.ScheduleFinished, ...text, link: { type: NotificationLinkType.Schedule, id: moved.publicId } }, session);
    }
    return moved;
  }

  // The record of one date, in the transaction of its transfer or skip.
  // A second one for the same date can't be written (D54).
  public async recordDate(schedule: StoredSchedule, date: string, now: Date, result: ScheduleDateResult, session: ClientSession, extra: { reason?: ScheduleSkipReason; transferId?: Types.ObjectId }) {
    await onDuplicateRetry("This date was recorded at the same moment", () =>
      ScheduleDate.create(
        [{ scheduleId: schedule._id, memberId: schedule.memberId, date, ranAt: now, result, ...extra, idempotencyKey: this.keyOf(schedule, date) }],
        { session },
      ),
    );
  }

  public keyOf(schedule: Pick<StoredSchedule, "_id">, date: string) {
    return `schedule:${schedule._id}:${date}`;
  }

  public audit(action: AuditAction, schedule: StoredSchedule, by: IInitiator, session: ClientSession, sessionId?: string, extra: { reason?: string; details?: object } = {}) {
    return auditService.record(
      {
        actor: { ...by, ...(by.type === AuditActorType.Member && { role: MEMBER_ROLE }) },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Schedule, id: String(schedule._id) },
        sessionId,
        reason: extra.reason ?? null,
        // Never the note or a name: the member may write anything there.
        details: { kind: schedule.kind, amountCents: schedule.amountCents, frequency: schedule.frequency, nextDate: schedule.nextDate, ...extra.details },
      },
      session,
    );
  }

  public toDto(schedule: StoredSchedule, own: AccountDocument[]): IScheduleDto {
    const { upcomingShown } = config.schedules;
    return {
      id: schedule.publicId,
      kind: schedule.kind,
      status: schedule.status,
      amountCents: schedule.amountCents,
      from: transferRules.accountDto(schedule.fromAccountId, own),
      to: transferRules.accountDto(schedule.toAccountId, own),
      otherName: schedule.otherName ?? null,
      note: schedule.note ?? null,
      frequency: schedule.frequency,
      ...(schedule.monthDay !== undefined && schedule.monthDay !== null && { monthDay: schedule.monthDay }),
      end: { type: schedule.end.type, ...(schedule.end.count && { count: schedule.end.count }), ...(schedule.end.date && { date: schedule.end.date }) },
      startDate: schedule.startDate,
      nextDate: schedule.nextDate,
      upcoming: scheduleDates.upcoming(schedule, schedule.nextDate, schedule.datesRun, upcomingShown),
      lastDate: schedule.nextDate ? scheduleDates.last(schedule, schedule.nextDate, schedule.datesRun) : null,
      datesRun: schedule.datesRun,
      createdAt: schedule.createdAt.toISOString(),
      timing: schedule.nextDate && STEPPED.includes(schedule.kind) ? this.timingOf(schedule.nextDate) : null,
    };
  }

  private timingOf(date: string): IScheduleTimingDto {
    const { businessDate, settlesOn, availableOn, delay } = externalTransferRules.datesOn(date);
    return { businessDate, settlesOn, availableOn, delay };
  }

  // A change, skip or cancel of an active schedule, with its key (D39).
  private async act(
    publicId: string,
    request: string,
    body: object,
    context: ITransferContext,
    description: string,
    plan: (schedule: StoredSchedule, now: Date, session: ClientSession) => Promise<{ $set: object; $unset?: object; action: ScheduleAction; date?: string; finished?: boolean; audit: AuditAction }>,
  ): Promise<IStoredAnswer> {
    const { memberId, sessionId, key } = context;
    const requestHash = idempotencyService.requestHash(request, { publicId, ...body });
    return ledgerService.transaction(async (session) => {
      const schedule = await Schedule.findOne({ memberId, publicId }, null, { session }).lean();
      const earlier = await this.earlierAnswer(context, requestHash, session, async () =>
        // The stored answer is gone after 48 hours; the key is still here.
        schedule?.changeKeys.includes(key) ? { requestHash, answer: () => this.answer(200, description, schedule, session) } : null,
      );
      if (earlier) return earlier;
      if (!schedule) throw new ScheduleRefused(ScheduleRefusal.NotFound, 404, "We couldn't find that.");
      await transferRules.activeMember(memberId, session);
      if (schedule.status !== ScheduleStatus.Active) {
        const state = schedule.status === ScheduleStatus.Cancelled ? "cancelled" : "finished";
        throw new ScheduleRefused(ScheduleRefusal.NotActive, 409, `This schedule is already ${state}.`);
      }
      const now = clock.now();
      const { audit, ...update } = await plan(schedule, now, session);
      const by = this.initiator(memberId);
      const moved = await this.move(schedule, update, by, now, session, key);
      await this.audit(audit, moved, by, session, sessionId, update.date ? { details: { date: update.date } } : {});
      const result = await this.answer(200, description, moved, session);
      await transferRules.storeAnswer(context, requestHash, result, session);
      return result;
    });
  }

  // The kind's own checks, as its submit makes them, apart from money and
  // the day's limits: those are for each date.
  private async partsOf(body: IScheduleBody, memberId: string, session: ClientSession): Promise<Parts> {
    const notFound = () => new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
    switch (body.kind) {
      case TransferKind.Internal: {
        const [from, to] = await transferRules.ownAccounts(memberId, [body.fromAccountId!, body.toAccountId!], session);
        if (from.id === to.id) throw new TransferRefused(TransferRefusal.SameAccount, 400, "Choose two different accounts.", { field: "toAccountId" });
        transferRules.checkOpen(from, "fromAccountId");
        transferRules.checkOpen(to, "toAccountId");
        return { fromAccountId: from._id, toAccountId: to._id, otherName: null };
      }
      case TransferKind.P2p: {
        const [from] = await transferRules.ownAccounts(memberId, [body.fromAccountId!], session);
        transferRules.checkOpen(from, "fromAccountId");
        const recipientId = await transferService.confirmedRecipient(memberId, body.confirmation!, session);
        const [recipient, to] = [await memberService.findActiveById(recipientId, session), await accountService.findOpenChecking(recipientId, session)];
        if (!recipient || !to || recipientId === memberId) {
          throw new TransferRefused(TransferRefusal.RecipientUnavailable, 409, "Find the member again: the confirmation is no longer valid. Nothing was set up.", { field: "recipient" });
        }
        const recipientName = memberService.maskedName(recipient);
        return { fromAccountId: from._id, recipientMemberId: recipient._id, recipientName, ...(body.note && { note: body.note }), otherName: recipientName };
      }
      case TransferKind.ExternalOut:
      case TransferKind.ExternalIn: {
        const [account] = await transferRules.ownAccounts(memberId, [body.accountId!], session);
        const linked = await linkedAccountService.use(memberId, body.linkedAccountId!, session);
        if (!linked) throw notFound();
        transferRules.checkOpen(account, "accountId");
        const side = body.kind === TransferKind.ExternalOut ? { fromAccountId: account._id } : { toAccountId: account._id };
        return { ...side, linkedAccountId: linked.id, otherName: linked.nickname ?? `${linked.bank.name} ${linked.account.name} ${linked.account.maskedNumber}` };
      }
      case TransferKind.BillPay: {
        const [account] = await transferRules.ownAccounts(memberId, [body.accountId!], session);
        const payee = await payeeService.use(memberId, body.payeeId!, session);
        if (!payee) throw notFound();
        if (account.type !== AccountType.Checking) {
          throw new TransferRefused(TransferRefusal.NotChecking, 422, "Bills can be paid from checking only. Nothing was set up.", { field: "accountId" });
        }
        transferRules.checkOpen(account, "accountId");
        return { fromAccountId: account._id, payeeId: payee.id, otherName: payeeService.nameOf(payee) };
      }
      default:
        throw notFound();
    }
  }

  private ruleOf(body: IScheduleBody) {
    return {
      frequency: body.frequency,
      ...(body.frequency === ScheduleFrequency.Monthly && { monthDay: body.monthDay }),
      end: this.endOf(body.frequency, body.end),
    };
  }

  // A one-time schedule has one date.
  private endOf(frequency: ScheduleFrequency, end: IScheduleBody["end"]) {
    if (frequency === ScheduleFrequency.Once) return { type: ScheduleEndType.Count, count: 1 };
    if (end.type === ScheduleEndType.Count) return { type: end.type, count: end.count };
    if (end.type === ScheduleEndType.Date) return { type: end.type, date: end.date };
    return { type: ScheduleEndType.Never };
  }

  private checkDate(rule: Pick<ISchedule, "frequency" | "monthDay">, date: string, today: string, field: string) {
    const problem = scheduleDates.problemWith(rule, date, today);
    if (problem) throw new ScheduleRefused(ScheduleRefusal.InvalidDate, 422, `${problem}.`, { field });
  }

  // The next date must still be one of the schedule's.
  private checkEnd(rule: Pick<ISchedule, "end">, nextDate: string, datesRun: number) {
    if (scheduleDates.isWithinEnd(rule, nextDate, datesRun)) return;
    const message =
      rule.end.type === ScheduleEndType.Count
        ? `This schedule has had ${datesRun} ${datesRun === 1 ? "date" : "dates"} already: choose more than that.`
        : "Choose an end date on or after the next date.";
    throw new ScheduleRefused(ScheduleRefusal.InvalidDate, 422, message, { field: "end" });
  }

  private checkAmount(kind: TransferKind, amountCents: number) {
    const limitCents = PER_TRANSFER[kind]();
    if (amountCents <= limitCents) return;
    throw new TransferRefused(TransferRefusal.OverTransferLimit, 422, "That amount is too large.", { field: "amountCents", limitCents });
  }

  // The stored answer for this key, or the one built from what it made.
  private async earlierAnswer(
    context: ITransferContext,
    requestHash: string,
    session: ClientSession,
    fromRecord: () => Promise<{ requestHash: string; answer: () => Promise<IStoredAnswer> } | null>,
  ): Promise<IStoredAnswer | null> {
    const stored = await idempotencyService.find(`member:${context.memberId}`, context.key, session);
    const record = stored ? null : await fromRecord();
    const usedFor = stored?.requestHash ?? record?.requestHash;
    // A key a transfer used is taken too.
    const transfer = usedFor ? null : await Transfer.exists({ memberId: context.memberId, idempotencyKey: context.key }).session(session);
    if (!usedFor && !transfer) return null;
    if (usedFor !== requestHash) {
      throw new TransferRefused(TransferRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
    }
    return stored ? { status: stored.responseStatus, body: stored.responseBody } : record!.answer();
  }

  private async answer(status: number, description: string, schedule: StoredSchedule, session: ClientSession): Promise<IStoredAnswer> {
    const own = await accountService.listForMember(String(schedule.memberId), session);
    return { status, body: { message: MessageResponse.Success, description, data: { schedule: this.toDto(schedule, own) } } };
  }

  private by(memberId: string) {
    return { type: AuditActorType.Member, id: memberId };
  }

  private initiator(memberId: string): IInitiator {
    return { type: AuditActorType.Member, id: memberId };
  }
}

export const scheduleService = new ScheduleService();
