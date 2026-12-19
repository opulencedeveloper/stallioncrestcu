import { describe, expect, it } from "vitest";
import { POST as markRead } from "@/app/api/v1/notifications/read/route";
import { GET as list } from "@/app/api/v1/notifications/route";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { post, signInWith } from "../../support/security";

interface Dto { id: string; title: string; body: string; isRead: boolean; createdAt: string }
const alertsOf = async (jar: CookieJar) => ((await call(list, "/api/v1/notifications", { jar })).body.data as { notifications: Dto[] }).notifications;
const read = (jar: CookieJar, ids: unknown) => call(markRead, "/api/v1/notifications/read", post({ ids }, jar));

async function memberWithAlerts(count: number) {
  const member = await createVerifiedMember();
  for (let i = 0; i < count; i++) await signInWith(member.input.email, member.input.password);
  return member;
}

describe("security alerts (MEM-008)", () => {
  it("are empty for a new member", async () => {
    expect(await alertsOf((await createVerifiedMember()).jar)).toEqual([]);
  });

  it("newest first, unread until marked, and only the ones marked", async () => {
    const { jar } = await memberWithAlerts(2);
    const alerts = await alertsOf(jar);
    expect(alerts).toHaveLength(2);
    expect(Object.keys(alerts[0]).sort()).toEqual(["body", "createdAt", "id", "isRead", "kind", "link", "title"]);
    expect(alerts[0].createdAt >= alerts[1].createdAt).toBe(true);
    expect(alerts.map((a) => a.isRead)).toEqual([false, false]);
    expect((await read(jar, [alerts[1].id])).body.data).toMatchObject({ marked: 1 });
    expect((await read(jar, [alerts[1].id])).body.data).toMatchObject({ marked: 0 });
    expect((await alertsOf(jar)).map((a) => a.isRead)).toEqual([false, true]);
  });

  it("another member's alerts are neither listed nor marked", async () => {
    const a = await memberWithAlerts(1);
    const b = await memberWithAlerts(1);
    const [foreign] = await alertsOf(b.jar);
    expect((await alertsOf(a.jar)).map((x) => x.id)).not.toContain(foreign.id);
    expect((await read(a.jar, [foreign.id])).body.data).toMatchObject({ marked: 0 });
    expect((await alertsOf(b.jar))[0].isRead).toBe(false);
  });

  it("refuses bad id lists", async () => {
    const { jar } = await createVerifiedMember();
    for (const ids of [[], ["nope"], "abc", { $ne: null }, Array(51).fill("0123456789abcdef01234567")]) {
      expect((await read(jar, ids)).status, JSON.stringify(ids).slice(0, 40)).toBe(400);
    }
  });
});
