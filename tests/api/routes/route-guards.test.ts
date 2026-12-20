import fs from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { RateLimitBucket as B } from "@/lib/server/utils/enum";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createMfaMember, createSignedInStaff, createStaff, exhaust, signInWith, staffSignInWith } from "../../support/security";

// SEC-008: every route is on one of these lists or it has a guard. A new
// route file fails here until someone decides which.

const API = path.resolve("src/app/api");

// Anyone may call these. Why, next to each one.
const PUBLIC_ROUTES: Record<string, string> = {
  "v1/auth/sign-up": "starts a membership application",
  "v1/auth/verify-email": "needs the emailed code",
  "v1/auth/resend-code": "same answer for every email",
  "v1/auth/sign-in": "needs the password",
  "v1/auth/forgot-password": "same answer for every email",
  "v1/auth/reset-password": "needs the emailed code",
  "v1/auth/refresh": "needs the refresh cookie",
  "v1/auth/sign-out": "only ends the caller's own session",
  "internal/jobs/due": "needs the scheduler's secret; not there at all without one (tests/api/jobs)",
  "v1/staff/auth/sign-in": "needs the password",
  "v1/staff/auth/refresh": "needs the staff refresh cookie",
  "v1/staff/auth/sign-out": "only ends the caller's own session",
};

// Ignores cookies, so another site can't use a browser's: no CSRF token.
const NO_COOKIES = ["internal/jobs/due"];

// Between the password and the session: only the cookie of that step opens
// them (D28).
const PENDING_ROUTES: Record<string, string> = {
  "v1/auth/mfa": "MemberMfa",
  "v1/staff/auth/mfa": "StaffMfa",
  "v1/staff/auth/mfa-setup": "StaffMfaSetup",
  "v1/staff/auth/mfa-setup/confirm": "StaffMfaSetup",
};

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return /^route\.(t|j)sx?$/.test(entry.name) ? [full] : [];
  });
}

const ROUTES = routeFiles(API).map((file) => ({ name: path.relative(API, path.dirname(file)), source: fs.readFileSync(file, "utf8") }));
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Handler = (req: NextRequest, context: never) => Promise<Response>;

async function handlersOf(name: string) {
  const loaded = (await import(/* @vite-ignore */ path.join(API, name, "route.ts"))) as Partial<Record<(typeof METHODS)[number], Handler>>;
  return METHODS.flatMap((method) => (loaded[method] ? [{ method, handler: loaded[method] }] : []));
}
const ID = "0".repeat(24);
const options = { params: { id: ID, reference: ID } };

describe("every route file under src/app/api is public on purpose or guarded", () => {
  it("the lists name only routes that exist, each once", () => {
    const names = ROUTES.map((route) => route.name);
    const listed = [...Object.keys(PUBLIC_ROUTES), ...Object.keys(PENDING_ROUTES)];
    expect(listed.filter((name) => !names.includes(name))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it.each(ROUTES.map((route) => [route.name, route.source]))("%s", async (name, source) => {
    const handlers = await handlersOf(name);
    expect(handlers.length).toBeGreaterThan(0);
    if (name in PUBLIC_ROUTES) return;
    if (name in PENDING_ROUTES) {
      expect(source).toContain(`auth.requirePendingSignIn(req, PendingSignInKind.${PENDING_ROUTES[name]})`);
    } else if (name.startsWith("v1/staff")) {
      // Every staff route names the permission it needs, or (the audit log
      // viewer, D78) the permissions of which it needs one.
      expect(source).toMatch(/auth\.requireStaff\(req, (Permission\.\w+|\[Permission\.\w+(, Permission\.\w+)+\])\)/);
    } else {
      expect(source).toContain("auth.requireMember(req)");
    }
    // And the guard really runs: nothing but a 401 without its cookie.
    for (const { method, handler } of handlers) {
      expect((await call(handler, `/api/${name}`, { method, ...options })).status, `${method} ${name}`).toBe(401);
    }
  });

  it("every route that isn't a GET checks the CSRF token", async () => {
    for (const { name } of ROUTES) {
      if (NO_COOKIES.includes(name)) continue;
      for (const { method, handler } of await handlersOf(name)) {
        if (method === "GET") continue;
        for (const csrf of ["missing", "wrong"] as const) {
          expect((await call(handler, `/api/${name}`, { method, csrf, ...options })).status, `${method} ${name}, ${csrf}`).toBe(403);
        }
      }
    }
  });
});

const guarded = ROUTES.filter(({ name }) => !(name in PUBLIC_ROUTES));

async function statuses(jar: CookieJar, routes = guarded) {
  const seen: Record<string, number> = {};
  for (const { name } of routes) {
    for (const { method, handler } of await handlersOf(name)) {
      seen[name] = (await call(handler, `/api/${name}`, { method, jar, ...options })).status;
    }
  }
  return seen;
}

describe("tokens open only their own routes", () => {
  it("the mfa_pending and setup tokens open no other route", async () => {
    const { input } = await createMfaMember();
    const member = new CookieJar();
    await signInWith(input.email, input.password, member);
    const withMfa = await createSignedInStaff();
    const staff = new CookieJar();
    await staffSignInWith(withMfa.email, undefined, staff);
    const setup = new CookieJar();
    await staffSignInWith((await createStaff()).email, undefined, setup);

    const tokens = [
      { value: member.get("sc_mfa")!, opens: "MemberMfa" },
      { value: staff.get("sc_staff_mfa")!, opens: "StaffMfa" },
      { value: setup.get("sc_staff_setup")!, opens: "StaffMfaSetup" },
    ];
    for (const { value, opens } of tokens) {
      expect(value).toMatch(/^eyJ/);
      // In every cookie the app reads, so no guard can mistake it.
      const jar = new CookieJar();
      for (const name of ["sc_at", "sc_rt", "sc_staff_at", "sc_staff_rt", "sc_mfa", "sc_staff_mfa", "sc_staff_setup"]) jar.set(name, value);
      for (const { name } of guarded) {
        if (PENDING_ROUTES[name] === opens) continue;
        const copy = new CookieJar();
        for (const part of jar.header().split("; ")) copy.set(part.slice(0, part.indexOf("=")), part.slice(part.indexOf("=") + 1));
        const seen = await statuses(copy, guarded.filter((route) => route.name === name));
        expect(seen[name], `${opens} token on ${name}`).toBe(401);
      }
    }
  });

  it("member and staff tokens are refused on each other's routes", async () => {
    const { jar: memberJar } = await createVerifiedMember();
    const { jar: staffJar } = await createSignedInStaff();
    const memberRoutes = guarded.filter(({ name }) => !name.startsWith("v1/staff") && !(name in PENDING_ROUTES));
    const staffRoutes = guarded.filter(({ name }) => name.startsWith("v1/staff") && !(name in PENDING_ROUTES));
    expect(memberRoutes.length).toBeGreaterThan(5);
    expect(staffRoutes.length).toBeGreaterThan(0);

    const asMember = new CookieJar();
    asMember.set("sc_staff_at", memberJar.get("sc_at")!);
    asMember.set("sc_at", memberJar.get("sc_at")!);
    for (const [name, status] of Object.entries(await statuses(asMember, staffRoutes))) expect(status, name).toBe(401);

    const asStaff = new CookieJar();
    asStaff.set("sc_at", staffJar.get("sc_staff_at")!);
    asStaff.set("sc_staff_at", staffJar.get("sc_staff_at")!);
    for (const [name, status] of Object.entries(await statuses(asStaff, memberRoutes))) expect(status, name).toBe(401);

    // Refresh tokens too.
    const { POST: memberRefresh } = await import("@/app/api/v1/auth/refresh/route");
    const { POST: staffRefresh } = await import("@/app/api/v1/staff/auth/refresh/route");
    const crossed = new CookieJar();
    crossed.set("sc_rt", staffJar.get("sc_staff_rt")!);
    crossed.set("sc_staff_rt", memberJar.get("sc_rt")!);
    expect((await call(memberRefresh, "/api/v1/auth/refresh", { method: "POST", jar: crossed })).status).toBe(401);
    crossed.set("sc_staff_rt", memberJar.get("sc_rt")!);
    expect((await call(staffRefresh, "/api/v1/staff/auth/refresh", { method: "POST", jar: crossed })).status).toBe(401);
    // And neither real session was harmed by the attempt.
    expect((await call(memberRefresh, "/api/v1/auth/refresh", { method: "POST", jar: memberJar })).status).toBe(200);
    expect((await call(staffRefresh, "/api/v1/staff/auth/refresh", { method: "POST", jar: staffJar })).status).toBe(200);
  });
});

// The plain checks every Phase 1B route shares.
describe("Phase 1B routes: unknown fields and rate limits", () => {
  let member: CookieJar;
  let staff: CookieJar;
  let memberPending: CookieJar;
  let staffPending: CookieJar;
  let staffSetup: CookieJar;
  const email = "someone@example.com";
  const code = "123456";
  const password = "correct horse battery staple";

  beforeEach(async () => {
    const mfaMember = await createMfaMember();
    member = mfaMember.jar;
    memberPending = new CookieJar();
    await signInWith(mfaMember.input.email, mfaMember.input.password, memberPending);
    const signedIn = await createSignedInStaff();
    staff = signedIn.jar;
    staffPending = new CookieJar();
    await staffSignInWith(signedIn.email, undefined, staffPending);
    staffSetup = new CookieJar();
    await staffSignInWith((await createStaff()).email, undefined, staffSetup);
  });

  const table: { name: string; bucket: B | null; jar: () => CookieJar | undefined; body?: Record<string, unknown> }[] = [
    { name: "v1/auth/mfa", bucket: B.Mfa, jar: () => memberPending, body: { code } },
    { name: "v1/auth/forgot-password", bucket: B.ForgotPassword, jar: () => undefined, body: { email } },
    { name: "v1/auth/reset-password", bucket: B.ResetPassword, jar: () => undefined, body: { email, code, password } },
    { name: "v1/mfa", bucket: B.MfaSettings, jar: () => member },
    { name: "v1/mfa/setup", bucket: B.MfaSettings, jar: () => member, body: { password } },
    { name: "v1/mfa/confirm", bucket: B.MfaSettings, jar: () => member, body: { code } },
    { name: "v1/mfa/disable", bucket: B.MfaSettings, jar: () => member, body: { password, code } },
    { name: "v1/mfa/recovery-codes", bucket: B.MfaSettings, jar: () => member, body: { password, code } },
    { name: "v1/sessions", bucket: B.Sessions, jar: () => member },
    { name: "v1/sessions/revoke-others", bucket: B.Sessions, jar: () => member, body: {} },
    { name: "v1/notifications", bucket: B.Notifications, jar: () => member },
    { name: "v1/notifications/read", bucket: B.Notifications, jar: () => member, body: { ids: [ID] } },
    { name: "v1/staff/auth/sign-in", bucket: B.StaffSignIn, jar: () => undefined, body: { email, password } },
    { name: "v1/staff/auth/mfa", bucket: B.StaffMfa, jar: () => staffPending, body: { code } },
    { name: "v1/staff/auth/mfa-setup", bucket: B.StaffMfaSetup, jar: () => staffSetup, body: {} },
    { name: "v1/staff/auth/mfa-setup/confirm", bucket: B.StaffMfaSetup, jar: () => staffSetup, body: { code } },
    { name: "v1/staff/auth/refresh", bucket: B.StaffRefresh, jar: () => staff, body: {} },
    { name: "v1/staff/auth/sign-out", bucket: null, jar: () => staff, body: {} },
    { name: "v1/staff/me", bucket: B.StaffMe, jar: () => staff },
  ];

  it("refuse an unknown field or query parameter (400)", async () => {
    for (const { name, jar, body } of table) {
      const [{ method, handler }] = await handlersOf(name);
      const url = body ? `/api/${name}` : `/api/${name}?extra=1`;
      const { status, body: answer } = await call(handler, url, { method, jar: jar(), body: body && { ...body, extra: 1 } });
      expect(status, name).toBe(400);
      expect(answer.description, name).toContain('"extra" is not allowed');
    }
  });

  it("refuse operator objects where a string belongs (400)", async () => {
    for (const { name, jar, body } of table) {
      const [{ method, handler }] = await handlersOf(name);
      for (const field of Object.keys(body ?? {})) {
        const bad = { ...body, [field]: { $ne: "" } };
        expect((await call(handler, `/api/${name}`, { method, jar: jar(), body: bad })).status, `${name} ${field}`).toBe(400);
      }
    }
  });

  it("are rate limited (429)", async () => {
    const ip = "192.0.2.90";
    for (const bucket of new Set(table.flatMap((row) => row.bucket ?? []))) await exhaust(bucket, ip);
    for (const { name, bucket, jar, body } of table) {
      if (!bucket) continue;
      const [{ method, handler }] = await handlersOf(name);
      expect((await call(handler, `/api/${name}`, { method, jar: jar(), body, ip })).status, name).toBe(429);
    }
    const { DELETE } = await import("@/app/api/v1/sessions/[id]/route");
    expect((await call(DELETE, "/api/v1/sessions/x", { method: "DELETE", jar: member, ip, ...options })).status).toBe(429);
  });
});
