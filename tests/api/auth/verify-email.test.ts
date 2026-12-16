import { describe, expect, it } from "vitest";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import AuditLog from "@/lib/server/audit/entity";
import Member from "@/lib/server/member/entity";
import Session from "@/lib/server/session/entity";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import { application, latestCode } from "../../support/members";
import { AuditAction } from "@/lib/server/audit/enum";

const PATH = "/api/v1/auth/verify-email";

async function started(ip?: string) {
  const jar = new CookieJar();
  const input = application();
  await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar, ip });
  return { jar, input, code: await latestCode(input.email) };
}

const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

describe("POST /auth/verify-email (MEM-002)", () => {
  it("activates the member and signs them in with the cookies of architecture.md §5.1", async () => {
    const { jar, input, code } = await started();
    const { status, body, res } = await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code }, jar });
    expect(status).toBe(200);
    expect(body.data).toEqual({ redirectTo: "/dashboard" });

    const member = await Member.findOne({ email: input.email }).select("+emailVerification").lean();
    expect(member!.status).toBe("active");
    expect(member!.emailVerification).toBeNull();
    expect(await Session.countDocuments({ subjectId: member!._id, revokedAt: null })).toBe(1);

    const cookies = res.headers.getSetCookie();
    const find = (name: string) => cookies.find((c) => c.startsWith(`${name}=`))!;
    expect(find("sc_at")).toMatch(/HttpOnly/i);
    expect(find("sc_at")).toMatch(/SameSite=Strict/i);
    expect(find("sc_at")).toMatch(/Max-Age=600/);
    expect(find("sc_rt")).toMatch(/Path=\/api\/v1\/auth\/refresh/);
    expect(find("sc_rt")).toMatch(/HttpOnly/i);
    expect(find("sc_signed_in")).toMatch(/HttpOnly/i);
    expect(await AuditLog.countDocuments({ action: AuditAction.VerifyEmailSuccess })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignInSuccess })).toBe(1);
  });

  it("keeps redirects on this site", async () => {
    const { jar, input, code } = await started();
    const { body } = await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code, redirectTo: "//evil.example" }, jar });
    expect(body.data).toEqual({ redirectTo: "/dashboard" });
  });

  it("answers a wrong code and an unknown email with the same message", async () => {
    const { input, code } = await started();
    const wrongCode = await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code: wrong(code) } });
    const unknown = await call(verifyEmail, PATH, { method: "POST", body: { email: "nobody@example.com", code } });
    expect(wrongCode.status).toBe(400);
    expect(unknown.status).toBe(400);
    expect(wrongCode.body).toEqual(unknown.body);
  });

  it("allows 5 attempts, then asks for a new code even when the right one comes next", async () => {
    const { input, code } = await started();
    for (let i = 0; i < config.otp.maxAttempts; i++) {
      expect((await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code: wrong(code) } })).status).toBe(400);
    }
    const blocked = await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code } });
    expect(blocked.status).toBe(429);
    expect((await Member.findOne({ email: input.email }).lean())!.status).toBe("pending_verification");
  });

  it("refuses an expired code (10 minutes)", async () => {
    const { input, code } = await started();
    await Member.collection.updateOne({ email: input.email }, { $set: { "emailVerification.expiresAt": new Date(Date.now() - 1000) } });
    const { status, body } = await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code } });
    expect(status).toBe(400);
    expect(body.description).toMatch(/incorrect or has expired/);
  });

  it("rejects unknown fields and malformed codes", async () => {
    expect((await call(verifyEmail, PATH, { method: "POST", body: { email: "a@example.com", code: "123456", admin: true } })).status).toBe(400);
    expect((await call(verifyEmail, PATH, { method: "POST", body: { email: "a@example.com", code: "12ab56" } })).status).toBe(400);
  });

  it.each(["missing", "wrong"] as const)("refuses a %s CSRF token", async (csrf) => {
    const { input, code } = await started();
    expect((await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code }, csrf })).status).toBe(403);
  });

  it("is rate limited per email", async () => {
    const { input, code } = await started();
    const { limit } = config.security.rateLimits.verifyEmailAccount;
    for (let i = 0; i < limit; i++) {
      await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code: wrong(code) }, ip: `198.51.100.${i + 1}` });
    }
    expect((await call(verifyEmail, PATH, { method: "POST", body: { email: input.email, code }, ip: "198.51.100.200" })).status).toBe(429);
  });
});
