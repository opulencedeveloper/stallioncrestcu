import { describe, expect, it } from "vitest";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import AuditLog from "@/lib/server/audit/entity";
import EmailOutbox from "@/lib/server/demo-inbox/entity";
import Member from "@/lib/server/member/entity";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import { application, createVerifiedMember, latestCode } from "../../support/members";
import { AuditAction } from "@/lib/server/audit/enum";
import { EmailTemplate } from "@/lib/server/demo-inbox/enum";

const PATH = "/api/v1/auth/sign-up";

describe("POST /auth/sign-up (MEM-001, SAFE-006)", () => {
  it("creates a pending application with a Member number and puts a code in this browser's demo inbox", async () => {
    const jar = new CookieJar();
    const input = application();
    const { status, body, res } = await call(signUp, PATH, { method: "POST", body: input, jar });
    expect(status).toBe(201);
    expect(body.description).toBe("Check the Inbox for your 6-digit code.");
    expect(body.data).toEqual({ email: input.email, resendAvailableInSeconds: 60 });

    const member = await Member.findOne({ email: input.email }).select("+passwordHash +emailVerification").lean();
    expect(member!.status).toBe("pending_verification");
    expect(member!.demoId).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(member!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(member)).not.toContain(input.password);
    expect(member).not.toHaveProperty("ssn");
    expect(member!.emailVerification!.codeHash).toMatch(/^[a-f0-9]{64}$/);

    const inboxCookie = res.headers.getSetCookie().find((c) => c.startsWith("sc_inbox="))!;
    expect(inboxCookie).toMatch(/HttpOnly/i);
    expect(inboxCookie).toMatch(/SameSite=Strict/i);
    expect(await latestCode(jar)).toMatch(/^\d{6}$/);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignUpStarted })).toBe(1);
  });

  it("answers an existing member's email exactly like a new one, without a code or a second account", async () => {
    const { input } = await createVerifiedMember();
    const fresh = await call(signUp, PATH, { method: "POST", body: application(), jar: new CookieJar() });
    const attacker = new CookieJar();
    const again = await call(signUp, PATH, { method: "POST", body: application({ email: input.email }), jar: attacker });
    expect(again.status).toBe(fresh.status);
    expect(again.body.description).toBe(fresh.body.description);
    expect(Object.keys(again.body.data as object)).toEqual(Object.keys(fresh.body.data as object));
    expect(await Member.countDocuments({ email: input.email })).toBe(1);
    // The browser that typed the address sees what that mailbox's owner would: a notice, never a code.
    const messages = await EmailOutbox.find({ to: input.email, template: EmailTemplate.ExistingMembership }).lean();
    expect(messages).toHaveLength(1);
    expect(messages[0].text).not.toMatch(/\d{6}/);
    await expect(latestCode(attacker)).rejects.toThrow("No code");
  });

  it("rejects unknown fields (an SSN can't even be sent)", async () => {
    const { status, body } = await call(signUp, PATH, { method: "POST", body: { ...application(), ssn: "900-12-3456" } });
    expect(status).toBe(400);
    expect(body.description).toBe('"ssn" is not allowed');
  });

  it("rejects invalid demo data with field messages", async () => {
    const { status, body } = await call(signUp, PATH, { method: "POST", body: application({ phone: "212-555-1234" }) });
    expect(status).toBe(400);
    expect((body.data as { field: string }[])[0].field).toBe("phone");
  });

  it("refuses malformed JSON with a 400, not a 500", async () => {
    const { status } = await call(signUp, PATH, { method: "POST", rawBody: "{not json" });
    expect(status).toBe(400);
  });

  it.each(["missing", "wrong"] as const)("refuses a %s CSRF token (403)", async (csrf) => {
    const { status } = await call(signUp, PATH, { method: "POST", body: application(), csrf });
    expect(status).toBe(403);
    expect(await Member.countDocuments()).toBe(0);
  });

  it("refuses a cross-site request even with a matching token", async () => {
    const { status } = await call(signUp, PATH, { method: "POST", body: application(), origin: "https://evil.example" });
    expect(status).toBe(403);
  });

  it("is rate limited per client address", async () => {
    const { limit } = config.security.rateLimits.signUp;
    for (let i = 0; i < limit; i++) {
      expect((await call(signUp, PATH, { method: "POST", body: application(), ip: "198.51.100.77" })).status).toBe(201);
    }
    const blocked = await call(signUp, PATH, { method: "POST", body: application(), ip: "198.51.100.77" });
    expect(blocked.status).toBe(429);
    expect(blocked.res.headers.get("retry-after")).toBeTruthy();
    expect((await call(signUp, PATH, { method: "POST", body: application(), ip: "198.51.100.78" })).status).toBe(201);
  });
});
