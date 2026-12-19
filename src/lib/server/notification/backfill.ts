import mongoose from "mongoose";
import { formatDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { Schedule, ScheduleDate } from "../schedule/entity";
import { ScheduleDateResult } from "../schedule/enum";
import { Transfer } from "../transfer/entity";
import { AuditChainConflict } from "../audit/error";
import config from "../config";
import { withTransaction } from "../utils/db";
import { SECURITY_KINDS } from "./constant";
import Notification from "./entity";
import { NotificationKind, NotificationLinkType } from "./enum";
import { INotificationLink } from "./interface";

const TRANSFER_KINDS = [NotificationKind.TransferReturned, NotificationKind.TransferFailed, NotificationKind.BillPaymentReturned, NotificationKind.BillPaymentFailed];
const REFERENCE = /Reference ([A-Z0-9]+)\.\s*$/;

export interface BackfillResult {
  linked: number;
  // Left without a link: what it was about can't be told for sure. It stays
  // in the list, with no link.
  unmatched: number;
}

// Alerts from before Phase 5A have no link (D55). They are already in the
// one notifications collection, so nothing moves: each gets the link to
// what it is about, once, audited, keeping its time. Never touches money.
// Run by `npm run seed`; running it again changes nothing.
class NotificationBackfill {
  // Only the members named: the seed names its own (owner, 2026-12-19:
  // a member made by hand is left alone).
  public async run(memberIds: string[]): Promise<BackfillResult> {
    const result: BackfillResult = { linked: 0, unmatched: 0 };
    const kinds = [...SECURITY_KINDS, ...TRANSFER_KINDS, NotificationKind.ScheduleSkipped];
    const subjectId = mongoose.trusted({ $in: memberIds.map((id) => new mongoose.Types.ObjectId(id)) });
    const waiting = await Notification.find({ subjectId, link: null, kind: mongoose.trusted({ $in: kinds }) }, { subjectId: 1, kind: 1, body: 1 }).sort({ _id: 1 }).lean();
    for (const notification of waiting) {
      const link = await this.linkOf(String(notification.subjectId), notification.kind, notification.body);
      if (!link) {
        result.unmatched += 1;
        continue;
      }
      if (await this.save(String(notification._id), link)) result.linked += 1;
    }
    return result;
  }

  private async linkOf(memberId: string, kind: NotificationKind, body: string): Promise<INotificationLink | null> {
    if (SECURITY_KINDS.includes(kind)) return { type: NotificationLinkType.Security, id: null };
    if (TRANSFER_KINDS.includes(kind)) {
      const reference = REFERENCE.exec(body)?.[1];
      const transfer = reference ? await Transfer.exists({ reference, memberId }) : null;
      return transfer ? { type: NotificationLinkType.Transfer, id: reference! } : null;
    }
    // A skipped date: the member's schedule with that amount that skipped
    // the date the text names, when exactly one does.
    const skipped = await ScheduleDate.find({ memberId, result: ScheduleDateResult.Skipped }, { scheduleId: 1, date: 1 }).lean();
    const matches = new Set<string>();
    for (const { scheduleId, date } of skipped) {
      if (!body.includes(` on ${formatDate(date)}:`)) continue;
      const schedule = await Schedule.findById(scheduleId, { publicId: 1, amountCents: 1 }).lean();
      if (schedule && body.includes(` of ${formatCents(schedule.amountCents)} `)) matches.add(schedule.publicId);
    }
    return matches.size === 1 ? { type: NotificationLinkType.Schedule, id: [...matches][0] } : null;
  }

  // Only while it still has no link, with its audit record.
  private async save(id: string, link: INotificationLink): Promise<boolean> {
    const retry = { isRetryable: (error: unknown) => error instanceof AuditChainConflict, retries: config.ledger.transactionRetries };
    return withTransaction(async (session) => {
      const { modifiedCount } = await Notification.updateOne({ _id: id, link: null }, { $set: { link } }, { session });
      if (modifiedCount !== 1) return false;
      await auditService.record(
        {
          actor: { type: AuditActorType.System },
          action: AuditAction.NotificationLinked,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Notification, id },
          details: { link: link.type },
        },
        session,
      );
      return true;
    }, retry);
  }
}

export const notificationBackfill = new NotificationBackfill();
