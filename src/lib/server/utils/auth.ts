import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import config from "../config";
import { SessionSubjectType } from "../session/enum";
import { sessionService } from "../session/service";
import { cookies } from "./cookies";
import { CookieName, MessageResponse, TokenAudience } from "./enum";
import { GuardCheck, ValueCheck } from "./interface";
import { utils } from "./index";
import { token } from "./token";

export interface MemberSession {
  memberId: string;
  sessionId: string;
}

const MEMBER_ROLE = "member";

class Auth {
  // The signed-in member, or a 401 for the route to return. Checks the
  // access token, then the session in the database, so a revoked or idle
  // session is refused at once (D7).
  public async requireMember(req: NextRequest): Promise<ValueCheck<MemberSession>> {
    const claims = await token.verifyAccessToken(
      TokenAudience.MemberAccess,
      req.cookies.get(cookies.name(CookieName.MemberAccess))?.value,
    );
    const session =
      claims && claims.role === MEMBER_ROLE
        ? await sessionService.findLive(claims.sessionId, SessionSubjectType.Member, claims.subjectId)
        : null;
    if (!claims || !session) {
      return {
        valid: false,
        response: utils.customResponse({
          status: 401,
          message: MessageResponse.Error,
          description: "Please sign in to continue.",
          data: null,
        }),
      };
    }
    await sessionService.touch(session);
    return { valid: true, value: { memberId: claims.subjectId, sessionId: claims.sessionId } };
  }

  // CSRF for cookie auth (architecture.md §9): the request must come from
  // our own pages (Origin / Sec-Fetch-Site) and carry the CSRF cookie's
  // value in the X-CSRF-Token header (double submit). A cross-site page can
  // make the browser send the cookie, but can't read it to set the header.
  public verifyCsrf(req: NextRequest): GuardCheck {
    const header = req.headers.get(config.security.csrfHeader) ?? "";
    const cookie = req.cookies.get(cookies.name(CookieName.Csrf))?.value ?? "";
    const isSameSite = this.isSameOriginRequest(req);
    if (isSameSite && header && cookie && utils.safeEqual(header, cookie)) return { valid: true };
    return {
      valid: false,
      response: utils.customResponse({
        status: 403,
        message: MessageResponse.Error,
        description: "This request was refused for your security. Reload the page and try again.",
        data: null,
      }),
    };
  }

  // Browsers send Origin and Sec-Fetch-Site with every write; either one
  // pointing elsewhere means another site made this request.
  public isSameOriginRequest(req: NextRequest) {
    const fetchSite = req.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
    const origin = req.headers.get("origin");
    return origin === null || origin === new URL(config.app.url).origin;
  }

  public async setMemberSessionCookies(
    response: NextResponse,
    { memberId, sessionId, refreshToken }: MemberSession & { refreshToken: string },
  ) {
    const access = await token.createAccessToken(TokenAudience.MemberAccess, {
      subjectId: memberId,
      sessionId,
      role: MEMBER_ROLE,
    });
    const sessionSeconds = Math.floor(config.session.member.absoluteLifetimeMs / 1000);
    response.cookies.set(
      cookies.name(CookieName.MemberAccess),
      access,
      cookies.options(CookieName.MemberAccess, config.jwt.accessTokenSeconds),
    );
    response.cookies.set(
      cookies.name(CookieName.MemberRefresh),
      refreshToken,
      cookies.options(CookieName.MemberRefresh, sessionSeconds),
    );
    response.cookies.set(cookies.name(CookieName.SignedIn), "1", cookies.options(CookieName.SignedIn, sessionSeconds));
  }

  public clearMemberSessionCookies(response: NextResponse) {
    for (const name of [CookieName.MemberAccess, CookieName.MemberRefresh, CookieName.SignedIn]) {
      response.cookies.set(cookies.name(name), "", cookies.options(name, 0));
    }
  }

  // The session behind an access token that may have expired (up to the
  // absolute lifetime ago), for sign-out.
  public async sessionIdForSignOut(req: NextRequest) {
    const claims = await token.verifyAccessToken(
      TokenAudience.MemberAccess,
      req.cookies.get(cookies.name(CookieName.MemberAccess))?.value,
      config.session.member.absoluteLifetimeMs,
    );
    return claims ? { memberId: claims.subjectId, sessionId: claims.sessionId } : null;
  }

  // The browser's device id (a random value in a long-lived cookie), hashed.
  // Sets the cookie when the browser has none yet.
  public deviceIdHash(req: NextRequest, response: NextResponse) {
    let deviceId = req.cookies.get(cookies.name(CookieName.Device))?.value;
    if (!deviceId || !/^[A-Za-z0-9_-]{22,64}$/.test(deviceId)) {
      deviceId = utils.randomToken(24);
      response.cookies.set(
        cookies.name(CookieName.Device),
        deviceId,
        cookies.options(CookieName.Device, config.session.deviceCookieMaxAgeSeconds),
      );
    }
    return utils.sha256(deviceId);
  }

  // The demo inbox of this browser (Q10), hashed; null when it has none.
  public inboxTokenHash(req: NextRequest) {
    const value = req.cookies.get(cookies.name(CookieName.DemoInbox))?.value;
    return value && /^[A-Za-z0-9_-]{32,64}$/.test(value) ? utils.sha256(value) : null;
  }

  // This browser's demo inbox token (Q10), or a new one when it has none.
  // Messages caused by this browser's requests are tied to its hash; the
  // cookie is (re)set with setInboxCookie on the response.
  public inboxFor(req: NextRequest) {
    const existing = req.cookies.get(cookies.name(CookieName.DemoInbox))?.value;
    const value =
      existing && /^[A-Za-z0-9_-]{32,64}$/.test(existing) ? existing : utils.randomToken(config.demoInbox.tokenBytes);
    return { value, hash: utils.sha256(value) };
  }

  public setInboxCookie(response: NextResponse, value: string) {
    response.cookies.set(
      cookies.name(CookieName.DemoInbox),
      value,
      cookies.options(CookieName.DemoInbox, config.demoInbox.cookieMaxAgeSeconds),
    );
  }

  public generateOtp() {
    const { length } = config.otp;
    return crypto.randomInt(0, 10 ** length).toString().padStart(length, "0");
  }

  public hashOtp(code: string) {
    return utils.sha256(`otp:${code}`);
  }

  public isValidOtp(code: string, codeHash: string) {
    return utils.safeEqual(this.hashOtp(code), codeHash);
  }
}

export const auth = new Auth();
