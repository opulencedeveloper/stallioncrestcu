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
// - signed-out visitors sent to sign in before a member page renders.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const requestId = crypto.randomUUID();
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = isApi ? API_CSP : pageCsp(nonce, request);

  if (isCrossSiteWrite(request)) {
    return finish(NextResponse.json({ message: "error", description: "Cross-site request refused.", data: null }, { status: 403 }), request, csp);
  }

  if (!isApi) {
    const isSignedIn = await hasValidAccessToken(request);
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

// API answers never need scripts, styles or framing.
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Strict CSP with a per-request nonce (no 'unsafe-inline' for scripts or
// <style> elements). 'unsafe-eval' only in development, where React uses
// eval for debugging (Next.js docs). D23 covers style attributes.
function pageCsp(nonce: string, request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  const isHttps = (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "")) === "https";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // In development Next.js's own dev tools inject <style> without a nonce,
    // so development allows inline styles (Next.js CSP guide). Production
    // <style> elements are nonce-only.
    isDev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    // D23: MUI writes a few style attributes (Paper's --Paper-shadow,
    // Collapse min-height). Only attributes, not <style> elements.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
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

// Signature and expiry only; the session itself is checked by the API.
async function hasValidAccessToken(request: NextRequest) {
  const value = request.cookies.get(cookies.name(CookieName.MemberAccess))?.value;
  return (await token.verifyAccessToken(TokenAudience.MemberAccess, value)) !== null;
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
  ],
};
