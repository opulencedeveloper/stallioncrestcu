import mongoose, { ClientSession } from "mongoose";
import config from "../config";
import { emailService } from "../email/service";
import { memberService } from "../member/service";
import { logger } from "../utils/logger";
import { SessionSubjectType } from "../session/enum";
import { utils } from "../utils";
import { ALERT_TEXT } from "./constant";
import Notification from "./entity";
import { AlertEmailState } from "./enum";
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

  // In the money transaction that caused it. Its email is due from then on,
  // and the job runs send it (sendDueEmails).
  async alertAboutTransfer(memberId: string, kind: TransferAlertKind, { title, body }: { title: string; body: string }, session: ClientSession) {
    const email = { state: AlertEmailState.Due, tries: 0, claimedUntil: null };
    await Notification.create([{ subjectType: SessionSubjectType.Member, subjectId: memberId, kind, title, body, createdAt: new Date(), email }], { session });
  }

  // Every due email once per run, oldest first (task 1b). A run takes one
  // before it tries, so two runs at once never try the same one, and counts
  // the try then. One that wasn't sent waits for the next run, up to 3
  // tries. Every try carries the alert's own key: if a run stopped after
  // Resend took the email, the next try gets Resend's first answer and no
  // second email.
  async sendDueEmails(): Promise<{ sent: number; failed: number }> {
    const { maxTries, claimMs, perRun } = config.notifications.alertEmails;
    const due = await Notification.find({ "email.state": AlertEmailState.Due }, { _id: 1 }).sort({ _id: 1 }).limit(perRun).lean();
    const counts = { sent: 0, failed: 0 };
    for (const { _id } of due) {
      const now = new Date();
      const free = [{ "email.claimedUntil": null }, { "email.claimedUntil": mongoose.trusted({ $lte: now }) }];
      const taken = await Notification.findOneAndUpdate(
        { _id, "email.state": AlertEmailState.Due, "email.tries": mongoose.trusted({ $lt: maxTries }), $or: free },
        { $inc: { "email.tries": 1 }, $set: { "email.claimedUntil": new Date(now.getTime() + claimMs) } },
        { returnDocument: "after" },
      ).lean();
      if (!taken) continue;
      const member = await memberService.findById(String(taken.subjectId));
      const sent = member ? await emailService.sendSecurityAlert(member.email, taken.title, taken.body, `alert:${String(_id)}`) : false;
      const state = sent ? AlertEmailState.Sent : !member || taken.email!.tries >= maxTries ? AlertEmailState.GivenUp : AlertEmailState.Due;
      await Notification.updateOne({ _id, "email.tries": taken.email!.tries }, { $set: { "email.state": state, "email.claimedUntil": null } });
      if (sent) counts.sent += 1;
      else counts.failed += 1;
      if (state === AlertEmailState.GivenUp) logger.warn("An alert's email was given up", { notificationId: String(_id), tries: taken.email!.tries });
    }
    return counts;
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
