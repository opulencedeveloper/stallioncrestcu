import { describe, expect, it, vi } from "vitest";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import AuditLog from "@/lib/server/audit/entity";
import EmailOutbox from "@/lib/server/email/entity";
import Member from "@/lib/server/member/entity";
import config from "@/lib/server/config";
import { password } from "@/lib/server/utils/password";
import { call, CookieJar } from "../../support/http";
import { application, createVerifiedMember, latestCode } from "../../support/members";
import { AuditAction } from "@/lib/server/audit/enum";

const PATH = "/api/v1/auth/sign-in";

describe("POST /auth/sign-in (MEM-003, SEC-012)", () => {
  it("signs an active member in: session cookies, lastSignInAt, audit", async () => {
    const { input } = await createVerifiedMember();
    const jar = new CookieJar();
    const { status, body } = await call(signIn, PATH, { method: "POST", body: { email: input.email, password: input.password }, jar });
    expect(status).toBe(200);
    expect(body.data).toEqual({ redirectTo: "/dashboard" });
    expect(jar.get("sc_at")).toBeTruthy();
    expect(jar.get("sc_rt")).toBeTruthy();
    expect(jar.get("sc_dev")).toBeTruthy();
    expect((await Member.findOne({ email: input.email }).lean())!.lastSignInAt).toBeInstanceOf(Date);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignInSuccess })).toBe(2);
  });

  it("gives exactly the same answer for a wrong password and an unknown email", async () => {
    const { input } = await createVerifiedMember();
    const wrongPassword = await call(signIn, PATH, { method: "POST", body: { email: input.email, password: "not the password at all" } });
    const unknownEmail = await call(signIn, PATH, { method: "POST", body: { email: "nobody.here@example.com", password: "not the password at all" } });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body.description).toBe("Email or password is incorrect.");
    expect(wrongPassword.res.headers.getSetCookie()).toEqual(unknownEmail.res.headers.getSetCookie());
    expect(await AuditLog.countDocuments({ action: AuditAction.SignInFailure })).toBe(2);
  });

  it("runs a full argon2 verify for an unknown email too (same timing)", async () => {
    const spy = vi.spyOn(password, "verify");
    await call(signIn, PATH, { method: "POST", body: { email: "nobody.here@example.com", password: "whatever whatever" } });
    expect(spy).toHaveBeenCalledWith("whatever whatever", undefined);
    spy.mockRestore();
  });

  it("gives the same message for a locked account, even with the right password", async () => {
    const { input } = await createVerifiedMember();
    await Member.collection.updateOne({ email: input.email }, { $set: { status: "locked" } });
    const locked = await call(signIn, PATH, { method: "POST", body: { email: input.email, password: input.password } });
    expect(locked.status).toBe(401);
    expect(locked.body.description).toBe("Email or password is incorrect.");
  });

  it("sends an unverified member (right password) to verify, with a new code by email", async () => {
    const input = application();
    await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar: new CookieJar() });
    await Member.collection.updateOne({ email: input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 61_000) } });
    const jar = new CookieJar();
    const { status, body } = await call(signIn, PATH, { method: "POST", body: { email: input.email, password: input.password }, jar });
    expect(status).toBe(200);
    expect(body.message).toBe("verify_email");
    expect(jar.get("sc_at")).toBeUndefined();
    expect(body.data).toEqual({ email: input.email, isEmailSent: true, resendAvailableInSeconds: 60 });
    expect(await EmailOutbox.countDocuments({ recipient: input.email })).toBe(2);
    expect(JSON.stringify(body)).not.toContain(await latestCode(input.email));
  });

  it("an unverified member with a wrong password gets the generic failure", async () => {
    const input = application();
    await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input });
    const { status, body } = await call(signIn, PATH, { method: "POST", body: { email: input.email, password: "nope nope nope" } });
    expect(status).toBe(401);
    expect(body.description).toBe("Email or password is incorrect.");
  });

  it("rejects unknown fields and operator objects", async () => {
    expect((await call(signIn, PATH, { method: "POST", body: { email: "a@example.com", password: "x", remember: true } })).status).toBe(400);
    expect((await call(signIn, PATH, { method: "POST", body: { email: { $ne: "" }, password: "x" } })).status).toBe(400);
  });

  it.each(["missing", "wrong"] as const)("refuses a %s CSRF token", async (csrf) => {
    const { input } = await createVerifiedMember();
    const { status } = await call(signIn, PATH, { method: "POST", body: { email: input.email, password: input.password }, csrf });
    expect(status).toBe(403);
  });

  it("is rate limited per address and per email (unknown emails too)", async () => {
    const { limit } = config.security.rateLimits.signInAccount;
    for (let i = 0; i < limit; i++) {
      await call(signIn, PATH, { method: "POST", body: { email: "ghost@example.com", password: "guess guess" }, ip: `198.51.100.${i + 1}` });
    }
    expect((await call(signIn, PATH, { method: "POST", body: { email: "ghost@example.com", password: "guess" }, ip: "198.51.100.250" })).status).toBe(429);

    const perIp = config.security.rateLimits.signIn.limit;
    for (let i = 0; i < perIp; i++) {
      await call(signIn, PATH, { method: "POST", body: { email: `p${i}@example.com`, password: "guess" }, ip: "203.0.113.200" });
    }
    expect((await call(signIn, PATH, { method: "POST", body: { email: "q@example.com", password: "guess" }, ip: "203.0.113.200" })).status).toBe(429);
  });
});
