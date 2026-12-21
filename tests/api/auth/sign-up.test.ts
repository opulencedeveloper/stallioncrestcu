import { describe, expect, it } from "vitest";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import AuditLog from "@/lib/server/audit/entity";
import EmailOutbox from "@/lib/server/email/entity";
import Member from "@/lib/server/member/entity";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import { application, createVerifiedMember, latestCode } from "../../support/members";
import { AuditAction } from "@/lib/server/audit/enum";
import { EmailTemplate } from "@/lib/server/email/enum";

const PATH = "/api/v1/auth/sign-up";

describe("POST /auth/sign-up (MEM-001, SAFE-006)", () => {
  it("creates a pending application with a Member number and emails a code, which the answer never holds", async () => {
    const jar = new CookieJar();
    const input = application();
    const { status, body, res } = await call(signUp, PATH, { method: "POST", body: input, jar });
    expect(status).toBe(201);
    expect(body.description).toBe("We sent a 6-digit code to your email.");
    expect(body.data).toEqual({ email: input.email, isEmailSent: true, resendAvailableInSeconds: 60 });

    const member = await Member.findOne({ email: input.email }).select("+passwordHash +emailVerification").lean();
    expect(member!.status).toBe("pending_verification");
    expect(member!.demoId).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(member!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(member)).not.toContain(input.password);
    // The identity number: its last 4 only, unless a query asks for more.
    expect(member!.ssn).toEqual({ last4: input.ssn.slice(-4) });
    expect([member!.citizenship, member!.employmentStatus, member!.occupation, member!.eligibility]).toEqual(["us_citizen", "employed", "Librarian", "community"]);
    expect(member!.emailVerification!.codeHash).toMatch(/^[a-f0-9]{64}$/);

    const code = await latestCode(input.email);
    expect(JSON.stringify([body, ...res.headers])).not.toContain(code);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await AuditLog.countDocuments({ action: AuditAction.SignUpStarted })).toBe(1);
  });

  it("answers an existing member's email exactly like a new one, without a code or a second account", async () => {
    const { input } = await createVerifiedMember();
    const fresh = await call(signUp, PATH, { method: "POST", body: application(), jar: new CookieJar() });
    const again = await call(signUp, PATH, { method: "POST", body: application({ email: input.email }), jar: new CookieJar() });
    expect(again.status).toBe(fresh.status);
    expect(again.body.description).toBe(fresh.body.description);
    expect(Object.keys(again.body.data as object)).toEqual(Object.keys(fresh.body.data as object));
    expect(await Member.countDocuments({ email: input.email })).toBe(1);
    // The owner of the address gets a notice, never a code.
    const messages = await EmailOutbox.find({ recipient: input.email, template: EmailTemplate.ExistingMembership }).lean();
    expect(messages).toHaveLength(1);
    expect(messages[0].text).not.toMatch(/\d{6}/);
  });

  // Both send one email on the first try and none on the second, so the time
  // an answer takes says nothing either.
  it("trying twice within a minute sends nothing more, for a new address and for a member's", async () => {
    const { input } = await createVerifiedMember();
    const answers = [];
    for (const email of [input.email, "someone.new@example.com"]) {
      await EmailOutbox.deleteMany({ recipient: email });
      for (let i = 0; i < 2; i++) answers.push(await call(signUp, PATH, { method: "POST", body: application({ email }) }));
      expect(await EmailOutbox.countDocuments({ recipient: email })).toBe(1);
    }
    expect(new Set(answers.map(({ status, body }) => `${status} ${body.description}`)).size).toBe(1);
  });

  it("rejects unknown fields", async () => {
    const { status, body } = await call(signUp, PATH, { method: "POST", body: { ...application(), passport: "X" } });
    expect(status).toBe(400);
    expect(body.description).toBe('"passport" is not allowed');
  });

  it.each([
    ["123-45-6788", "We can't accept this number. Try 123-45-6789, or a number that starts with 912-24."],
    ["912-19-1234", "We can't accept this number. Try 123-45-6789, or a number that starts with 912-24."],
    ["12-345-6789", "Enter all 9 digits"],
    ["", "Enter all 9 digits"],
  ])("refuses the identity number %j without repeating or storing it (D93)", async (ssn, message) => {
    const { status, body } = await call(signUp, PATH, { method: "POST", body: application({ ssn }) });
    expect(status).toBe(400);
    expect(body.data).toEqual([{ field: "ssn", message }]);
    if (ssn) expect(JSON.stringify(body)).not.toMatch(new RegExp(`${ssn}|${ssn.replace(/-/g, "")}`));
    expect(await Member.countDocuments()).toBe(0);
  });

  it.each([
    ["citizenship", { citizenship: "martian" }],
    ["employmentStatus", { employmentStatus: undefined }],
    ["occupation", { occupation: undefined }],
    ["occupation", { occupation: "Agent 912241234" }],
    ["occupation", { employmentStatus: "retired" }],
    ["eligibility", { eligibility: "friend" }],
    ["acceptElectronicDocuments", { acceptElectronicDocuments: false }],
    ["acceptTerms", { acceptTerms: false }],
    ["address.line2", { address: { line1: "1 Elm Street", line2: "x".repeat(101), city: "Springfield", state: "IL", zip: "62701" } }],
  ])("names %s when it is wrong (D95)", async (field, overrides) => {
    const { status, body } = await call(signUp, PATH, { method: "POST", body: application(overrides) });
    expect(status).toBe(400);
    expect((body.data as { field: string }[]).map((each) => each.field)).toEqual([field]);
  });

  it("starting again replaces every detail, the occupation too", async () => {
    const first = application();
    await call(signUp, PATH, { method: "POST", body: first });
    await Member.updateOne({ email: first.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 120_000) } });
    const second = application({ email: first.email, employmentStatus: "retired", occupation: undefined, eligibility: "family" });
    expect((await call(signUp, PATH, { method: "POST", body: second })).status).toBe(201);
    const member = await Member.findOne({ email: first.email }).lean();
    expect([member!.ssn!.last4, member!.employmentStatus, member!.occupation, member!.eligibility]).toEqual([second.ssn.slice(-4), "retired", undefined, "family"]);
  });

  it("rejects a phone number outside 555-0100 to 555-0199, and says the rule", async () => {
    const { status, body } = await call(signUp, PATH, { method: "POST", body: application({ phone: "212-555-1234" }) });
    expect(status).toBe(400);
    expect(body.data).toEqual([{ field: "phone", message: "Use a 555 number from 555-0100 to 555-0199. For example, 212-555-0142." }]);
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
