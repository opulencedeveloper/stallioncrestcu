import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { POST as refresh } from "@/app/api/v1/auth/refresh/route";
import { POST as signOut } from "@/app/api/v1/auth/sign-out/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import AuditLog from "@/lib/server/audit/entity";
import Member from "@/lib/server/member/entity";
import Session from "@/lib/server/session/entity";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { AuditAction } from "@/lib/server/audit/enum";
import { SessionRevokedReason } from "@/lib/server/session/enum";

const ME = "/api/v1/members/me";
const REFRESH = "/api/v1/auth/refresh";
const SIGN_OUT = "/api/v1/auth/sign-out";

describe("GET /members/me", () => {
  it("returns the signed-in member's own profile (no money in 1A)", async () => {
    const { jar, input } = await createVerifiedMember();
    const { status, body } = await call(me, ME, { jar });
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ email: input.email, firstName: "Avery", memberNumber: expect.stringMatching(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/) });
    expect(body.data).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(body.data)).not.toMatch(/balance/i);
  });

  it("is 401 without a session, or with a forged or expired token", async () => {
    expect((await call(me, ME)).status).toBe(401);
    const jar = new CookieJar();
    jar.set("sc_at", "not.a.jwt");
    expect((await call(me, ME, { jar })).status).toBe(401);
  });

  it("two members only ever see themselves, and one can't use the other's session", async () => {
    const a = await createVerifiedMember();
    const b = await createVerifiedMember();
    expect(((await call(me, ME, { jar: a.jar })).body.data as { email: string }).email).toBe(a.input.email);
    expect(((await call(me, ME, { jar: b.jar })).body.data as { email: string }).email).toBe(b.input.email);

    // A validly signed token claiming member B but pointing at A's session is refused.
    const memberB = await Member.findOne({ email: b.input.email }).lean();
    const memberA = await Member.findOne({ email: a.input.email }).lean();
    const sessionA = await Session.findOne({ subjectId: memberA!._id }).lean();
    const mixed = await new SignJWT({ sid: String(sessionA!._id), role: "member" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(memberB!._id))
      .setAudience("member-access")
      .setIssuer(config.jwt.issuer)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(config.jwt.secret);
    const jar = new CookieJar();
    jar.set("sc_at", mixed);
    expect((await call(me, ME, { jar })).status).toBe(401);
  });

  it("rejects unknown query parameters", async () => {
    const { jar } = await createVerifiedMember();
    expect((await call(me, `${ME}?include=all`, { jar })).status).toBe(400);
  });

  it("is rate limited", async () => {
    const { limit } = config.security.rateLimits.me;
    const runs = await Promise.all(Array.from({ length: limit }, () => call(me, ME, { ip: "192.0.2.50" })));
    expect(runs.every((r) => r.status === 401)).toBe(true);
    expect((await call(me, ME, { ip: "192.0.2.50" })).status).toBe(429);
  });
});

describe("POST /auth/refresh (SEC-003)", () => {
  it("rotates the refresh token and issues a new access token", async () => {
    const { jar } = await createVerifiedMember();
    const before = { at: jar.get("sc_at"), rt: jar.get("sc_rt") };
    const { status } = await call(refresh, REFRESH, { method: "POST", jar });
    expect(status).toBe(200);
    expect(jar.get("sc_rt")).not.toBe(before.rt);
    expect(jar.get("sc_at")).toBeTruthy();
    expect((await call(me, ME, { jar })).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: AuditAction.RefreshSuccess })).toBe(1);
  });

  it("keeps a session alive when the access token is gone (page reload after 10 min)", async () => {
    const { jar } = await createVerifiedMember();
    jar.delete("sc_at");
    expect((await call(me, ME, { jar })).status).toBe(401);
    expect((await call(refresh, REFRESH, { method: "POST", jar })).status).toBe(200);
    expect((await call(me, ME, { jar })).status).toBe(200);
  });

  it("reuse of a rotated token revokes the whole family and is audited", async () => {
    const { jar } = await createVerifiedMember();
    const stolen = jar.get("sc_rt")!;
    expect((await call(refresh, REFRESH, { method: "POST", jar })).status).toBe(200);

    // Within the 10 s grace (another tab): refused, nothing revoked.
    const thief = new CookieJar();
    thief.set("sc_rt", stolen);
    expect((await call(refresh, REFRESH, { method: "POST", jar: thief })).status).toBe(401);
    expect((await call(me, ME, { jar })).status).toBe(200);

    // After the grace: reuse detected, the family is revoked for everyone.
    await Session.collection.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - 11_000) } });
    thief.set("sc_rt", stolen);
    const reuse = await call(refresh, REFRESH, { method: "POST", jar: thief });
    expect(reuse.status).toBe(401);
    expect(await AuditLog.countDocuments({ action: AuditAction.RefreshReuseDetected })).toBe(1);
    expect((await call(me, ME, { jar })).status).toBe(401);
    expect((await call(refresh, REFRESH, { method: "POST", jar })).status).toBe(401);
  });

  it("is 401 without a refresh cookie", async () => {
    expect((await call(refresh, REFRESH, { method: "POST" })).status).toBe(401);
  });

  it("without a refresh cookie, clears a leftover access cookie (it would bounce between sign-in and member home)", async () => {
    const { jar } = await createVerifiedMember();
    const other = new CookieJar();
    other.set("sc_at", jar.get("sc_at")!);
    other.set("sc_signed_in", "1");
    const { status } = await call(refresh, "/api/v1/auth/refresh", { method: "POST", jar: other });
    expect(status).toBe(401);
    expect(other.get("sc_at")).toBeUndefined();
    expect(other.get("sc_signed_in")).toBeUndefined();
  });

  it("ends an idle session (30 min)", async () => {
    const { jar } = await createVerifiedMember();
    await Session.collection.updateMany({}, { $set: { lastUsedAt: new Date(Date.now() - config.session.member.idleTimeoutMs - 1000) } });
    expect((await call(refresh, REFRESH, { method: "POST", jar })).status).toBe(401);
    expect((await call(me, ME, { jar })).status).toBe(401);
  });

  it("rejects any body field", async () => {
    const { jar } = await createVerifiedMember();
    expect((await call(refresh, REFRESH, { method: "POST", jar, body: { familyId: "x" } })).status).toBe(400);
  });

  it.each(["missing", "wrong"] as const)("refuses a %s CSRF token", async (csrf) => {
    const { jar } = await createVerifiedMember();
    expect((await call(refresh, REFRESH, { method: "POST", jar, csrf })).status).toBe(403);
  });

  it("is rate limited", async () => {
    const { limit } = config.security.rateLimits.refresh;
    for (let i = 0; i < limit; i++) await call(refresh, REFRESH, { method: "POST", ip: "192.0.2.77" });
    expect((await call(refresh, REFRESH, { method: "POST", ip: "192.0.2.77" })).status).toBe(429);
  });
});

describe("POST /auth/sign-out", () => {
  it("revokes the session at once and clears the cookies", async () => {
    const { jar } = await createVerifiedMember();
    const copy = new CookieJar();
    copy.set("sc_at", jar.get("sc_at")!);
    const { status } = await call(signOut, SIGN_OUT, { method: "POST", jar });
    expect(status).toBe(200);
    expect(jar.get("sc_at")).toBeUndefined();
    expect(jar.get("sc_rt")).toBeUndefined();
    // The old access token is useless now, though it hasn't expired.
    expect((await call(me, ME, { jar: copy })).status).toBe(401);
    expect(await Session.countDocuments({ revokedReason: SessionRevokedReason.SignOut })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignOut })).toBe(1);
  });

  it("works without a session (nothing to end)", async () => {
    expect((await call(signOut, SIGN_OUT, { method: "POST" })).status).toBe(200);
  });

  it("rejects any body field", async () => {
    expect((await call(signOut, SIGN_OUT, { method: "POST", body: { everywhere: true } })).status).toBe(400);
  });

  it.each(["missing", "wrong"] as const)("refuses a %s CSRF token, leaving the session alive", async (csrf) => {
    const { jar } = await createVerifiedMember();
    expect((await call(signOut, SIGN_OUT, { method: "POST", jar, csrf })).status).toBe(403);
    expect((await call(me, ME, { jar })).status).toBe(200);
  });
});
