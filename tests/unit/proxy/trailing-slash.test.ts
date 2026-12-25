import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config.mjs";
import appConfig from "@/lib/server/config";
import { config as proxyConfig, proxy } from "@/proxy";
import { APP_URL } from "../../support/http";

// Phase 7A task 1a (found in the 6B review): Next.js's own trailing-slash
// redirect left without the app's security headers. With
// skipTrailingSlashRedirect the proxy does the redirect, so it carries CSP,
// X-Robots-Tag and the rest of config.security.headers, for every kind of
// page and for /api/ paths. Its Location is always a path on our origin,
// never a host.

// The raw path as a browser sends it, without URL normalisation.
async function send(rawPath: string, method = "GET") {
  return proxy(new NextRequest(`${APP_URL}${rawPath}`, { method }));
}

// Where it sends the browser: the path and query, if it stays on our
// origin. (Next.js sends a same-origin Location on as a path.)
function target(res: Response) {
  const location = res.headers.get("location");
  if (location === null) return null;
  const url = new URL(location, APP_URL);
  return url.origin === new URL(APP_URL).origin ? `${url.pathname}${url.search}` : `another origin: ${url.origin}`;
}

function expectHeaders(res: Response, isApi: boolean) {
  for (const [name, value] of Object.entries(appConfig.security.headers)) expect(res.headers.get(name), name).toBe(value);
  expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  const csp = res.headers.get("content-security-policy") ?? "";
  if (isApi) expect(csp).toBe("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  else expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{16,}' 'strict-dynamic'/);
}

describe("trailing slash (src/proxy.ts, next.config.mjs)", () => {
  it("Next.js's own redirect is off, so every request reaches the proxy", () => {
    expect(nextConfig.skipTrailingSlashRedirect).toBe(true);
  });

  it("a page of each kind and an /api/ path: one 308 to the same path without the slash, with every security header", async () => {
    const cases = [
      ["/sign-in/", "/sign-in"], // auth
      ["/accounts-and-rates/", "/accounts-and-rates"], // public
      ["/dashboard/", "/dashboard"], // member
      ["/accounts/abc/statements/", "/accounts/abc/statements"],
      ["/staff/", "/staff"], // staff
      ["/staff/members/", "/staff/members"],
      ["/no-such-page/", "/no-such-page"], // not found
      ["/api/v1/members/me/", "/api/v1/members/me"], // API
      ["/sign-in///", "/sign-in"],
    ] as const;
    for (const [from, to] of cases) {
      const res = await send(from);
      expect(res.status, from).toBe(308);
      expect(target(res), from).toBe(to);
      expectHeaders(res, from.startsWith("/api/"));
    }
  });

  it("the redirect comes before the page guards: a member page isn't sent to sign-in first", async () => {
    expect(target(await send("/move-money/"))).toBe("/move-money");
  });

  it("a write keeps its method through a 308", async () => {
    const res = await send("/api/v1/auth/sign-in/", "POST");
    expect(res.status).toBe(308);
    expect(target(res)).toBe("/api/v1/auth/sign-in");
  });

  it("keeps the query string (every parameter and value)", async () => {
    expect(target(await send("/sign-in/?redirectTo=%2Fdashboard&x=a%20b"))).toBe("/sign-in?redirectTo=%2Fdashboard&x=a%20b");
  });

  it("never sends the browser to another host", async () => {
    const cases = [
      ["//evil.example/", "/evil.example"],
      ["//evil.example//", "/evil.example"],
      ["///evil.example/", "/evil.example"],
      ["/\\evil.example/", "/evil.example"],
      ["/\\/evil.example/", "/evil.example"],
      ["/%2F%2Fevil.example/", "/%2F%2Fevil.example"],
      ["/%5Cevil.example/", "/%5Cevil.example"],
      ["/%5C%5Cevil.example/", "/%5C%5Cevil.example"],
      ["//evil.example/?next=//evil.example", "/evil.example?next=//evil.example"],
    ] as const;
    for (const [from, to] of cases) {
      const res = await send(from);
      expect(target(res), from).toBe(to);
      // On our origin, as an absolute address or as a path with one slash.
      const location = res.headers.get("location") ?? "";
      expect(location.startsWith(`${new URL(APP_URL).origin}/`) || /^\/(?![/\\])/.test(location), location).toBe(true);
      expectHeaders(res, false);
    }
  });

  it("the home page and paths without a trailing slash are untouched", async () => {
    for (const path of ["/", "/sign-in", "/staff/sign-in", "/api/v1/members/me"]) {
      expect(target(await send(path)), path).toBeNull();
    }
  });

  it("the proxy also sees what its matcher leaves out, when it ends with a slash", () => {
    const patterns = (proxyConfig.matcher as string[]).map((source) => new RegExp(`^${source.replace(/:path\*/g, ".*")}$`));
    const matched = (path: string) => patterns.some((pattern) => pattern.test(path));
    expect(matched("/favicon.ico/")).toBe(true);
    expect(matched("/_next/static/chunks/app.js/")).toBe(true);
    expect(matched("/favicon.ico")).toBe(false);
    expect(matched("/_next/static/chunks/app.js")).toBe(false);
    expect(matched("/sign-in/")).toBe(true);
  });
});
