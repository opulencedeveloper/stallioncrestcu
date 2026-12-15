import { describe, expect, it } from "vitest";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { GET as demoInbox } from "@/app/api/v1/demo-inbox/route";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import { application } from "../../support/members";

const PATH = "/api/v1/demo-inbox";

describe("GET /demo-inbox (MEM-010)", () => {
  it("is empty for a browser without an inbox cookie, and lists nothing else", async () => {
    await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: application(), jar: new CookieJar() });
    const { status, body } = await call(demoInbox, PATH);
    expect(status).toBe(200);
    expect(body.data).toEqual({ messages: [] });
  });

  it("shows each browser only its own messages, never another's address or code", async () => {
    const a = new CookieJar();
    const b = new CookieJar();
    const inputA = application();
    const inputB = application();
    await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: inputA, jar: a });
    await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: inputB, jar: b });

    const inboxA = (await call(demoInbox, PATH, { jar: a })).body.data as { messages: { to: string; text: string }[] };
    const inboxB = (await call(demoInbox, PATH, { jar: b })).body.data as { messages: { to: string; text: string }[] };
    expect(inboxA.messages.map((m) => m.to)).toEqual([inputA.email]);
    expect(inboxB.messages.map((m) => m.to)).toEqual([inputB.email]);
    expect(JSON.stringify(inboxA)).not.toContain(inputB.email);
    expect(inboxA.messages[0].text).not.toBe(inboxB.messages[0].text);
  });

  it("ignores a forged inbox cookie", async () => {
    const jar = new CookieJar();
    jar.set("sc_inbox", "x".repeat(43));
    expect(((await call(demoInbox, PATH, { jar })).body.data as { messages: unknown[] }).messages).toEqual([]);
  });

  it("rejects query parameters (no way to ask for an address)", async () => {
    expect((await call(demoInbox, `${PATH}?to=someone@example.com`)).status).toBe(400);
  });

  it("is rate limited", async () => {
    const { limit } = config.security.rateLimits.demoInbox;
    for (let i = 0; i < limit; i++) await call(demoInbox, PATH, { ip: "192.0.2.90" });
    expect((await call(demoInbox, PATH, { ip: "192.0.2.90" })).status).toBe(429);
  });
});
