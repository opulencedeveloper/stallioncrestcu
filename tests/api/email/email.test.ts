import { SITE_NOTICE } from "@/constants/brand";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import config from "@/lib/server/config";
import EmailOutbox, { EmailDay } from "@/lib/server/email/entity";
import { EmailFailure, EmailResult } from "@/lib/server/email/enum";
import { emailService } from "@/lib/server/email/service";
import { blockedConnections } from "../../support/network-guard";

// Real email (SAFE-007, D48) against a fake of Resend's API. Nothing here
// can reach the network: tests/support/network-guard.ts.
const KEY = "re_fake-key-for-tests";
const FROM = "Tavren Holt <hello@mail.tavrenholt.example>";
const TO = "jordan.reader@mail-provider.net";
const CODE = "482913";

interface Sent { url: string; init: RequestInit & { headers: Record<string, string> }; body: Record<string, unknown> }
const sent: Sent[] = [];
const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });

// Each try takes the next answer; the last one repeats.
function fakeResend(...answers: (() => Response | Promise<Response>)[]) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: Sent["init"]) => {
    sent.push({ url, init, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    return (answers.length > 1 ? answers.shift()! : answers[0])();
  }));
}
const ok = () => answer(200, { id: "5e3c7c1b-0000-4000-8000-000000000000" });

// As if this were an ordinary database on a host, with Resend.
function hosted(env: Record<string, string> = {}) {
  vi.spyOn(config.db, "isPractice", "get").mockReturnValue(false);
  for (const [name, value] of Object.entries({ EMAIL_TRANSPORT: "resend", MAIL_FROM: FROM, RESEND_API_KEY: KEY, ...env })) vi.stubEnv(name, value);
}
const record = async () => (await EmailOutbox.findOne().sort({ createdAt: -1, _id: -1 }).lean())!;

describe("email through Resend (SAFE-007)", () => {
  let logs: string[];
  beforeEach(() => {
    sent.length = 0;
    logs = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, method).mockImplementation((...args) => void logs.push(args.join(" ")));
    vi.spyOn(config.email.resend, "retryAfterMs", "get" as never).mockReturnValue(1 as never);
    hosted();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // Whatever happened: no code, key or full address in a log.
    for (const secret of [CODE, KEY, TO]) expect(logs.join("\n")).not.toContain(secret);
  });

  it("sends one email with its key, and keeps neither the text, the code nor the address", async () => {
    fakeResend(ok);
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
    expect(sent).toHaveLength(1);
    const [{ url, init, body }] = sent;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "User-Agent": "Tavren Holt/1.0" });
    expect(Object.keys(body).sort()).toEqual(["attachments", "from", "html", "subject", "text", "to"]);
    expect(body).toMatchObject({ from: FROM, to: [TO] });
    expect(body.text).toContain(`Your verification code is ${CODE}.`);
    // The logo travels inside the email, under the name the HTML uses.
    const [logo, ...more] = body.attachments as { content: string; content_id: string; content_type: string; filename: string }[];
    expect(more).toEqual([]);
    expect(logo).toMatchObject({ content_type: "image/png", filename: "logo.png" });
    expect(body.html).toContain(`src="cid:${logo.content_id}"`);
    expect(Buffer.from(logo.content, "base64").subarray(1, 4).toString()).toBe("PNG");
    const kept = await record();
    expect(init.headers["Idempotency-Key"]).toBe(String(kept._id));
    expect(kept).toMatchObject({ template: "verification_code", to: "j***@mail-provider.net", transport: "resend", result: "sent", reason: null });
    expect(Object.keys(kept).sort()).toEqual(["_id", "createdAt", "expiresAt", "reason", "result", "template", "to", "transport"]);
    expect(JSON.stringify(kept)).not.toContain(CODE);
  });

  const quiet = { statusCode: 0, message: `about ${TO} and ${CODE}` };
  it.each([
    ["refusal", () => answer(422, { ...quiet, name: "validation_error" }), "refused", 1],
    ["wrong key", () => answer(403, { ...quiet, name: "invalid_api_key" }), "refused", 1],
    ["used-up quota", () => answer(429, { ...quiet, name: "daily_quota_exceeded" }), "quota_used_up", 1],
    ["rate limit", () => answer(429, { ...quiet, name: "rate_limit_exceeded" }, { "retry-after": "0.001" }), "rate_limited", 2],
    ["service error", () => answer(500, { ...quiet, name: "application_error" }), "service_error", 2],
    ["first try still running", () => answer(409, { ...quiet, name: "concurrent_idempotent_requests" }), "service_error", 2],
    ["other text with the same key", () => answer(409, { ...quiet, name: "invalid_idempotent_request" }), "refused", 1],
    ["malformed answer", () => answer(200, "<html>not json"), "unreadable_answer", 2],
    ["answer without an id", () => answer(200, {}), "unreadable_answer", 2],
    ["null answer", () => answer(200, "null"), "unreadable_answer", 2],
    ["network error", () => Promise.reject(new TypeError(`fetch failed for ${TO}`)), "no_answer", 2],
  ])("%s: not sent, tried the right number of times, always with one key and body", async (_name, response, reason, tries) => {
    fakeResend(response);
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(false);
    expect(sent).toHaveLength(tries);
    expect(new Set(sent.map(({ init }) => `${init.headers["Idempotency-Key"]} ${String(init.body)}`)).size).toBe(1);
    expect(await record()).toMatchObject({ result: "not_sent", reason });
  });

  it("a second try that works counts as sent, once", async () => {
    fakeResend(() => answer(503, {}), ok);
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
    expect(sent).toHaveLength(2);
    expect(await EmailOutbox.countDocuments({ result: EmailResult.Sent })).toBe(1);
    expect((await EmailDay.findOne().lean())!.count).toBe(1);
  });

  it("gives up after the time limit, also when the answer's body never ends", async () => {
    vi.spyOn(config.email.resend, "timeoutMs", "get" as never).mockReturnValue(40 as never);
    const waitFor = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason as Error)));
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      sent.push({ url: _url, init: init as Sent["init"], body: {} });
      if (sent.length === 1) return waitFor(init.signal!);
      return { status: 200, headers: new Headers(), text: () => waitFor(init.signal!) } as unknown as Response;
    }));
    const started = performance.now();
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(false);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(sent).toHaveLength(2);
    expect((await record()).reason).toBe("no_answer");
  });

  it.each(["a@example.com", "a@EXAMPLE.net", "a@mail.example.org", "a@site.test", "a@x.example", "a@x.invalid", "a@localhost", "a@app.localhost", "a@example.com."])(
    "never sends to the reserved address %s",
    async (address) => {
      fakeResend(ok);
      expect(await emailService.sendVerificationCode(address, CODE)).toBe(false);
      expect(sent).toEqual([]);
      expect((await record()).reason).toBe("reserved_address");
    },
  );
  it("an address that only looks like a reserved one is sent to", async () => {
    fakeResend(ok);
    for (const address of ["a@notexample.com", "a@example.community", "a@contest.net"]) expect(await emailService.sendVerificationCode(address, CODE)).toBe(true);
  });

  it("at most 90 a UTC day, also all at once, and again the next day", async () => {
    fakeResend(ok);
    const day = new Date().toISOString().slice(0, 10);
    await EmailDay.create({ date: day, count: 80 });
    const results = await Promise.all(Array.from({ length: 25 }, () => emailService.sendVerificationCode(TO, CODE)));
    expect(results.filter(Boolean)).toHaveLength(10);
    expect(sent).toHaveLength(10);
    expect(await EmailOutbox.countDocuments({ reason: EmailFailure.DailyLimit })).toBe(15);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 24 * 60 * 60 * 1000 });
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
    vi.useRealTimers();
  });
  // Resend counts its 100 a day by the UTC day, so ours does too: in New
  // York both moments below are on the same evening of January 4.
  it("the day changes at midnight UTC: 23:59:59 counts on the old day, 00:00:00 on the new one", async () => {
    fakeResend(ok);
    await EmailDay.create({ date: "2027-01-04", count: 89 });
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T23:59:59.000Z") });
    try {
      expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
      expect(await emailService.sendVerificationCode(TO, CODE)).toBe(false);
      expect((await record()).reason).toBe(EmailFailure.DailyLimit);
      vi.setSystemTime(new Date("2027-01-05T00:00:00.000Z"));
      expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
    expect((await EmailDay.find().sort({ date: 1 }).lean()).map(({ date, count }) => [date, count])).toEqual([["2027-01-04", 90], ["2027-01-05", 1]]);
  });

  it("the first emails of a day, all at once, are all counted", async () => {
    fakeResend(ok);
    await Promise.all(Array.from({ length: 12 }, () => emailService.sendVerificationCode(TO, CODE)));
    expect((await EmailDay.find().lean()).map(({ count }) => count)).toEqual([12]);
  });

  it("settings that are wrong by now: nothing is sent or printed", async () => {
    fakeResend(ok);
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(false);
    vi.stubEnv("EMAIL_TRANSPORT", "terminal");
    vi.stubEnv("VERCEL", "1");
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(false);
    expect(sent).toEqual([]);
    expect(await EmailOutbox.countDocuments({ reason: EmailFailure.Settings })).toBe(2);
  });
});

describe("email in the terminal (SAFE-007)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("prints the whole email with its code, sends nothing and keeps no text", async () => {
    hosted({ EMAIL_TRANSPORT: "log" });
    fakeResend(ok);
    sent.length = 0;
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    expect(await emailService.sendVerificationCode("jordan@example.com", CODE)).toBe(true);
    const printed = log.mock.calls.flat().join("\n");
    for (const part of ["To:      jordan@example.com", "Subject: Your Tavren Holt verification code", CODE, config.app.notice]) expect(printed).toContain(part);
    expect(info.mock.calls.flat().join("\n")).not.toContain(CODE);
    expect(sent).toEqual([]);
    const kept = await record();
    expect(kept).toMatchObject({ transport: "terminal", result: "printed", to: "j***@example.com" });
    expect(kept.text).toBeUndefined();
    expect(kept.recipient).toBeUndefined();
  });

  it("names in an email can't control the terminal", async () => {
    hosted({ EMAIL_TRANSPORT: "terminal" });
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await emailService.sendSecurityAlert("a@example.com", "Title", "Before \u001b[2J\u0007 after");
    expect(log.mock.calls.flat().join("")).not.toMatch(/[\u001b\u0007]/);
  });
});

describe("email in the test and walkthrough databases", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(["resend", "terminal"])("with %s set: only stored in full, never sent or printed", async (transport) => {
    for (const [name, value] of Object.entries({ EMAIL_TRANSPORT: transport, MAIL_FROM: FROM, RESEND_API_KEY: KEY })) vi.stubEnv(name, value);
    sent.length = 0;
    fakeResend(ok);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
    expect(sent).toEqual([]);
    expect(log).not.toHaveBeenCalled();
    expect(await record()).toMatchObject({ transport: "practice", result: "kept", recipient: TO, to: "j***@mail-provider.net" });
  });

  it("a fault left by the walkthrough's script fails exactly one email, and no other database looks for one", async () => {
    const faults = mongoose.connection.db!.collection(config.email.practiceFaults);
    await faults.insertOne({});
    expect([await emailService.sendVerificationCode(TO, CODE), await emailService.sendVerificationCode(TO, CODE)]).toEqual([false, true]);
    await faults.insertOne({});
    hosted();
    fakeResend(ok);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    expect(await emailService.sendVerificationCode(TO, CODE)).toBe(true);
    expect(await faults.countDocuments()).toBe(1);
  });

  it("is decided by the database's name alone", () => {
    for (const [name, expected] of [["stallioncrestcu_test", true], ["x_walkthrough", true], ["stallioncrestcu_dev", false], ["stallioncrestcu", false], ["test_prod", false], ["a_test_b", false]] as const) {
      vi.stubEnv("MONGODB_DB_NAME", name);
      expect(config.db.isPractice, name).toBe(expected);
    }
  });
});

describe("what every email looks like (D48)", () => {
  it("plain text and HTML say the same, names escaped, no links or tracking, only the logo inside the email, the footer line last", async () => {
    await emailService.sendVerificationCode(TO, CODE);
    await emailService.sendPasswordResetCode(TO, CODE);
    await emailService.sendExistingMembershipNotice(TO);
    await emailService.sendSecurityAlert(TO, "Title\r\nBcc: someone", `From <b>"O'Neil" & Co</b> <img src=x>`);
    const all = await EmailOutbox.find().lean();
    expect(all).toHaveLength(4);
    for (const { subject, text, html } of all) {
      expect(text!.split("\n\n").at(-1)).toBe(SITE_NOTICE);
      const readable = html!.split("\n").filter((line) => line.startsWith("<p")).map((line) => line.replace(/<[^>]*>/g, ""));
      const decoded = readable.map((line) => line.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
      // The code stands in its own box, without the sentence's full stop.
      expect(decoded.join("\n\n")).toBe(text!.replace(/(code is \d{6})\./, "$1"));
      expect(html!.match(/<img\b[^>]*>/g)).toEqual([expect.stringContaining('src="cid:logo"')]);
      expect(html).not.toMatch(/<(a|script|link|iframe|style)\b|https?:|src=x>|url\(/i);
      // The footer line says DEMO by the owner's choice (2026-12-25); nothing else may.
      expect(`${subject}${text}`.replace(SITE_NOTICE, "")).not.toMatch(/demo|https?:/i);
      expect(subject).not.toMatch(/[\r\n]/);
    }
  });
});

describe("the guard that keeps tests off the network", () => {
  it("stops fetch, http and a plain socket, and remembers what was tried", async () => {
    await expect(fetch("https://api.resend.com/emails")).rejects.toThrow();
    const { request } = await import("node:https");
    const { connect } = await import("node:net");
    const failure = (emitter: NodeJS.EventEmitter) => new Promise<Error>((resolve) => emitter.on("error", resolve));
    expect((await failure(request("https://resend.com").end())).message).toContain("ECONNREFUSED");
    expect((await failure(connect(443, "example.com"))).message).toContain("ECONNREFUSED");
    const tried = blockedConnections(); // taken, or this test would fail
    for (const host of ["api.resend.com:443", "resend.com:443", "example.com:443"]) expect(tried).toContain(host);
  });
});
