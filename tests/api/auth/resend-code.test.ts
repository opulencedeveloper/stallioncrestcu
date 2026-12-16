import { describe, expect, it } from "vitest";
import { POST as resendCode } from "@/app/api/v1/auth/resend-code/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import EmailOutbox from "@/lib/server/email/entity";
import Member from "@/lib/server/member/entity";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import { application, latestCode } from "../../support/members";
import { EmailTemplate } from "@/lib/server/email/enum";

const PATH = "/api/v1/auth/resend-code";

async function started() {
  const jar = new CookieJar();
  const input = application();
  await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar });
  return { jar, input };
}

const pastCooldown = (email: string) =>
  Member.collection.updateOne({ email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 61_000) } });

describe("POST /auth/resend-code (MEM-002)", () => {
  it("sends a new code after the 60 s cooldown, to the address of the application", async () => {
    const { jar, input } = await started();
    await pastCooldown(input.email);
    const { status } = await call(resendCode, PATH, { method: "POST", body: { email: input.email }, jar });
    expect(status).toBe(200);
    expect(await EmailOutbox.countDocuments({ recipient: input.email, template: EmailTemplate.VerificationCode })).toBe(2);
    const { status: verified } = await call(verifyEmail, "/api/v1/auth/verify-email", { method: "POST", body: { email: input.email, code: await latestCode(input.email) }, jar });
    expect(verified).toBe(200);
  });

  it("sends nothing inside the cooldown", async () => {
    const { input } = await started();
    await call(resendCode, PATH, { method: "POST", body: { email: input.email } });
    expect(await EmailOutbox.countDocuments({ recipient: input.email })).toBe(1);
  });

  it("never delivers someone else's code to the browser asking", async () => {
    const { input } = await started();
    await pastCooldown(input.email);
    const { body, res } = await call(resendCode, PATH, { method: "POST", body: { email: input.email }, jar: new CookieJar() });
    expect(JSON.stringify([body, ...res.headers])).not.toContain(await latestCode(input.email));
    expect(await EmailOutbox.distinct("recipient")).toEqual([input.email]);
  });

  it("answers the same for an unknown email and a pending one", async () => {
    const { input } = await started();
    const pending = await call(resendCode, PATH, { method: "POST", body: { email: input.email } });
    const unknown = await call(resendCode, PATH, { method: "POST", body: { email: "nobody@example.com" } });
    expect(pending.status).toBe(unknown.status);
    expect(pending.body).toEqual(unknown.body);
  });

  it("rejects unknown fields", async () => {
    expect((await call(resendCode, PATH, { method: "POST", body: { email: "a@example.com", to: "b@example.com" } })).status).toBe(400);
  });

  it.each(["missing", "wrong"] as const)("refuses a %s CSRF token", async (csrf) => {
    expect((await call(resendCode, PATH, { method: "POST", body: { email: "a@example.com" }, csrf })).status).toBe(403);
  });

  it("is rate limited per email", async () => {
    const { limit } = config.security.rateLimits.resendCodeAccount;
    for (let i = 0; i < limit; i++) {
      expect((await call(resendCode, PATH, { method: "POST", body: { email: "x@example.com" }, ip: `198.51.100.${i + 1}` })).status).toBe(200);
    }
    expect((await call(resendCode, PATH, { method: "POST", body: { email: "x@example.com" }, ip: "198.51.100.99" })).status).toBe(429);
  });
});
