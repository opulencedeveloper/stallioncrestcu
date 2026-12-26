import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as signOutMember } from "@/app/api/v1/auth/sign-out/route";
import { GET as memberMe } from "@/app/api/v1/members/me/route";
import { POST as confirm } from "@/app/api/v1/staff/auth/mfa-setup/confirm/route";
import { POST as setup } from "@/app/api/v1/staff/auth/mfa-setup/route";
import { POST as refresh } from "@/app/api/v1/staff/auth/refresh/route";
import { POST as signOut } from "@/app/api/v1/staff/auth/sign-out/route";
import { GET as me } from "@/app/api/v1/staff/me/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/email/entity";
import Notification from "@/lib/server/notification/entity";
import { EmailTemplate } from "@/lib/server/email/enum";
import Session from "@/lib/server/session/entity";
import Staff from "@/lib/server/staff/entity";
import { Permission, StaffRole, StaffStatus } from "@/lib/server/staff/enum";
import { password } from "@/lib/server/utils/password";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createSignedInStaff, createStaff, forgetLastCode, post, STAFF_PASSWORD, staffEnterCode, staffSignInWith, totpCode, WRONG_PASSWORD, wrongCode } from "../../support/security";

const ME = "/api/v1/staff/me";
const meWith = (jar: CookieJar) => call(me, ME, { jar });
const startSetup = (jar: CookieJar) => call(setup, "/api/v1/staff/auth/mfa-setup", { method: "POST", jar });
const confirmWith = (jar: CookieJar, code: string) => call(confirm, "/api/v1/staff/auth/mfa-setup/confirm", post({ code }, jar));
const refreshWith = (jar: CookieJar) => call(refresh, "/api/v1/staff/auth/refresh", { method: "POST", jar });

describe("first staff sign-in (STAFF-001, SEC-008)", () => {
  afterEach(() => void vi.useRealTimers());

  it("forces two-factor setup: no session, only a setup token, until a code is confirmed", async () => {
    const { email } = await createStaff(StaffRole.Support);
    const jar = new CookieJar();
    const first = await staffSignInWith(email, STAFF_PASSWORD, jar);
    expect([first.status, first.body.message]).toEqual([200, "mfa_setup_required"]);
    expect(jar.get("sc_staff_setup")).toBeTruthy();
    expect([jar.get("sc_staff_at"), jar.get("sc_staff_rt"), jar.get("sc_staff_mfa")]).toEqual([undefined, undefined, undefined]);
    expect((await meWith(jar)).status).toBe(401);
    expect(await Session.countDocuments()).toBe(0);

    const { key, qrCodeDataUrl } = (await startSetup(jar)).body.data as { key: string; qrCodeDataUrl: string };
    expect(qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect((await confirmWith(jar, wrongCode(key))).status).toBe(400);
    expect(await Session.countDocuments()).toBe(0);
    const done = await confirmWith(jar, totpCode(key));
    expect((done.body.data as { recoveryCodes: string[] }).recoveryCodes).toHaveLength(10);
    expect(jar.get("sc_staff_setup")).toBeUndefined();
    const { status, body } = await meWith(jar);
    // Phase 6A: the tools the role holds (design.md §7); 7C: cash and approveCash.
    expect([status, body.data]).toEqual([
      200,
      { name: "Casey Placeholder", role: "support", reviewsCheckDeposits: false, tools: { members: true, checkDeposits: false, holds: false, lock: true, revokeSessions: true, reversals: false, approveReversals: false, cash: false, approveCash: false, pastActivity: false, deleteMember: false, disputes: false, audit: true } },
    ]);
    const raw = await Staff.collection.findOne({ email });
    expect(JSON.stringify(raw)).not.toContain(key);
    expect((await Session.findOne().lean())!.mfaVerifiedAt).not.toBeNull();
    // Made with the staff record (D78): nothing to issue at sign-in.
    expect(raw!.publicId).toMatch(/^[a-z2-9]{16}$/);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPublicIdIssued })).toBe(0);
  });

  it("staff from before Phase 6B get a public id at their next sign-in, once, audited (D78)", async () => {
    const staff = await createSignedInStaff(StaffRole.Teller);
    await Staff.collection.updateOne({ email: staff.email }, { $unset: { publicId: 1 } });
    for (let i = 0; i < 2; i++) {
      const jar = new CookieJar();
      await staffSignInWith(staff.email, STAFF_PASSWORD, jar);
      await forgetLastCode();
      expect((await staffEnterCode(totpCode(staff.key), jar)).status).toBe(200);
    }
    expect((await Staff.collection.findOne({ email: staff.email }))!.publicId).toMatch(/^[a-z2-9]{16}$/);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPublicIdIssued, "target.id": staff.id })).toBe(1);
  });

  it("the setup token runs out, and can't be used again after the setup", async () => {
    const { email } = await createStaff();
    const jar = new CookieJar();
    await staffSignInWith(email, STAFF_PASSWORD, jar);
    const copy = new CookieJar();
    copy.set("sc_staff_setup", jar.get("sc_staff_setup")!);
    const { key } = (await startSetup(jar)).body.data as { key: string };
    expect((await confirmWith(jar, totpCode(key))).status).toBe(200);
    expect((await startSetup(copy)).status).toBe(401);
    expect((await confirmWith(copy, totpCode(key))).status).toBe(401);

    const late = new CookieJar();
    await staffSignInWith((await createStaff()).email, STAFF_PASSWORD, late);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.mfa.staffSetupSeconds * 1000 + 1000 });
    expect((await startSetup(late)).status).toBe(401);
  });

  it("all three roles get in and see their own role", async () => {
    for (const role of Object.values(StaffRole)) {
      const { jar } = await createSignedInStaff(role);
      expect((await meWith(jar)).body.data).toMatchObject({ role });
    }
  });

  // The top bar asks for the check deposit count only when the role reviews
  // them: a support user's pages made a 403 each (5B walkthrough).
  it("says whether the role reviews check deposits", async () => {
    for (const role of Object.values(StaffRole)) {
      const { jar } = await createSignedInStaff(role);
      const reviews = config.staff.rolePermissions[role].includes(Permission.CheckDepositsReview);
      expect((await meWith(jar)).body.data).toMatchObject({ role, reviewsCheckDeposits: reviews });
    }
    expect(config.staff.rolePermissions[StaffRole.Support].includes(Permission.CheckDepositsReview)).toBe(false);
    expect(config.staff.rolePermissions[StaffRole.Teller].includes(Permission.CheckDepositsReview)).toBe(true);
  });
});

describe("later staff sign-ins", () => {
  afterEach(() => void vi.useRealTimers());

  it("password, then a code, then a session", async () => {
    const { email, key } = await createSignedInStaff();
    const jar = new CookieJar();
    expect((await staffSignInWith(email, STAFF_PASSWORD, jar)).body.message).toBe("mfa_required");
    expect((await meWith(jar)).status).toBe(401);
    expect((await staffEnterCode(wrongCode(key), jar)).status).toBe(400);
    const code = totpCode(key);
    expect((await staffEnterCode(code, jar)).status).toBe(200);
    expect((await meWith(jar)).status).toBe(200);
    // Not twice.
    const again = new CookieJar();
    await staffSignInWith(email, STAFF_PASSWORD, again);
    expect((await staffEnterCode(code, again)).status).toBe(400);
  });

  it("a recovery code works once", async () => {
    const { email, recoveryCodes } = await createSignedInStaff();
    for (const expected of [200, 400]) {
      const jar = new CookieJar();
      await staffSignInWith(email, STAFF_PASSWORD, jar);
      expect((await staffEnterCode(recoveryCodes[0], jar)).status).toBe(expected);
    }
  });

  it("wrong password, unknown email, disabled account and locked get identical answers, argon2 every time", async () => {
    const { email } = await createStaff();
    const disabled = await createStaff();
    const locked = await createStaff();
    await Staff.updateOne({ email: disabled.email }, { $set: { status: StaffStatus.Disabled } });
    for (let i = 0; i < config.lockout.maxFailures; i++) await staffSignInWith(locked.email, WRONG_PASSWORD);
    const spy = vi.spyOn(password, "verify");
    const answers = [
      await staffSignInWith(email, WRONG_PASSWORD),
      await staffSignInWith("nobody@example.com"),
      await staffSignInWith(disabled.email),
      await staffSignInWith(locked.email),
    ];
    for (const { status, body } of answers) expect([status, body]).toEqual([401, { message: "error", description: "Email or password is incorrect.", data: null }]);
    expect(spy).toHaveBeenCalledTimes(answers.length);
    spy.mockRestore();
    expect(await EmailOutbox.countDocuments({ recipient: locked.email })).toBe(1);
  });

  it("wrong codes lock staff too, whatever the password", async () => {
    const { email, key } = await createSignedInStaff();
    const jar = new CookieJar();
    for (let i = 0; i < config.lockout.maxFailures; i++) {
      await staffSignInWith(email, STAFF_PASSWORD, jar);
      expect((await staffEnterCode(wrongCode(key), jar)).status).toBe(400);
    }
    expect((await staffEnterCode(totpCode(key), jar)).status).toBe(400);
    expect((await staffSignInWith(email)).status).toBe(401);
  });

  it("a member and a staff account with one email are counted apart", async () => {
    const { input } = await createVerifiedMember();
    for (let i = 0; i < config.lockout.maxFailures; i++) await staffSignInWith(input.email, WRONG_PASSWORD);
    const { signInWith } = await import("../../support/security");
    expect((await signInWith(input.email, input.password)).status).toBe(200);
    expect((await staffSignInWith(input.email, input.password)).status).toBe(401); // a member password is nothing here
  });

  it("staff security emails go to the staff address, and no member sees the alert", async () => {
    await createVerifiedMember();
    const { email } = await createStaff();
    for (let i = 0; i < config.lockout.maxFailures; i++) await staffSignInWith(email, WRONG_PASSWORD);
    expect((await EmailOutbox.findOne({ template: EmailTemplate.SecurityAlert }).lean())!.recipient).toBe(email);
    expect(await Notification.countDocuments()).toBe(0);
  });
});

describe("staff sessions", () => {
  afterEach(() => void vi.useRealTimers());

  it("end after 15 idle minutes", async () => {
    const { jar } = await createSignedInStaff();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start + 14 * 60_000 });
    expect((await refreshWith(jar)).status).toBe(200);
    vi.setSystemTime(start + 14 * 60_000 + 16 * 60_000);
    expect((await refreshWith(jar)).status).toBe(401);
    expect(jar.get("sc_staff_signed_in")).toBeUndefined();
  });

  it("end 8 hours after sign-in, however busy", async () => {
    const { jar } = await createSignedInStaff();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    for (let minutes = 10; minutes < 8 * 60; minutes += 10) {
      vi.setSystemTime(start + minutes * 60_000);
      expect((await refreshWith(jar)).status, `${minutes} min`).toBe(200);
    }
    vi.setSystemTime(start + 8 * 60 * 60_000 + 1000);
    expect((await refreshWith(jar)).status).toBe(401);
  });

  it("reuse of an old refresh token ends the session", async () => {
    const { jar } = await createSignedInStaff();
    const stolen = new CookieJar();
    stolen.set("sc_staff_rt", jar.get("sc_staff_rt")!);
    await refreshWith(jar);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.session.refreshReuseGraceMs + 1000 });
    expect((await refreshWith(stolen)).status).toBe(401);
    expect((await meWith(jar)).status).toBe(401);
  });

  it("a disabled account is out on its next request", async () => {
    const { jar, email } = await createSignedInStaff();
    await Staff.updateOne({ email }, { $set: { status: StaffStatus.Disabled } });
    expect((await meWith(jar)).status).toBe(401);
    expect((await refreshWith(jar)).status).toBe(401);
  });

  it("the role comes from the database, not the token", async () => {
    const { jar, email } = await createSignedInStaff(StaffRole.ComplianceAdmin);
    await Staff.updateOne({ email }, { $set: { role: StaffRole.Teller } });
    expect((await meWith(jar)).body.data).toMatchObject({ role: "teller" });
  });

  it("a role without the permission gets 403, audited", async () => {
    const { jar } = await createSignedInStaff(StaffRole.Teller);
    const roles = vi.spyOn(config.staff.rolePermissions, StaffRole.Teller, "get" as never).mockReturnValue([] as never);
    const answer = await meWith(jar).finally(() => roles.mockRestore());
    expect([answer.status, answer.body.data]).toEqual([403, null]);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPermissionDenied })).toBe(1);
  });

  it("one browser holds a member and a staff session; ending one leaves the other", async () => {
    const { jar } = await createVerifiedMember();
    await createSignedInStaff(StaffRole.Teller, jar);
    const both = async () => [(await call(memberMe, "/api/v1/members/me", { jar })).status, (await meWith(jar)).status];
    expect(await both()).toEqual([200, 200]);
    await call(signOut, "/api/v1/staff/auth/sign-out", { method: "POST", jar });
    expect(await both()).toEqual([200, 401]);
    await createSignedInStaff(StaffRole.Teller, jar);
    await call(signOutMember, "/api/v1/auth/sign-out", { method: "POST", jar });
    expect(await both()).toEqual([401, 200]);
    await forgetLastCode();
  });
});
