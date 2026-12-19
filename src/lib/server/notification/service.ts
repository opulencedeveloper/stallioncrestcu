import mongoose, { ClientSession, Types } from "mongoose";
import config from "../config";
import { emailService } from "../email/service";
import { memberService } from "../member/service";
import { logger } from "../utils/logger";
import { SessionSubjectType } from "../session/enum";
import { utils } from "../utils";
import { ALERT_TEXT, SECURITY_KINDS } from "./constant";
import Notification from "./entity";
import { AlertEmailState, NotificationLinkType, NotificationScope } from "./enum";
import { AlertDetails, INotification, INotificationDto, INotificationLink, INotificationPageDto, INotifyInput, SecurityAlertKind, TransferAlertKind } from "./interface";

const MEMBER = SessionSubjectType.Member;
const ID = /^[0-9a-f]{24}$/;

// Everything the app tells a member (D55). One record per event, written
// with what caused it: the center lists all of a member's, the Security
// page only its security events.
class NotificationService {
  // One alert on the Security page, and the same by email once the answer
  // is on its way: a slow or failing email never holds up what was done.
  async alertMember(member: { id: string; email: string }, kind: SecurityAlertKind, details: AlertDetails) {
    const { title, body } = ALERT_TEXT[kind](details);
    await Notification.create({
      subjectType: MEMBER,
      subjectId: member.id,
      kind,
      title,
      body,
      link: { type: NotificationLinkType.Security, id: null },
      createdAt: new Date(),
    });
    await utils.afterResponse(async () => void (await emailService.sendSecurityAlert(member.email, title, body)));
  }

  // In the money transaction that caused it. Its email is due from then on,
  // and the job runs send it (sendDueEmails).
  async alertAboutTransfer(memberId: string, kind: TransferAlertKind, text: { title: string; body: string }, link: INotificationLink, session: ClientSession, journalId?: string | null) {
    await this.notify({ memberId, kind, ...text, link, journalId, withEmail: true }, session);
  }

  // Any notification, in the transaction of what it is about (D55). A
  // notification about money carries its journal. Returns its id, so an
  // email can be tried as soon as the transaction has committed.
  async notify({ memberId, kind, title, body, link, journalId, withEmail }: INotifyInput, session: ClientSession): Promise<string> {
    const email = withEmail ? { state: AlertEmailState.Due, tries: 0, claimedUntil: null } : undefined;
    const [created] = await Notification.create(
      [{ subjectType: MEMBER, subjectId: memberId, kind, title, body, link: { type: link.type, id: link.id ?? null }, journalId: journalId ?? null, createdAt: new Date(), ...(email && { email }) }],
      { session },
    );
    return String(created._id);
  }

  // After the commit, once, through the same claim as the job runs: a run
  // at the same moment never tries it too, and a failure leaves it due for
  // the next run (up to 3 tries in all).
  async sendEmailSoon(id: string) {
    await utils.afterResponse(async () => {
      await this.sendOne(new Types.ObjectId(id)).catch((error) => logger.error("An alert's email could not be sent", error, { notificationId: id }));
    });
  }

  // Every due email once per run, oldest first (task 1b). A run takes one
  // before it tries, so two runs at once never try the same one, and counts
  // the try then. One that wasn't sent waits for the next run, up to 3
  // tries. Every try carries the alert's own key: if a run stopped after
  // Resend took the email, the next try gets Resend's first answer and no
  // second email.
  async sendDueEmails(): Promise<{ sent: number; failed: number }> {
    const { perRun } = config.notifications.alertEmails;
    const due = await Notification.find({ "email.state": AlertEmailState.Due }, { _id: 1 }).sort({ _id: 1 }).limit(perRun).lean();
    const counts = { sent: 0, failed: 0 };
    for (const { _id } of due) {
      const sent = await this.sendOne(_id);
      if (sent === null) continue;
      if (sent) counts.sent += 1;
      else counts.failed += 1;
    }
    return counts;
  }

  // Null: someone else holds it, or it isn't due any more.
  private async sendOne(_id: Types.ObjectId): Promise<boolean | null> {
    const { maxTries, claimMs } = config.notifications.alertEmails;
    const now = new Date();
    const free = [{ "email.claimedUntil": null }, { "email.claimedUntil": mongoose.trusted({ $lte: now }) }];
    const taken = await Notification.findOneAndUpdate(
      { _id, "email.state": AlertEmailState.Due, "email.tries": mongoose.trusted({ $lt: maxTries }), $or: free },
      { $inc: { "email.tries": 1 }, $set: { "email.claimedUntil": new Date(now.getTime() + claimMs) } },
      { returnDocument: "after" },
    ).lean();
    if (!taken) return null;
    const member = await memberService.findById(String(taken.subjectId));
    const sent = member ? await emailService.sendSecurityAlert(member.email, taken.title, taken.body, `alert:${String(_id)}`) : false;
    const state = sent ? AlertEmailState.Sent : !member || taken.email!.tries >= maxTries ? AlertEmailState.GivenUp : AlertEmailState.Due;
    await Notification.updateOne({ _id, "email.tries": taken.email!.tries }, { $set: { "email.state": state, "email.claimedUntil": null } });
    if (state === AlertEmailState.GivenUp) logger.warn("An alert's email was given up", { notificationId: String(_id), tries: taken.email!.tries });
    return sent;
  }

  // Staff have no alerts page yet: the email only.
  async alertStaff(staff: { email: string }, kind: SecurityAlertKind, details: AlertDetails) {
    const { title, body } = ALERT_TEXT[kind](details);
    await emailService.sendSecurityAlert(staff.email, title, body);
  }

  // Newest first, a page at a time. `before` is the last id of the page
  // before; an id that isn't the member's simply starts nowhere.
  async list(memberId: string, { before, scope = NotificationScope.All, limit = config.notifications.pageSize }: { before?: string; scope?: NotificationScope; limit?: number }): Promise<INotificationPageDto> {
    const filter = {
      subjectType: MEMBER,
      subjectId: memberId,
      ...(scope === NotificationScope.Security && { kind: mongoose.trusted({ $in: SECURITY_KINDS }) }),
      ...(before && { _id: mongoose.trusted({ $lt: new Types.ObjectId(before) }) }),
    };
    const docs = await Notification.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
    const page = docs.slice(0, limit);
    return {
      notifications: page.map((doc) => this.toDto(doc)),
      nextCursor: docs.length > limit ? String(page[page.length - 1]._id) : null,
      unreadCount: await this.unreadCount(memberId),
    };
  }

  async unreadCount(memberId: string): Promise<number> {
    return Notification.countDocuments({ subjectType: MEMBER, subjectId: memberId, readAt: null });
  }

  // Null for another member's and for none at all: the same 404.
  async get(memberId: string, id: string): Promise<INotificationDto | null> {
    if (!ID.test(id)) return null;
    const doc = await Notification.findOne({ _id: id, subjectType: MEMBER, subjectId: memberId }).lean();
    return doc ? this.toDto(doc) : null;
  }

  // Only what the member has seen: alerts that arrive later stay unread.
  // Safe twice and at once: only unread ones change, each once.
  async markRead(memberId: string, ids: string[]) {
    const result = await Notification.updateMany(
      { subjectType: MEMBER, subjectId: memberId, _id: mongoose.trusted({ $in: ids }), readAt: null },
      { $set: { readAt: new Date() } },
    );
    return result.modifiedCount;
  }

  // "Mark all as read": everything up to the newest one shown.
  async markAllRead(memberId: string, through: string) {
    const result = await Notification.updateMany(
      { subjectType: MEMBER, subjectId: memberId, _id: mongoose.trusted({ $lte: new Types.ObjectId(through) }), readAt: null },
      { $set: { readAt: new Date() } },
    );
    return result.modifiedCount;
  }

  private toDto(doc: INotification & { _id: Types.ObjectId }): INotificationDto {
    return {
      id: String(doc._id),
      kind: doc.kind,
      title: doc.title,
      body: doc.body,
      isRead: doc.readAt !== null,
      createdAt: doc.createdAt.toISOString(),
      link: doc.link ? { type: doc.link.type, id: doc.link.id ?? null } : SECURITY_KINDS.includes(doc.kind) ? { type: NotificationLinkType.Security, id: null } : null,
    };
  }
}

export const notificationService = new NotificationService();
