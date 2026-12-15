import mongoose from "mongoose";
import config from "../config";
import { SessionSubjectType } from "../session/enum";
import { email } from "../utils/email";
import { ALERT_TEXT } from "./constant";
import Notification from "./entity";
import { NotificationKind } from "./enum";
import { AlertDetails, INotificationDto } from "./interface";

class NotificationService {
  // One in-app alert and one email log entry. `inboxTokenHash` is null
  // unless the browser asking is a known device of this member (D26).
  async alertMember(
    member: { id: string; email: string },
    kind: NotificationKind,
    details: AlertDetails,
    inboxTokenHash: string | null,
  ) {
    const { title, body } = ALERT_TEXT[kind](details);
    await Notification.create({
      subjectType: SessionSubjectType.Member,
      subjectId: member.id,
      kind,
      title,
      body,
      createdAt: new Date(),
    });
    await email.sendSecurityAlert(member.email, title, body, inboxTokenHash);
  }

  // Staff have no alerts page yet, and their emails never go to a demo
  // inbox: the email log only.
  async alertStaff(staff: { email: string }, kind: NotificationKind, details: AlertDetails) {
    const { title, body } = ALERT_TEXT[kind](details);
    await email.sendSecurityAlert(staff.email, title, body, null);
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
