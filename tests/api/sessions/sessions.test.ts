import { describe, expect, it } from "vitest";
import { POST as refresh } from "@/app/api/v1/auth/refresh/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import { DELETE as revoke } from "@/app/api/v1/sessions/[id]/route";
import { POST as revokeOthers } from "@/app/api/v1/sessions/revoke-others/route";
import { GET as list } from "@/app/api/v1/sessions/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import Session from "@/lib/server/session/entity";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createSignedInStaff, signInWith } from "../../support/security";

interface Dto { id: string; label: string; ipPrefix: string; lastUsedAt: string; isCurrent: boolean }
const sessionsOf = async (jar: CookieJar) => ((await call(list, "/api/v1/sessions", { jar })).body.data as { sessions: Dto[] }).sessions;
const end = (jar: CookieJar, id: string) => call(revoke, `/api/v1/sessions/${id}`, { method: "DELETE", jar, params: { id } });
const meStatus = async (jar: CookieJar) => (await call(me, "/api/v1/members/me", { jar })).status;

async function twoBrowsers() {
  const { jar: first, input } = await createVerifiedMember();
  const second = new CookieJar();
  await signInWith(input.email, input.password, second, "203.0.113.50");
  return { first, second, input };
}

describe("session list (MEM-006)", () => {
  it("shows label, network prefix, last used and this device, and nothing secret", async () => {
    const { first } = await twoBrowsers();
    const sessions = await sessionsOf(first);
    expect(sessions).toHaveLength(2);
    for (const session of sessions) {
      expect(Object.keys(session).sort()).toEqual(["id", "ipPrefix", "isCurrent", "label", "lastUsedAt"]);
      expect(session.label).toBe("Chrome on macOS");
      expect(Number.isNaN(Date.parse(session.lastUsedAt))).toBe(false);
    }
    expect(sessions.map((s) => s.ipPrefix).sort()).toEqual(["198.51.100.0/24", "203.0.113.0/24"]);
    expect(sessions.filter((s) => s.isCurrent)).toHaveLength(1);
    const text = JSON.stringify(sessions);
    for (const doc of await Session.find().lean()) {
      expect(text).not.toContain(doc.familyId);
      expect(text).not.toContain(doc.refreshTokenHash);
    }
  });

  it("a revoked session stops working on its next request, refresh included", async () => {
    const { first, second } = await twoBrowsers();
    const other = (await sessionsOf(first)).find((s) => !s.isCurrent)!;
    expect(await meStatus(second)).toBe(200);
    const { status, body } = await end(first, other.id);
    expect([status, body.data]).toEqual([200, { isCurrent: false }]);
    expect(await meStatus(second)).toBe(401);
    expect((await call(refresh, "/api/v1/auth/refresh", { method: "POST", jar: second })).status).toBe(401);
    expect(await meStatus(first)).toBe(200);
    expect(await sessionsOf(first)).toHaveLength(1);
    expect((await end(first, other.id)).status).toBe(404); // already ended
    expect(await AuditLog.countDocuments({ action: AuditAction.SessionRevoked })).toBe(1);
  });

  it("another member's session id answers 404 and stays alive; so does a staff one", async () => {
    const a = await createVerifiedMember();
    const b = await createVerifiedMember();
    const staff = await createSignedInStaff();
    const foreign = (await sessionsOf(b.jar))[0];
    const staffSession = await Session.findOne({ subjectId: staff.id }).lean();
    const unknown = await end(a.jar, "0123456789abcdef01234567");
    for (const id of [foreign.id, String(staffSession!._id)]) {
      const answer = await end(a.jar, id);
      expect([answer.status, answer.body]).toEqual([404, unknown.body]);
    }
    expect(await meStatus(b.jar)).toBe(200);
    expect(await sessionsOf(a.jar)).toHaveLength(1);
  });

  it("a malformed id is refused by validation", async () => {
    const { jar } = await createVerifiedMember();
    for (const id of ["abc", "0123456789abcdef0123456z", "x".repeat(200)]) expect((await end(jar, id)).status).toBe(400);
  });

  it("ending the current session is the same as signing out", async () => {
    const { first, second } = await twoBrowsers();
    const current = (await sessionsOf(first)).find((s) => s.isCurrent)!;
    const { status, body } = await end(first, current.id);
    expect([status, body.data, body.description]).toEqual([200, { isCurrent: true }, "Signed out."]);
    for (const name of ["sc_at", "sc_rt", "sc_signed_in"]) expect(first.get(name)).toBeUndefined();
    expect(await meStatus(second)).toBe(200);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignOut })).toBe(1);
  });

  it("signing out other devices ends all but this one, for this member only", async () => {
    const { first, second, input } = await twoBrowsers();
    const third = new CookieJar();
    await signInWith(input.email, input.password, third);
    const stranger = await createVerifiedMember();
    const { body } = await call(revokeOthers, "/api/v1/sessions/revoke-others", { method: "POST", jar: first });
    expect(body.data).toEqual({ sessionsEnded: 2 });
    expect([await meStatus(first), await meStatus(second), await meStatus(third), await meStatus(stranger.jar)]).toEqual([200, 401, 401, 200]);
    const again = await call(revokeOthers, "/api/v1/sessions/revoke-others", { method: "POST", jar: first });
    expect(again.body.data).toEqual({ sessionsEnded: 0 });
    expect(await AuditLog.countDocuments({ action: AuditAction.OtherSessionsRevoked })).toBe(2);
  });
});
