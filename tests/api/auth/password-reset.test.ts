import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailTemplate } from "@/lib/server/demo-inbox/enum";
import { NotificationKind } from "@/lib/server/notification/enum";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { GET as demoInbox } from "@/app/api/v1/demo-inbox/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import { POST as confirmSetup } from "@/app/api/v1/mfa/confirm/route";
import { POST as startSetup } from "@/app/api/v1/mfa/setup/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/demo-inbox/entity";
import SignInLock from "@/lib/server/lockout/entity";
import Member from "@/lib/server/member/entity";
import Notification from "@/lib/server/notification/entity";
import { password } from "@/lib/server/utils/password";
import { call, CookieJar } from "../../support/http";
import { application, createVerifiedMember } from "../../support/members";
import { createMfaMember, enterCode, NEW_PASSWORD, post, requestReset, resetCodeFromLog, resetWith, signInWith, totpCode, WRONG_PASSWORD } from "../../support/security";

const inboxText = async (jar: CookieJar) => JSON.stringify((await call(demoInbox, "/api/v1/demo-inbox", { jar })).body.data);
const resetEmails = () => EmailOutbox.countDocuments({ template: EmailTemplate.PasswordResetCode });
const otherCode = (code: string) => (code === "000000" ? "111111" : "000000");
const PAGE_SENTENCE =
  "If this email belongs to a member, we sent a code. No real email is sent: the code appears in the Inbox only in a browser that has signed in to that account before.";

describe("asking for a reset code (MEM-005, SEC-012)", () => {
  afterEach(() => void vi.useRealTimers());

  it("a reset requested from an unknown browser puts nothing in that browser's demo inbox, and from a known one it does", async () => {
    const { jar: known, input } = await createVerifiedMember();
    const unknown = new CookieJar();
    const answer = await requestReset(input.email, unknown);
    expect(answer.body.description).toBe(PAGE_SENTENCE);
    expect(await resetEmails()).toBe(1); // in the email log …
    expect((await EmailOutbox.findOne({ template: EmailTemplate.PasswordResetCode }).lean())!.inboxTokenHash).toBeNull(); // … with no inbox
    expect(await inboxText(unknown)).toBe('{"messages":[]}');
    expect(await inboxText(known)).not.toContain(await resetCodeFromLog(input.email));

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.passwordReset.resendCooldownSeconds * 1000 + 1000 });
    await requestReset(input.email, known);
    expect(await inboxText(known)).toContain(await resetCodeFromLog(input.email));
    expect(await inboxText(unknown)).toBe('{"messages":[]}');
  });

  it("a browser known to one member is still unknown for another member's reset", async () => {
    const { jar } = await createVerifiedMember();
    const victim = await createVerifiedMember();
    await requestReset(victim.input.email, jar);
    expect(await inboxText(jar)).not.toContain((await resetCodeFromLog(victim.input.email))!);
  });

  it("a wrong password or an unfinished code step doesn't make a browser known", async () => {
    const { input } = await createMfaMember();
    const attacker = new CookieJar();
    await signInWith(input.email, WRONG_PASSWORD, attacker);
    expect((await signInWith(input.email, input.password, attacker)).body.message).toBe("mfa_required");
    await requestReset(input.email, attacker);
    expect(await inboxText(attacker)).toBe('{"messages":[]}');
  });

  it("the reset answer is identical for a known and an unknown email", async () => {
    const { input } = await createVerifiedMember();
    const shape = async (email: string) => {
      const { res, status, body } = await requestReset(email);
      return {
        status,
        body,
        cookies: res.headers.getSetCookie().map((line) => line.replace(/=[^;]+/, "=…")),
        headers: [...res.headers.keys()].sort(),
      };
    };
    const known = await shape(input.email);
    expect(known).toMatchObject({ status: 200, body: { message: "success", description: PAGE_SENTENCE, data: { resendAvailableInSeconds: 60 } } });
    expect(await shape("nobody@example.com")).toEqual(known);
    expect(await shape(input.email)).toEqual(known); // inside the cooldown too
  });

  it("one code a minute, with nothing said about it", async () => {
    const { input, jar } = await createVerifiedMember();
    await requestReset(input.email, jar);
    const first = await resetCodeFromLog(input.email);
    await requestReset(input.email, jar);
    expect(await resetEmails()).toBe(1);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    await requestReset(input.email, jar);
    expect(await resetEmails()).toBe(2);
    const second = await resetCodeFromLog(input.email);
    if (first !== second) expect((await resetWith(input.email, first!)).status).toBe(400);
    expect((await resetWith(input.email, second!)).status).toBe(200);
  });

  it("stores the code hashed and never audits it or the email", async () => {
    const { input } = await createVerifiedMember();
    await requestReset(input.email);
    const code = (await resetCodeFromLog(input.email))!;
    const raw = await Member.collection.findOne({ email: input.email });
    expect(raw!.passwordReset.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(raw!.passwordReset.expiresAt.getTime() - raw!.passwordReset.sentAt.getTime()).toBe(15 * 60_000);
    await resetWith(input.email, code);
    const audit = JSON.stringify(await AuditLog.find().lean());
    expect(audit).not.toContain(`"${code}"`);
    expect(audit).not.toContain(input.email);
  });

  it("an unverified member can't use reset to skip email verification", async () => {
    const input = application();
    await call(signUp, "/api/v1/auth/sign-up", post(input, new CookieJar()));
    expect((await requestReset(input.email)).body.description).toBe(PAGE_SENTENCE);
    expect(await resetEmails()).toBe(0);
    // Not with their email verification code either.
    const signUpCode = /code is (\d{6})/.exec((await EmailOutbox.findOne({ to: input.email }).lean())!.text)![1];
    expect((await resetWith(input.email, signUpCode)).status).toBe(400);
    expect((await Member.findOne({ email: input.email }))!.status).toBe("pending_verification");
    expect((await signInWith(input.email, input.password)).body.message).toBe("verify_email");
  });
});

describe("resetting the password", () => {
  afterEach(() => void vi.useRealTimers());

  it("wrong, expired, used-up code and unknown email give one generic message, with one hash each", async () => {
    const answers = [];
    const spy = vi.spyOn(password, "hash");
    const start = async () => {
      const { input } = await createVerifiedMember();
      await requestReset(input.email);
      return { email: input.email, code: (await resetCodeFromLog(input.email))! };
    };
    const wrong = await start();
    const used = await start();
    const worn = await start();
    const none = await createVerifiedMember();
    const expired = await start();
    expect((await resetWith(used.email, used.code)).status).toBe(200);
    for (let i = 0; i < config.passwordReset.maxAttempts; i++) await resetWith(worn.email, otherCode(worn.code));

    spy.mockClear();
    answers.push(await resetWith(wrong.email, otherCode(wrong.code)));
    answers.push(await resetWith(used.email, used.code));
    answers.push(await resetWith(worn.email, worn.code)); // the right code, after 5 wrong ones
    answers.push(await resetWith(none.input.email, "123456"));
    answers.push(await resetWith("nobody@example.com", "123456"));
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.passwordReset.expiresInSeconds * 1000 + 1000 });
    answers.push(await resetWith(expired.email, expired.code));

    for (const { status, body } of answers) expect([status, body]).toEqual([400, answers[0].body]);
    expect(answers[0].body).toMatchObject({ message: "error", data: null });
    expect(spy).toHaveBeenCalledTimes(answers.length);
    spy.mockRestore();
  });

  it("changes the password once, without signing in, and says so in an alert and the audit log", async () => {
    const { input } = await createVerifiedMember();
    await requestReset(input.email);
    const code = (await resetCodeFromLog(input.email))!;
    const jar = new CookieJar();
    const done = await resetWith(input.email, code, jar);
    expect([done.status, done.body.data]).toEqual([200, null]);
    expect(jar.get("sc_at")).toBeUndefined();
    expect((await signInWith(input.email, input.password)).status).toBe(401);
    expect((await signInWith(input.email, NEW_PASSWORD)).status).toBe(200);
    expect((await resetWith(input.email, code)).status).toBe(400);
    expect(await Notification.countDocuments({ kind: NotificationKind.PasswordChanged })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.PasswordResetDone })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.PasswordResetRequested })).toBe(1);
  });

  it("one code sent twice at once changes the password once", async () => {
    const { input } = await createVerifiedMember();
    await requestReset(input.email);
    const code = (await resetCodeFromLog(input.email))!;
    const answers = await Promise.all([resetWith(input.email, code, undefined, "first new password 1"), resetWith(input.email, code, undefined, "second new password 2")]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
  });

  it("the same password rules as sign-up", async () => {
    const { input } = await createVerifiedMember();
    await requestReset(input.email);
    const code = (await resetCodeFromLog(input.email))!;
    for (const bad of ["short", "password1234", "x".repeat(129)]) {
      expect((await resetWith(input.email, code, undefined, bad)).status, bad).toBe(400);
    }
    expect((await resetWith(input.email, code)).status).toBe(200); // none of them used the code
  });

  it("a reset revokes all sessions and keeps TOTP on", async () => {
    const { jar: first, input, key } = await createMfaMember();
    const second = new CookieJar();
    await signInWith(input.email, input.password, second);
    expect((await enterCode(totpCode(key), second)).status).toBe(200);
    await Member.collection.updateOne({ email: input.email }, { $set: { "mfa.lastUsedStep": 0 } });

    await requestReset(input.email);
    expect((await resetWith(input.email, (await resetCodeFromLog(input.email))!, first)).status).toBe(200);
    expect(first.get("sc_at")).toBeUndefined();
    for (const jar of [first, second]) expect((await call(me, "/api/v1/members/me", { jar })).status).toBe(401);

    const jar = new CookieJar();
    expect((await signInWith(input.email, NEW_PASSWORD, jar)).body.message).toBe("mfa_required");
    expect((await enterCode(totpCode(key), jar)).status).toBe(200);
  });

  it("a pending code step and a two-factor setup from before the reset stop working", async () => {
    const { input, key } = await createMfaMember();
    const pending = new CookieJar();
    await signInWith(input.email, input.password, pending);
    await requestReset(input.email);
    await resetWith(input.email, (await resetCodeFromLog(input.email))!);
    expect((await enterCode(totpCode(key), pending)).status).toBe(401);

    const other = await createVerifiedMember();
    const { key: setupKey } = (await call(startSetup, "/api/v1/mfa/setup", post({ password: other.input.password }, other.jar))).body.data as { key: string };
    await requestReset(other.input.email);
    await resetWith(other.input.email, (await resetCodeFromLog(other.input.email))!);
    const again = new CookieJar();
    expect((await signInWith(other.input.email, NEW_PASSWORD, again)).body.message).toBe("success");
    expect((await call(confirmSetup, "/api/v1/mfa/confirm", post({ code: totpCode(setupKey) }, again))).status).toBe(400);
  });

  it("clears the lock", async () => {
    const { input } = await createVerifiedMember();
    for (let i = 0; i < config.lockout.maxFailures + 4; i++) await signInWith(input.email, WRONG_PASSWORD);
    expect((await signInWith(input.email, input.password)).status).toBe(401);
    await requestReset(input.email);
    await resetWith(input.email, (await resetCodeFromLog(input.email))!);
    expect(await SignInLock.countDocuments()).toBe(0);
    expect((await signInWith(input.email, NEW_PASSWORD)).status).toBe(200);
  });

  it("another member signed in here stays signed in", async () => {
    const a = await createVerifiedMember();
    const b = await createVerifiedMember();
    await requestReset(b.input.email);
    await resetWith(b.input.email, (await resetCodeFromLog(b.input.email))!, a.jar);
    expect((await call(me, "/api/v1/members/me", { jar: a.jar })).status).toBe(200);
  });
});
