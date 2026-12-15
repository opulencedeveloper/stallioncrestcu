import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import config from "../config";
import { AuditAction, AuditActorType, AuditOutcome } from "../audit/enum";
import { auditService } from "../audit/service";
import { deviceService } from "../device/service";
import { PendingSignInKind } from "../pending-sign-in/enum";
import { pendingSignInService } from "../pending-sign-in/service";
import { SessionSubjectType } from "../session/enum";
import { sessionService } from "../session/service";
import { Permission, StaffRole } from "../staff/enum";
import { staffService } from "../staff/service";
import { cookies } from "./cookies";
import { CookieName, MessageResponse, TokenAudience } from "./enum";
import { GuardCheck, ValueCheck } from "./interface";
import { utils } from "./index";
import { AccessTokenClaims, PendingTokenClaims, token } from "./token";

export interface MemberSession {
  memberId: string;
  sessionId: string;
}

export interface StaffSession {
  staffId: string;
  sessionId: string;
  role: StaffRole;
  name: string;
}

export interface PendingSignIn extends PendingTokenClaims {
  securityVersion: number;
}

export const MEMBER_ROLE = "member";

const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

// Members and staff have separate cookies and audiences (D6), so one
// browser can hold both sessions and neither token works for the other.
const SESSION_COOKIES = {
  [SessionSubjectType.Member]: {
    audience: TokenAudience.MemberAccess,
    access: CookieName.MemberAccess,
    refresh: CookieName.MemberRefresh,
    signedIn: CookieName.SignedIn,
  },
  [SessionSubjectType.Staff]: {
    audience: TokenAudience.StaffAccess,
    access: CookieName.StaffAccess,
    refresh: CookieName.StaffRefresh,
    signedIn: CookieName.StaffSignedIn,
  },
};

const PENDING_COOKIES = {
  [PendingSignInKind.MemberMfa]: {
    cookie: CookieName.MemberMfa,
    audience: TokenAudience.MemberMfa,
    seconds: config.mfa.pendingSeconds,
  },
  [PendingSignInKind.StaffMfa]: {
    cookie: CookieName.StaffMfa,
    audience: TokenAudience.StaffMfa,
    seconds: config.mfa.pendingSeconds,
  },
  [PendingSignInKind.StaffMfaSetup]: {
    cookie: CookieName.StaffMfaSetup,
    audience: TokenAudience.StaffMfaSetup,
    seconds: config.mfa.staffSetupSeconds,
  },
};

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

  // The signed-in staff person, if their role has this permission. The role
  // comes from the database, not the token, so a change or a disabled
  // account takes effect at once. Every staff route names a permission.
  public async requireStaff(req: NextRequest, permission: Permission): Promise<ValueCheck<StaffSession>> {
    const claims = await token.verifyAccessToken(TokenAudience.StaffAccess, this.cookie(req, CookieName.StaffAccess));
    const session = claims
      ? await sessionService.findLive(claims.sessionId, SessionSubjectType.Staff, claims.subjectId)
      : null;
    const staff = session?.mfaVerifiedAt ? await staffService.findActiveById(String(session.subjectId)) : null;
    if (!session || !staff) {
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
    if (!staffService.can(staff.role, permission)) {
      await auditService.record({
        actor: { type: AuditActorType.Staff, id: staff.id, role: staff.role },
        action: AuditAction.StaffPermissionDenied,
        outcome: AuditOutcome.Failure,
        sessionId: session.id,
        reason: permission,
      });
      return {
        valid: false,
        response: utils.customResponse({
          status: 403,
          message: MessageResponse.Error,
          description: "Your role doesn't allow this.",
          data: null,
        }),
      };
    }
    await sessionService.touch(session);
    return { valid: true, value: { staffId: staff.id, sessionId: session.id, role: staff.role, name: staff.name } };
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

  public async setSessionCookies(
    response: NextResponse,
    subjectType: SessionSubjectType,
    { subjectId, sessionId, role, refreshToken }: AccessTokenClaims & { refreshToken: string },
  ) {
    const names = SESSION_COOKIES[subjectType];
    const access = await token.createAccessToken(names.audience, { subjectId, sessionId, role });
    const sessionSeconds = Math.floor(config.session[subjectType].absoluteLifetimeMs / 1000);
    this.setCookie(response, names.access, access, config.jwt.accessTokenSeconds);
    this.setCookie(response, names.refresh, refreshToken, sessionSeconds);
    this.setCookie(response, names.signedIn, "1", sessionSeconds);
  }

  // Only this kind's cookies: signing a member out never touches a staff
  // session in the same browser, or the other way round.
  public clearSessionCookies(response: NextResponse, subjectType: SessionSubjectType) {
    const names = SESSION_COOKIES[subjectType];
    for (const name of [names.access, names.refresh, names.signedIn]) this.clearCookie(response, name);
  }

  // The session behind an access token that may have expired (up to the
  // absolute lifetime ago), for sign-out.
  public async sessionForSignOut(req: NextRequest, subjectType: SessionSubjectType) {
    const names = SESSION_COOKIES[subjectType];
    return token.verifyAccessToken(
      names.audience,
      this.cookie(req, names.access),
      config.session[subjectType].absoluteLifetimeMs,
    );
  }

  // Right password, code still to come (D28): a signed cookie plus its
  // record in the database. It opens its own step and nothing else.
  public async setPendingSignIn(response: NextResponse, kind: PendingSignInKind, subjectId: string, securityVersion: number) {
    const { cookie, audience, seconds } = PENDING_COOKIES[kind];
    const tokenId = await pendingSignInService.create(kind, subjectId, securityVersion, seconds);
    this.setCookie(response, cookie, await token.createPendingToken(audience, { subjectId, tokenId }, seconds), seconds);
  }

  public clearPendingSignIn(response: NextResponse, kind: PendingSignInKind) {
    this.clearCookie(response, PENDING_COOKIES[kind].cookie);
  }

  public async requirePendingSignIn(req: NextRequest, kind: PendingSignInKind): Promise<ValueCheck<PendingSignIn>> {
    const { cookie, audience } = PENDING_COOKIES[kind];
    const claims = await token.verifyPendingToken(audience, this.cookie(req, cookie));
    const pending = claims ? await pendingSignInService.findLive(kind, claims.tokenId, claims.subjectId) : null;
    if (!claims || !pending) return { valid: false, response: this.pendingSignInOver(kind) };
    return { valid: true, value: { ...claims, securityVersion: pending.securityVersion } };
  }

  // Expired, already used, or ended by a password reset.
  public pendingSignInOver(kind: PendingSignInKind) {
    const response = utils.customResponse({
      status: 401,
      message: MessageResponse.Error,
      description: "Your sign-in timed out. Please sign in again.",
      data: null,
    });
    this.clearPendingSignIn(response, kind);
    return response;
  }

  // This browser's demo inbox, but only if it is a known device of this
  // member (D26). Every security email asks here before it names an inbox.
  public async knownInboxHash(req: NextRequest, memberId: string) {
    return (await this.isKnownDevice(req, memberId)) ? this.inboxTokenHash(req) : null;
  }

  public async isKnownDevice(req: NextRequest, memberId: string) {
    const deviceIdHash = this.existingDeviceIdHash(req);
    return deviceIdHash !== null && (await deviceService.isKnown(memberId, deviceIdHash));
  }

  private existingDeviceIdHash(req: NextRequest) {
    const deviceId = this.cookie(req, CookieName.Device);
    return deviceId && DEVICE_ID_PATTERN.test(deviceId) ? utils.sha256(deviceId) : null;
  }

  private cookie(req: NextRequest, name: CookieName) {
    return req.cookies.get(cookies.name(name))?.value;
  }

  private setCookie(response: NextResponse, name: CookieName, value: string, maxAgeSeconds: number) {
    response.cookies.set(cookies.name(name), value, cookies.options(name, maxAgeSeconds));
  }

  private clearCookie(response: NextResponse, name: CookieName) {
    this.setCookie(response, name, "", 0);
  }

  // The browser's device id (a random value in a long-lived cookie), hashed.
  // Sets the cookie when the browser has none yet.
  public deviceIdHash(req: NextRequest, response: NextResponse) {
    const existing = this.existingDeviceIdHash(req);
    if (existing) return existing;
    const deviceId = utils.randomToken(24);
    this.setCookie(response, CookieName.Device, deviceId, config.session.deviceCookieMaxAgeSeconds);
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
