import { NextRequest, NextResponse } from "next/server";
import appConfig from "@/lib/server/config";
import { cookies } from "@/lib/server/utils/cookies";
import { CookieName, TokenAudience } from "@/lib/server/utils/enum";
import { token } from "@/lib/server/utils/token";

// Runs before every page and API request (architecture.md §9):
// - a fresh CSP nonce per request, passed to Next.js and Emotion;
// - security headers and noindex on every response;
// - cross-site writes refused before they reach a route;
// - the CSRF cookie issued to browsers that don't have one yet;
// - signed-out visitors sent to sign in before a member or staff page
//   renders, each to their own sign-in page.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const requestId = crypto.randomUUID();
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = isApi ? API_CSP : pageCsp(nonce, request);

  // Next.js's own trailing-slash redirect is off (next.config.mjs), because
  // it answered before this proxy and so without the headers below. The
  // same 308 is made here, for pages and /api/ paths alike (Phase 7A).
  const withoutSlash = withoutTrailingSlash(request);
  if (withoutSlash) return finish(NextResponse.redirect(new URL(withoutSlash, request.url), 308), request, csp);

  if (isCrossSiteWrite(request)) {
    return finish(NextResponse.json({ message: "error", description: "Cross-site request refused.", data: null }, { status: 403 }), request, csp);
  }

  if (!isApi) {
    const staffRedirect = await staffPageRedirect(request);
    if (staffRedirect) return finish(NextResponse.redirect(new URL(staffRedirect, request.url)), request, csp);

    // The code step opens only after the right password.
    if (pathname === appConfig.app.mfaPath && !(await hasPendingToken(request, TokenAudience.MemberMfa, CookieName.MemberMfa))) {
      return finish(NextResponse.redirect(new URL(appConfig.app.signInPath, request.url)), request, csp);
    }
    const isSignedIn = await hasAccessToken(request, TokenAudience.MemberAccess, CookieName.MemberAccess);
    if (isMemberPage(pathname) && !isSignedIn && !request.cookies.has(cookies.name(CookieName.SignedIn))) {
      const signIn = new URL(appConfig.app.signInPath, request.url);
      signIn.searchParams.set(appConfig.app.redirectToParam, `${pathname}${search}`);
      return finish(NextResponse.redirect(signIn), request, csp);
    }
    if (appConfig.app.signedOutOnlyPaths.includes(pathname) && isSignedIn) {
      return finish(NextResponse.redirect(new URL(appConfig.app.afterSignInPath, request.url)), request, csp);
    }
  }

  // Next.js reads the nonce from the request's CSP header and puts it on its
  // own scripts; the root layout reads x-nonce for Emotion.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(appConfig.security.nonceHeader, nonce);
  requestHeaders.set(appConfig.security.requestIdHeader, requestId);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(appConfig.security.requestIdHeader, requestId);
  return finish(response, request, csp);
}

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

// "/sign-in/" → "/sign-in", with its query. The Location is on our origin
// (Next.js sends it on as a path) and the path has one leading slash:
// "//evil.example/" (or "/\evil.example/", which the URL parser reads the
// same) becomes "/evil.example", never a protocol-relative address that
// would leave our origin. Encoded slashes and backslashes stay encoded, so a
// browser reads them as one path segment. (On the server, Next.js turns
// repeated slashes and backslashes into one with its own 308 before this
// proxy runs: that hop stays on our origin too.)
function withoutTrailingSlash(request: NextRequest): string | null {
  const { pathname, search } = request.nextUrl;
  if (pathname.length <= 1 || !pathname.endsWith("/")) return null;
  // Every query parameter and value is kept. Next.js gives the proxy the
  // query already re-encoded ("a%20b" as "a+b", "//" as "%2F%2F"), so it is
  // the same query, not always the same bytes.
  return `/${pathname.replace(/^[/\\]+/, "").replace(/\/+$/, "")}${search}`;
}

// API answers never need scripts, styles or framing.
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Strict CSP with a per-request nonce (no 'unsafe-inline' for scripts or
// <style> elements). 'unsafe-eval' only in development, where React uses
// eval for debugging (Next.js docs). D23 covers style attributes. The
// Smartsupp hosts are for the live chat (src/components/shared/LiveChat.tsx),
// as Smartsupp's CSP article lists them.
function pageCsp(nonce: string, request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  const isHttps = (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "")) === "https";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline <style> is allowed everywhere (owner, 2026-12-25, D23): the
    // Smartsupp chat injects its own <style> elements without our nonce, and
    // Next.js's dev tools do the same in development. A nonce here would
    // switch 'unsafe-inline' off, so styles carry none. Styles can't run
    // script; scripts stay nonce + 'strict-dynamic'.
    "style-src 'self' 'unsafe-inline' https://*.smartsuppcdn.com",
    // D23: MUI writes a few style attributes (Paper's --Paper-shadow,
    // Collapse min-height). Only attributes, not <style> elements.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.smartsupp.com https://*.smartsuppchat.com https://*.smartsuppcdn.com",
    "font-src 'self' https://*.smartsuppcdn.com",
    "connect-src 'self' wss://*.smartsupp.com https://*.smartsupp.com https://*.smartsuppchat.com https://*.smartsuppcdn.com",
    "media-src 'self' https://*.smartsuppcdn.com",
    "frame-src https://*.smartsupp.com https://*.smartsuppchat.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self'",
    ...(isHttps ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

// Browsers send Origin (and Sec-Fetch-Site) with every write, so another
// site can't act as the signed-in member. Route handlers check again,
// together with the double-submit CSRF header (auth.verifyCsrf).
function isCrossSiteWrite(request: NextRequest): boolean {
  if (SAFE_METHODS.includes(request.method) || !request.nextUrl.pathname.startsWith("/api/")) return false;
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site" || fetchSite === "same-site") return true;
  const origin = request.headers.get("origin");
  return origin !== null && origin !== new URL(appConfig.app.url).origin;
}

function isMemberPage(pathname: string) {
  return appConfig.app.memberPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

// Everything under /staff needs a staff session, except its sign-in steps,
// and each of those needs the step before it. A member's cookies count for
// nothing here. Returns where to go instead, or null to stay.
async function staffPageRedirect(request: NextRequest): Promise<string | null> {
  const { homePath, signInPath, mfaPath, setupMfaPath } = appConfig.app.staff;
  const { pathname } = request.nextUrl;
  if (pathname !== homePath && !pathname.startsWith(`${homePath}/`)) return null;
  if (pathname === mfaPath) {
    return (await hasPendingToken(request, TokenAudience.StaffMfa, CookieName.StaffMfa)) ? null : signInPath;
  }
  if (pathname === setupMfaPath) {
    return (await hasPendingToken(request, TokenAudience.StaffMfaSetup, CookieName.StaffMfaSetup)) ? null : signInPath;
  }
  const isSignedIn = await hasAccessToken(request, TokenAudience.StaffAccess, CookieName.StaffAccess);
  if (pathname === signInPath) return isSignedIn ? homePath : null;
  return isSignedIn || request.cookies.has(cookies.name(CookieName.StaffSignedIn)) ? null : signInPath;
}

// Signature and expiry only; the session itself is checked by the API.
async function hasAccessToken(request: NextRequest, audience: TokenAudience, name: CookieName) {
  return (await token.verifyAccessToken(audience, request.cookies.get(cookies.name(name))?.value)) !== null;
}

// The same for the cookie between the password and the code.
async function hasPendingToken(request: NextRequest, audience: TokenAudience, name: CookieName) {
  return (await token.verifyPendingToken(audience, request.cookies.get(cookies.name(name))?.value)) !== null;
}

function finish(response: NextResponse, request: NextRequest, csp: string): NextResponse {
  for (const [name, value] of Object.entries(appConfig.security.headers)) response.headers.set(name, value);
  response.headers.set("Content-Security-Policy", csp);
  const protocol = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  if (protocol === "https") response.headers.set("Strict-Transport-Security", appConfig.security.hsts);

  // The double-submit CSRF token: random, readable by our pages only
  // (SameSite=Strict, and other origins can't read our cookies).
  const csrfName = cookies.name(CookieName.Csrf);
  if (!request.cookies.has(csrfName)) {
    const value = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
    response.cookies.set(csrfName, value, cookies.options(CookieName.Csrf, 60 * 60 * 24 * 7));
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except Next.js build assets and the favicon.
    "/((?!_next/static|_next/image|favicon.ico).*)",
    // Those too when they end with a slash, so they get the same redirect
    // as before skipTrailingSlashRedirect, now with the headers.
    "/((?=_next/static|_next/image|favicon.ico).*/)",
  ],
};
