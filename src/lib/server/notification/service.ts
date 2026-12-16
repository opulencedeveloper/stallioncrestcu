import mongoose, { ClientSession } from "mongoose";
import config from "../config";
import { emailService } from "../email/service";
import { SessionSubjectType } from "../session/enum";
import { utils } from "../utils";
import { ALERT_TEXT } from "./constant";
import Notification from "./entity";
import { AlertDetails, INotificationDto, SecurityAlertKind, TransferAlertKind } from "./interface";

class NotificationService {
  // One alert on the Security page, and the same by email once the answer
  // is on its way: a slow or failing email never holds up what was done.
  async alertMember(member: { id: string; email: string }, kind: SecurityAlertKind, details: AlertDetails) {
    const { title, body } = ALERT_TEXT[kind](details);
    await Notification.create({
      subjectType: SessionSubjectType.Member,
      subjectId: member.id,
      kind,
      title,
      body,
      createdAt: new Date(),
    });
    await utils.afterResponse(async () => void (await emailService.sendSecurityAlert(member.email, title, body)));
  }

  // In the money transaction that caused it. Its email goes out after that
  // (external-transfer/service.ts).
  async alertAboutTransfer(memberId: string, kind: TransferAlertKind, { title, body }: { title: string; body: string }, session: ClientSession) {
    await Notification.create([{ subjectType: SessionSubjectType.Member, subjectId: memberId, kind, title, body, createdAt: new Date() }], { session });
  }

  // Staff have no alerts page yet: the email only.
  async alertStaff(staff: { email: string }, kind: SecurityAlertKind, details: AlertDetails) {
    const { title, body } = ALERT_TEXT[kind](details);
    await emailService.sendSecurityAlert(staff.email, title, body);
  }

  async listForMember(memberId: string): Promise<INotificationDto[]> {
    const docs = await Notification.find({ subjectType: SessionSubjectType.Member, subjectId: memberId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(config.notifications.maxListed)
      .lean();
    return docs.map((doc) => ({
      id: String(doc._id),
      title: doc.title,
      body: doc.body,
      isRead: doc.readAt !== null,
      createdAt: doc.createdAt.toISOString(),
    }));
  }

  // Only what the member has seen: alerts that arrive later stay unread.
  async markRead(memberId: string, ids: string[]) {
    const result = await Notification.updateMany(
      {
        subjectType: SessionSubjectType.Member,
        subjectId: memberId,
        _id: mongoose.trusted({ $in: ids }),
        readAt: null,
      },
      { $set: { readAt: new Date() } },
    );
    return result.modifiedCount;
  }
}

export const notificationService = new NotificationService();
