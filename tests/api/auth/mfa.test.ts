import mongoose from "mongoose";
import { NotificationKind } from "@/lib/server/notification/enum";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as me } from "@/app/api/v1/members/me/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import Notification from "@/lib/server/notification/entity";
import PendingSignIn from "@/lib/server/pending-sign-in/entity";
import Session from "@/lib/server/session/entity";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createMfaMember, enterCode, forgetLastCode, signInWith, totpCode, wrongCode } from "../../support/security";

const ME = "/api/v1/members/me";

async function pendingSignIn() {
  const member = await createMfaMember();
  const jar = new CookieJar();
  const { status, body } = await signInWith(member.input.email, member.input.password, jar);
  expect([status, body.message]).toEqual([200, "mfa_required"]);
  return { ...member, jar };
}

describe("sign-in with two-factor (MEM-004)", () => {
  afterEach(() => void vi.useRealTimers());

  it("the right password gives a 5-minute pending cookie and no session", async () => {
    const { jar } = await pendingSignIn();
    const { res } = await signInWith((await createMfaMember()).input.email, "correct horse battery staple");
    const cookie = res.headers.getSetCookie().find((line) => line.startsWith("sc_mfa="))!;
    expect(cookie).toMatch(/Max-Age=300/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=strict/i);
    expect(jar.get("sc_at")).toBeUndefined();
    expect(jar.get("sc_rt")).toBeUndefined();
    expect((await call(me, ME, { jar })).status).toBe(401);
    expect(await Session.countDocuments({ mfaVerifiedAt: mongoose.trusted({ $ne: null }) })).toBe(0);
  });

  it("the code completes it: session marked two-factor, pending cookie gone, audited", async () => {
    const { jar, key } = await pendingSignIn();
    const { status, body } = await enterCode(totpCode(key), jar);
    expect([status, body.data]).toEqual([200, { redirectTo: "/dashboard" }]);
    expect(jar.get("sc_mfa")).toBeUndefined();
    expect((await call(me, ME, { jar })).status).toBe(200);
    expect(await Session.countDocuments({ mfaVerifiedAt: mongoose.trusted({ $ne: null }) })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignInMfaRequired })).toBe(1);
  });

  it("accepts one step early or late, and nothing further away", async () => {
    for (const [steps, expected] of [[-1, 200], [1, 200], [-3, 400], [3, 400]] as const) {
      const { jar, key } = await pendingSignIn();
      const code = totpCode(key, steps);
      expect((await enterCode(code, jar)).status, `${steps} steps`).toBe(expected);
    }
  });

  it("accepts a code typed with a space", async () => {
    const { jar, key } = await pendingSignIn();
    const code = totpCode(key);
    expect((await enterCode(`${code.slice(0, 3)} ${code.slice(3)}`, jar)).status).toBe(200);
  });

  it("refuses a code that was already used, and any older one", async () => {
    const { jar, key, input } = await pendingSignIn();
    const [used, older] = [totpCode(key), totpCode(key, -1)];
    expect((await enterCode(used, jar)).status).toBe(200);
    for (const code of [used, older]) {
      const again = new CookieJar();
      await signInWith(input.email, input.password, again);
      expect((await enterCode(code, again)).status).toBe(400);
    }
  });

  it("one TOTP code sent twice at once works once", async () => {
    const { input, key } = await createMfaMember();
    // Two browsers, each past the password.
    const jars = [new CookieJar(), new CookieJar()];
    for (const jar of jars) await signInWith(input.email, input.password, jar);
    const code = totpCode(key);
    const answers = await Promise.all(jars.map((jar) => enterCode(code, jar)));
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
    expect(await Session.countDocuments({ mfaVerifiedAt: mongoose.trusted({ $ne: null }) })).toBe(1);
  });

  it("one recovery code sent twice at once works once", async () => {
    const { input, recoveryCodes } = await createMfaMember();
    const jars = [new CookieJar(), new CookieJar()];
    for (const jar of jars) await signInWith(input.email, input.password, jar);
    const answers = await Promise.all(jars.map((jar) => enterCode(recoveryCodes[0], jar)));
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
    expect(await Session.countDocuments({ mfaVerifiedAt: mongoose.trusted({ $ne: null }) })).toBe(1);
  });

  it("a recovery code works once, however it is typed, and is audited and reported", async () => {
    const { jar, input, recoveryCodes } = await pendingSignIn();
    expect((await enterCode(recoveryCodes[3].toLowerCase().replace("-", " "), jar)).status).toBe(200);
    const again = new CookieJar();
    await signInWith(input.email, input.password, again);
    expect((await enterCode(recoveryCodes[3], again)).status).toBe(400);
    expect((await enterCode(recoveryCodes[4], again)).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: AuditAction.RecoveryCodeUsed })).toBe(2);
    const alert = await Notification.findOne({ kind: NotificationKind.RecoveryCodeUsed }).sort({ createdAt: -1 }).lean();
    expect(alert!.body).toContain("You have 8 left");
  });

  it("the pending token is single use: the same one can't start a second session", async () => {
    const { jar, key } = await pendingSignIn();
    const copy = new CookieJar();
    copy.set("sc_mfa", jar.get("sc_mfa")!);
    expect((await enterCode(totpCode(key), jar)).status).toBe(200);
    await forgetLastCode();
    const again = await enterCode(totpCode(key), copy);
    expect([again.status, again.body.description]).toEqual([401, "Your sign-in timed out. Please sign in again."]);
    expect(copy.get("sc_at")).toBeUndefined();
  });

  it("the pending token runs out after 5 minutes", async () => {
    const { jar, key } = await pendingSignIn();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.mfa.pendingSeconds * 1000 + 1000 });
    expect((await enterCode(totpCode(key), jar)).status).toBe(401);
    expect(jar.get("sc_mfa")).toBeUndefined();
  });

  it("is refused without a pending cookie, or once its record is gone", async () => {
    expect((await enterCode("123456", new CookieJar())).status).toBe(401);
    const { jar, key } = await pendingSignIn();
    await PendingSignIn.deleteMany({});
    expect((await enterCode(totpCode(key), jar)).status).toBe(401);
  });

  it("redirectTo survives the code step with the same open-redirect checks", async () => {
    const { key, input } = await createMfaMember();
    for (const [asked, expected] of [["/security?from=x", "/security?from=x"], ["//evil.example", "/dashboard"], ["https://evil.example", "/dashboard"], ["/\\evil.example", "/dashboard"]]) {
      const jar = new CookieJar();
      await signInWith(input.email, input.password, jar);
      await forgetLastCode();
      const { body } = await enterCode(totpCode(key), jar, asked);
      expect(body.data, asked).toEqual({ redirectTo: expected });
    }
  });

  it("a wrong code gives one generic message, is audited, and keeps the step open", async () => {
    const { jar, key } = await pendingSignIn();
    const { status, body } = await enterCode(wrongCode(key), jar);
    expect(status).toBe(400);
    expect(body.description).toMatch(/^That code didn't work\./);
    expect(await AuditLog.countDocuments({ action: AuditAction.MfaFailure, reason: "wrong_code" })).toBe(1);
    expect((await enterCode(totpCode(key), jar)).status).toBe(200);
  });

  it("another member's code doesn't work", async () => {
    const other = await createMfaMember();
    const { jar, key } = await pendingSignIn();
    expect(other.key).not.toBe(key);
    expect((await enterCode(totpCode(other.key), jar)).status).toBe(400);
    expect((await enterCode(other.recoveryCodes[0], jar)).status).toBe(400);
  });

  it("a member without two-factor is signed in by the password alone", async () => {
    const { input } = await createVerifiedMember();
    const jar = new CookieJar();
    expect((await signInWith(input.email, input.password, jar)).body.message).toBe("success");
    expect(jar.get("sc_at")).toBeTruthy();
    expect(jar.get("sc_mfa")).toBeUndefined();
  });
});
