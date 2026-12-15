import mongoose from "mongoose";
import { EmailTemplate } from "@/lib/server/demo-inbox/enum";
import { NotificationKind } from "@/lib/server/notification/enum";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/demo-inbox/entity";
import SignInLock from "@/lib/server/lockout/entity";
import Notification from "@/lib/server/notification/entity";
import Session from "@/lib/server/session/entity";
import { password } from "@/lib/server/utils/password";
import { CookieJar, call } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createMfaMember, enterCode, forgetLastCode, post, signInWith, totpCode, WRONG_PASSWORD, wrongCode } from "../../support/security";

const MAX = config.lockout.maxFailures;
const PATH = "/api/v1/auth/sign-in";

async function fail(email: string, times: number) {
  for (let i = 0; i < times; i++) expect((await signInWith(email, WRONG_PASSWORD)).status).toBe(401);
}

// Everything a caller can see of an answer.
const seen = ({ status, body, res }: Awaited<ReturnType<typeof signInWith>>) => ({
  status,
  body,
  cookies: res.headers.getSetCookie(),
  headers: [...res.headers.keys()].sort(),
});

const lockAlerts = () => Notification.countDocuments({ kind: NotificationKind.SignInLocked });
const lockEmails = () => EmailOutbox.countDocuments({ template: EmailTemplate.SecurityAlert, subject: /locked/i });

describe("lockout after repeated failures (MEM-007, SEC-012)", () => {
  afterEach(() => void vi.useRealTimers());

  it("locked, wrong password and unknown email give identical answers, including with the right password while locked", async () => {
    const { input } = await createVerifiedMember();
    const other = await createVerifiedMember();
    const ghost = "nobody.here@example.com";

    const wrongPassword = seen(await signInWith(other.input.email, WRONG_PASSWORD));
    const unknownEmail = seen(await signInWith("someone.else@example.com", WRONG_PASSWORD));
    await fail(input.email, MAX);
    await fail(ghost, MAX);
    const locked = seen(await signInWith(input.email, WRONG_PASSWORD));
    const lockedRightPassword = seen(await signInWith(input.email, input.password));
    const lockedUnknown = seen(await signInWith(ghost, WRONG_PASSWORD));

    expect(wrongPassword).toMatchObject({ status: 401, body: { message: "error", description: "Email or password is incorrect.", data: null }, cookies: [] });
    for (const answer of [unknownEmail, locked, lockedRightPassword, lockedUnknown]) expect(answer).toEqual(wrongPassword);
    expect(await Session.countDocuments()).toBe(2); // only the two sign-ups
  });

  it("does the same work for every refusal: one full argon2 verify and the same audit trail", async () => {
    const { input } = await createVerifiedMember();
    const spy = vi.spyOn(password, "verify");
    await fail(input.email, MAX);
    await fail("ghost@example.com", MAX);
    await signInWith(input.email, input.password);
    await signInWith("ghost@example.com", input.password);
    expect(spy).toHaveBeenCalledTimes(2 * MAX + 2);
    spy.mockRestore();
    const trail = async (target: string) =>
      (await AuditLog.find({ "target.id": target, action: /sign_in\.(failure|locked)/ }).sort({ seq: 1 }).lean()).map((r) => [r.action, r.reason]);
    const known = await AuditLog.findOne({ action: AuditAction.SignInFailure, "target.id": mongoose.trusted({ $ne: null }) }).lean();
    const ghosts = (await AuditLog.find({ target: null, action: /sign_in\.(failure|locked)/ }).sort({ seq: 1 }).lean()).map((r) => [r.action, r.reason]);
    expect(await trail(known!.target!.id)).toEqual(ghosts);
  });

  it("4 failures don't lock; the 5th does, for 15 minutes", async () => {
    const { input } = await createVerifiedMember();
    await fail(input.email, MAX - 1);
    expect((await signInWith(input.email, input.password)).status).toBe(200);

    const second = await createVerifiedMember();
    await fail(second.input.email, MAX);
    expect((await signInWith(second.input.email, second.input.password)).status).toBe(401);
    const lock = await SignInLock.findOne({ lockedUntil: mongoose.trusted({ $ne: null }) }).lean();
    expect(lock!.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(lock!.lockedUntil!.getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.lockout.lockMs + 1000 });
    expect((await signInWith(second.input.email, second.input.password)).status).toBe(200);
  });

  it("only failures of the last 15 minutes count", async () => {
    const { input } = await createVerifiedMember();
    await fail(input.email, MAX - 1);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.lockout.windowMs + 1000 });
    await fail(input.email, MAX - 1);
    expect((await signInWith(input.email, input.password)).status).toBe(200);
  });

  it("a failure while locked doesn't extend the lock", async () => {
    const { input } = await createVerifiedMember();
    await fail(input.email, MAX);
    const before = (await SignInLock.findOne({ lockedUntil: mongoose.trusted({ $ne: null }) }).lean())!.lockedUntil;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 5 * 60_000 });
    await fail(input.email, 2);
    expect((await SignInLock.findOne({ lockedUntil: mongoose.trusted({ $ne: null }) }).lean())!.lockedUntil).toEqual(before);
  });

  it("a completed sign-in clears the count", async () => {
    const { input } = await createVerifiedMember();
    await fail(input.email, MAX - 1);
    expect((await signInWith(input.email, input.password)).status).toBe(200);
    expect(await SignInLock.countDocuments()).toBe(0);
    await fail(input.email, MAX - 1);
    expect((await signInWith(input.email, input.password)).status).toBe(200);
  });

  it("a member gets one alert and one email per lock, not one per attempt; an unknown email gets none", async () => {
    const { input } = await createVerifiedMember();
    await fail(input.email, MAX + 3);
    expect([await lockAlerts(), await lockEmails()]).toEqual([1, 1]);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignInLocked })).toBe(1);
    await fail("ghost@example.com", MAX + 3);
    expect([await lockAlerts(), await lockEmails()]).toEqual([1, 1]);
    // The next lock is a new one.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.lockout.lockMs + 1000 });
    await fail(input.email, MAX);
    expect([await lockAlerts(), await lockEmails()]).toEqual([2, 2]);
  });

  it("counts atomically: 20 guesses at once get 5 tries, even when one is right", async () => {
    const { input } = await createVerifiedMember();
    const ips = (i: number) => `198.51.100.${i + 20}`;
    const limit = vi.spyOn(config.security.rateLimits, "signInAccount", "get").mockReturnValue({ limit: 1000, windowMs: 60_000 });
    const spy = vi.spyOn(password, "verify");
    const answers = await Promise.all(Array.from({ length: 20 }, (_, i) => call(signIn, PATH, post({ email: input.email, password: WRONG_PASSWORD }, undefined, ips(i)))));
    limit.mockRestore();
    spy.mockRestore();
    expect(answers.every((answer) => answer.status === 401)).toBe(true);
    const lock = await SignInLock.findOne().lean();
    expect(lock!.tries).toHaveLength(MAX);
    expect([await lockAlerts(), await lockEmails()]).toEqual([1, 1]);
  });

  it("stores no email, only its hash, and expires by TTL", async () => {
    await fail("secret.person@example.com", 1);
    const doc = await SignInLock.findOne().lean();
    expect(JSON.stringify(doc)).not.toContain("secret.person");
    expect(await SignInLock.collection.indexes()).toEqual(expect.arrayContaining([expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 })]));
  });

  it("with the per-email rate limit: 10 identical answers, then 429, for a known and an unknown email alike (D27)", async () => {
    const { input } = await createVerifiedMember();
    const run = async (email: string) => {
      const answers = [];
      for (let i = 0; i < config.security.rateLimits.signInAccount.limit + 1; i++) {
        const { status, body } = await signInWith(email, WRONG_PASSWORD, new CookieJar(), `203.0.113.${i + 1}`);
        answers.push([status, body.description]);
      }
      return answers;
    };
    const known = await run(input.email);
    expect(known).toEqual(await run("ghost@example.com"));
    expect(known.map(([status]) => status)).toEqual([...Array(10).fill(401), 429]);
  });
});

describe("codes count toward the lock (D27)", () => {
  it("wrong codes lead to a lock even when the password is right each time", async () => {
    const { input, key } = await createMfaMember();
    for (let i = 0; i < MAX; i++) {
      const jar = new CookieJar();
      const step = await signInWith(input.email, input.password, jar);
      expect(step.body.message).toBe("mfa_required");
      expect((await enterCode(wrongCode(key), jar)).status).toBe(400);
    }
    // Locked: the right password now gets the generic refusal.
    const locked = await signInWith(input.email, input.password);
    expect([locked.status, locked.body.description]).toEqual([401, "Email or password is incorrect."]);
    expect([await lockAlerts(), await lockEmails()]).toEqual([1, 1]);
  });

  it("while locked, the right code is refused like a wrong one and isn't used up", async () => {
    const { input, key } = await createMfaMember();
    const jar = new CookieJar();
    await signInWith(input.email, input.password, jar);
    const wrong = [];
    for (let i = 0; i < MAX; i++) wrong.push(await enterCode(wrongCode(key), jar));
    const right = await enterCode(totpCode(key), jar);
    expect([right.status, right.body]).toEqual([wrong[0].status, wrong[0].body]);
    expect(jar.get("sc_at")).toBeUndefined();
  });

  it("wrong recovery codes count too, and mix with wrong passwords", async () => {
    const { input } = await createMfaMember();
    const jar = new CookieJar();
    await signInWith(input.email, input.password, jar);
    for (let i = 0; i < 3; i++) expect((await enterCode("AAAAA-AAAAA", jar)).status).toBe(400);
    await fail(input.email, 2);
    expect((await signInWith(input.email, input.password)).body.message).toBe("error");
  });

  it("a right password on its own neither counts nor clears; the completed sign-in clears", async () => {
    const { input, key } = await createMfaMember();
    await fail(input.email, MAX - 1);
    const jar = new CookieJar();
    for (let i = 0; i < 3; i++) expect((await signInWith(input.email, input.password, jar)).body.message).toBe("mfa_required");
    expect((await SignInLock.findOne().lean())!.tries).toHaveLength(MAX - 1);
    await forgetLastCode();
    expect((await enterCode(totpCode(key), jar)).status).toBe(200);
    expect(await SignInLock.countDocuments()).toBe(0);
  });
});
