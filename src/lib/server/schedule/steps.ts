import mongoose from "mongoose";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType } from "../audit/enum";
import { billPaymentService } from "../bill-payment/service";
import { clock } from "../clock/service";
import { externalTransferService } from "../external-transfer/service";
import { IStoredAnswer } from "../idempotency/interface";
import { JobName } from "../job/enum";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import LinkedAccount from "../linked-account/entity";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import Payee from "../payee/entity";
import { TransferKind, TransferRefusal } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransferContext } from "../transfer/interface";
import { transferService } from "../transfer/service";
import { calendarDate } from "../utils/calendar-date";
import { Schedule } from "./entity";
import { ScheduleAction, ScheduleDateResult, ScheduleSkipReason, ScheduleStatus } from "./enum";
import { StoredSchedule } from "./interface";
import { scheduleRules } from "./rules";
import { scheduleService } from "./service";

const BY: IInitiator = { type: AuditActorType.Job, id: JobName.Schedules };
// The job keeps no answer: the transfer and the date's record are it.
const NO_ANSWER = (): IStoredAnswer => ({ status: 201, body: {} });

// The `schedules` job (D54): from 00:00 New York time on a date, each due
// date of each active schedule, oldest first, made through the same
// service and rules as the member's own submit with the key
// `schedule:<id>:<date>`. A refusal is a skip with its reason, an alert and
// an email, never tried again that day. Any other error keeps nothing, and
// the next run tries the date again.
class ScheduleSteps {
  public async due(now: Date): Promise<string[]> {
    const found = await Schedule.find({ status: ScheduleStatus.Active, nextDate: mongoose.trusted({ $lte: calendarDate.of(now) }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    return found.map(({ _id }) => String(_id));
  }

  // Every date of the schedule that is due, in date order: after days
  // without a run, each missed date once, dated the day it really runs.
  public async run(id: string): Promise<boolean> {
    let didSomething = false;
    while (await this.runDate(id)) didSomething = true;
    return didSomething;
  }

  // One date: false when none is due any more.
  private async runDate(id: string): Promise<boolean> {
    let tried: { schedule: StoredSchedule; date: string } | null = null;
    try {
      return await ledgerService.transaction(async (session) => {
        tried = null;
        const schedule = await Schedule.findOne({ _id: id, status: ScheduleStatus.Active }, null, { session }).lean();
        // After the first read, so no later date can be in this snapshot.
        const now = clock.now();
        if (!schedule?.nextDate || schedule.nextDate > calendarDate.of(now)) return false;
        const date = schedule.nextDate;
        tried = { schedule, date };
        const context: ITransferContext = {
          memberId: String(schedule.memberId),
          key: scheduleService.keyOf(schedule, date),
          schedule: {
            scheduleId: schedule._id,
            date,
            recipientMemberId: schedule.recipientMemberId ? String(schedule.recipientMemberId) : undefined,
            record: async (transfer, inner) => {
              await scheduleService.recordDate(schedule, date, now, ScheduleDateResult.Made, inner, { transferId: transfer._id });
              const moved = await scheduleService.move(schedule, { ...scheduleService.afterDate(schedule, date), action: ScheduleAction.Made, date }, BY, now, inner);
              await scheduleService.audit(AuditAction.ScheduleDateMade, moved, BY, inner, undefined, { details: { date, reference: transfer.reference } });
            },
          },
        };
        await this.make(schedule, context, session);
        return true;
      });
    } catch (error) {
      const attempt = tried as { schedule: StoredSchedule; date: string } | null;
      const reason = attempt && scheduleRules.skipReasonOf(error, attempt.schedule.kind);
      if (!attempt || !reason) throw error;
      return this.skip(attempt.schedule, attempt.date, reason);
    }
  }

  // The kind's own submit, with what the schedule was set up with. The
  // body has the public ids the member's request would have.
  private async make(schedule: StoredSchedule, context: ITransferContext, session: mongoose.ClientSession) {
    const own = await accountService.listForMember(String(schedule.memberId), session);
    const publicId = (id?: mongoose.Types.ObjectId) => own.find((account) => account.id === String(id))?.publicId ?? undefined;
    const gone = () => new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
    const { amountCents } = schedule;
    switch (schedule.kind) {
      case TransferKind.Internal: {
        const body = { fromAccountId: (publicId(schedule.fromAccountId))!, toAccountId: (publicId(schedule.toAccountId))!, amountCents };
        return transferService.sendInternalIn(body, context, NO_ANSWER, session);
      }
      case TransferKind.P2p: {
        // The recipient comes from the schedule, not a confirmation.
        const body = { fromAccountId: (publicId(schedule.fromAccountId))!, confirmation: "", amountCents, ...(schedule.note && { note: schedule.note }) };
        return transferService.sendToMemberIn(body, context, NO_ANSWER, session);
      }
      case TransferKind.ExternalOut:
      case TransferKind.ExternalIn: {
        const linked = await LinkedAccount.findById(schedule.linkedAccountId, { publicId: 1 }, { session }).lean();
        if (!linked) throw gone();
        const accountId = (publicId(schedule.fromAccountId ?? schedule.toAccountId))!;
        return externalTransferService.submitIn({ kind: schedule.kind, accountId, linkedAccountId: linked.publicId, amountCents }, context, NO_ANSWER, session);
      }
      case TransferKind.BillPay: {
        const payee = await Payee.findById(schedule.payeeId, { publicId: 1 }, { session }).lean();
        if (!payee) throw gone();
        return billPaymentService.submitIn({ accountId: (publicId(schedule.fromAccountId))!, payeeId: payee.publicId, amountCents }, context, NO_ANSWER, session);
      }
    }
  }

  // Only if the schedule is still at that date and revision: a change, skip
  // or cancel that came first wins.
  private async skip(schedule: StoredSchedule, date: string, reason: ScheduleSkipReason): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const now = clock.now();
      const current = await Schedule.findOne({ _id: schedule._id, revision: schedule.revision, status: ScheduleStatus.Active, nextDate: date }, null, { session }).lean();
      if (!current) return true;
      await scheduleService.recordDate(current, date, now, ScheduleDateResult.Skipped, session, { reason });
      const after = scheduleService.afterDate(current, date);
      const moved = await scheduleService.move(current, { ...after, action: ScheduleAction.Missed, date }, BY, now, session);
      await scheduleService.audit(AuditAction.ScheduleDateSkipped, moved, BY, session, undefined, { reason, details: { date } });
      await notificationService.alertAboutTransfer(String(current.memberId), NotificationKind.ScheduleSkipped, scheduleRules.skipped(current, date, reason, moved.nextDate), { type: NotificationLinkType.Schedule, id: current.publicId }, session);
      return true;
    });
  }
}

export const scheduleSteps = new ScheduleSteps();
