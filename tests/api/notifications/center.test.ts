import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { GET as list } from "@/app/api/v1/notifications/route";
import { GET as getOne } from "@/app/api/v1/notifications/[id]/route";
import { POST as readAll } from "@/app/api/v1/notifications/read-all/route";
import { POST as markRead } from "@/app/api/v1/notifications/read/route";
import { GET as unreadCount } from "@/app/api/v1/notifications/unread-count/route";
import config from "@/lib/server/config";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind, NotificationLinkType } from "@/lib/server/notification/enum";
import { notificationService } from "@/lib/server/notification/service";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { call, CookieJar, type CallOptions } from "../../support/http";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer, payMember, type Payer } from "../../support/transfers";

interface Dto { id: string; kind: string; title: string; isRead: boolean; link: { type: string; id: string | null } | null }
interface Page { notifications: Dto[]; nextCursor: string | null; unreadCount: number }
const as = (who: { jar: CookieJar; ip?: string }, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const pageOf = async (who: Payer, query = "") => (await call(list, `/api/v1/notifications${query}`, as(who))).body.data as Page;
const countOf = async (who: Payer) => ((await call(unreadCount, "/api/v1/notifications/unread-count", as(who))).body.data as { unreadCount: number }).unreadCount;

// Notifications made straight through the service, as the app does.
async function many(who: Payer, count: number, kind = NotificationKind.CardFrozen) {
  for (let n = 0; n < count; n++) {
    await notificationService.notify({ memberId: who.id, kind, title: `Number ${n}`, body: "Your card is frozen.", link: { type: NotificationLinkType.Card, id: "card-1" } }, undefined as never);
  }
}

describe("the notification center (D55, NOTIF-001)", () => {
  it("lists newest first, 20 a page, with the unread count, and pages by cursor", async () => {
    const who = await createPayer("Jordan", "Sample");
    await many(who, 25);
    const first = await pageOf(who);
    expect(first.notifications).toHaveLength(config.notifications.pageSize);
    expect(first.notifications[0].title).toBe("Number 24");
    expect(first.unreadCount).toBe(25);
    const second = await pageOf(who, `?before=${first.nextCursor}`);
    expect(second.notifications.map(({ title }) => title)).toEqual(["Number 4", "Number 3", "Number 2", "Number 1", "Number 0"]);
    expect(second.nextCursor).toBeNull();
    expect(await countOf(who)).toBe(25);
  });

  it("the Security page asks for its own events only", async () => {
    const who = await createPayer("Jordan", "Sample");
    await many(who, 2);
    await many(who, 1, NotificationKind.PasswordChanged);
    expect((await pageOf(who, "?scope=security")).notifications.map(({ kind }) => kind)).toEqual([NotificationKind.PasswordChanged]);
    expect((await pageOf(who)).notifications).toHaveLength(3);
  });

  it("one notification by id; another member's or an unknown one is not found; reading it changes nothing", async () => {
    const who = await createPayer("Jordan", "Sample");
    const other = await createPayer("Riley", "Example");
    await many(other, 1);
    const [foreign] = (await pageOf(other)).notifications;
    await many(who, 1);
    const [own] = (await pageOf(who)).notifications;
    const get = (id: string) => call(getOne, `/api/v1/notifications/${id}`, as(who, { params: { id } }));
    expect((await get(own.id)).body.data).toMatchObject({ notification: { id: own.id, isRead: false, link: { type: "card", id: "card-1" } } });
    expect(await countOf(who)).toBe(1);
    for (const id of [foreign.id, "0123456789abcdef01234567", "nope"]) expect((await get(id)).status, id).toBe(404);
  });

  it("mark all as read: only up to the newest one shown, safe twice and at once", async () => {
    const who = await createPayer("Jordan", "Sample");
    await many(who, 3);
    const shown = (await pageOf(who)).notifications;
    await many(who, 1);
    const send = () => call(readAll, "/api/v1/notifications/read-all", as(who, { method: "POST", body: { through: shown[0].id } }));
    const answers = await Promise.all([send(), send(), send()]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(answers.reduce((sum, { body }) => sum + (body.data as { marked: number }).marked, 0)).toBe(3);
    expect((answers[0].body.data as { unreadCount: number }).unreadCount).toBe(1);
    expect(await countOf(who)).toBe(1);
    expect((await send()).body.data).toEqual({ marked: 0, unreadCount: 1 });
  });

  it("marking the same ones read at once marks each once", async () => {
    const who = await createPayer("Jordan", "Sample");
    await many(who, 4);
    const ids = (await pageOf(who)).notifications.map(({ id }) => id);
    const answers = await Promise.all(Array.from({ length: 5 }, () => call(markRead, "/api/v1/notifications/read", as(who, { method: "POST", body: { ids } }))));
    expect(answers.reduce((sum, { body }) => sum + (body.data as { marked: number }).marked, 0)).toBe(4);
    expect(await countOf(who)).toBe(0);
  });

  it("money received from another member is told in the same transaction, linked to the account, with its journal", async () => {
    const who = await createPayer("Jordan", "Sample");
    const to = await createPayer("Riley", "Example");
    await payMember(who, to, 12_34);
    const [told] = (await pageOf(to)).notifications;
    expect(told).toMatchObject({ kind: NotificationKind.MoneyReceived, link: { type: "account", id: to.checking.publicId } });
    const stored = (await Notification.findById(told.id).lean())!;
    expect(stored.journalId).not.toBeNull();
    expect(stored.email).toBeUndefined();
    expect((await pageOf(who)).notifications.filter(({ kind }) => kind === NotificationKind.MoneyReceived)).toEqual([]);
  });

  it("nothing is deleted: every notification stays", async () => {
    const who = await createPayer("Jordan", "Sample");
    await many(who, 2);
    await call(readAll, "/api/v1/notifications/read-all", as(who, { method: "POST", body: { through: (await pageOf(who)).notifications[0].id } }));
    expect(await Notification.countDocuments({ subjectId: new mongoose.Types.ObjectId(who.id) })).toBe(2);
  });
});

describe.each([
  ["GET notifications", (who: Payer, extra: Partial<CallOptions>) => call(list, "/api/v1/notifications", as(who, extra)), false],
  ["GET notifications/unread-count", (who: Payer, extra: Partial<CallOptions>) => call(unreadCount, "/api/v1/notifications/unread-count", as(who, extra)), false],
  ["POST notifications/read-all", (who: Payer, extra: Partial<CallOptions>) => call(readAll, "/api/v1/notifications/read-all", as(who, { method: "POST", body: { through: "0123456789abcdef01234567" }, ...extra })), true],
] as const)("%s has every check", (name, send, isWrite) => {
  it("401 signed out and with a staff token", async () => {
    const who = await createPayer("Jordan", "Sample");
    expect((await send({ ...who, jar: new CookieJar() }, {})).status).toBe(401);
    const staff = await createSignedInStaff();
    expect((await send({ ...who, jar: staff.jar }, {})).status).toBe(401);
  });

  it("400 for an unknown field", async () => {
    const who = await createPayer("Jordan", "Sample");
    const answer = isWrite
      ? await send(who, { body: { through: "0123456789abcdef01234567", extra: 1 } })
      : await call(name.includes("unread") ? unreadCount : list, `/api/v1/${name.slice(4)}?extra=1`, as(who));
    expect([answer.status, answer.body.description]).toEqual([400, '"extra" is not allowed']);
  });

  it("403 without CSRF on a write", async () => {
    const who = await createPayer("Jordan", "Sample");
    if (isWrite) for (const csrf of ["missing", "wrong"] as const) expect((await send(who, { csrf })).status).toBe(403);
  });

  it("429 per address", async () => {
    const who = await createPayer("Jordan", "Sample");
    await exhaust(RateLimitBucket.Notifications, "192.0.2.60");
    expect((await send(who, { ip: "192.0.2.60" })).status).toBe(429);
    expect((await send(who, { ip: "192.0.2.61" })).status).toBe(200);
  });
});
