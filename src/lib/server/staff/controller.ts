import { NextRequest } from "next/server";
import { AuditAction, AuditOutcome } from "../audit/enum";
import { MFA_FAILURE_MESSAGE, SIGN_IN_FAILURE_MESSAGE } from "../auth/constant";
import { authService } from "../auth/service";
import config from "../config";
import { SignInAttempt } from "../lockout/interface";
import { lockoutService } from "../lockout/service";
import { MfaMethod } from "../mfa/enum";
import { IMfaCodeInput, IMfaSetupDto } from "../mfa/interface";
import { mfaService } from "../mfa/service";
import { PendingSignInKind } from "../pending-sign-in/enum";
import { pendingSignInService } from "../pending-sign-in/service";
import { RefreshOutcome, SessionRevokedReason, SessionSubjectType } from "../session/enum";
import { sessionService } from "../session/service";
import { utils } from "../utils";
import { auth, PendingSignIn, StaffSession } from "../utils/auth";
import { cookies } from "../utils/cookies";
import { CookieName, MessageResponse } from "../utils/enum";
import { logger } from "../utils/logger";
import { password } from "../utils/password";
import { Permission, StaffStatus } from "./enum";
import { IStaffProfileDto, IStaffSignInInput, StaffDocument } from "./interface";
import { staffService } from "./service";

const STAFF = SessionSubjectType.Staff;

// Staff sign-in (architecture.md §5.7): the same message, lock and limits
// as members, but two-factor is never optional. There is no session, only a
// setup token, until the first code is confirmed.
class StaffController {
  public async signIn({ email, password: candidate }: IStaffSignInInput, req: NextRequest) {
    const attempt = await lockoutService.begin(STAFF, email);
    const staff = await staffService.findByEmailForSignIn(email);
    const isPasswordValid = await password.verify(candidate, staff?.passwordHash);
    if (!staff || !attempt.allowed || !isPasswordValid || staff.status !== StaffStatus.Active) {
      return this.signInRefused(email, staff, attempt, req);
    }

    // Only the code completes a sign-in, so only the code clears the count.
    await lockoutService.release(attempt);
    const isSetUp = staff.mfa?.enabled ?? false;
    await authService.audit(STAFF, isSetUp ? AuditAction.SignInMfaRequired : AuditAction.StaffMfaSetupRequired, AuditOutcome.Success, {
      targetId: staff.id,
    });
    const response = utils.customResponse({
      status: 200,
      message: isSetUp ? MessageResponse.MfaRequired : MessageResponse.MfaSetupRequired,
      description: isSetUp
        ? "Enter the code from your authenticator app to continue."
        : "Set up two-factor sign-in to continue. Staff accounts can't be used without it.",
      data: null,
    });
    await auth.setPendingSignIn(
      response,
      isSetUp ? PendingSignInKind.StaffMfa : PendingSignInKind.StaffMfaSetup,
      staff.id,
      staff.securityVersion,
    );
    return response;
  }

  public async verifyMfa({ code }: IMfaCodeInput, pending: PendingSignIn, req: NextRequest) {
    const staff = await staffService.findActiveById(pending.subjectId);
    if (!staff) return auth.pendingSignInOver(PendingSignInKind.StaffMfa);

    const attempt = await lockoutService.begin(STAFF, staff.email);
    const used = attempt.allowed ? await mfaService.useCode(STAFF, staff.id, code) : null;
    if (!used) {
      await authService.audit(STAFF, AuditAction.MfaFailure, AuditOutcome.Failure, {
        targetId: staff.id,
        reason: attempt.allowed ? "wrong_code" : "locked",
      });
      await authService.attemptFailed(STAFF, attempt, staff.email, staff, req);
      return this.error(400, MFA_FAILURE_MESSAGE);
    }
    if (!(await pendingSignInService.consume(pending.tokenId))) {
      return auth.pendingSignInOver(PendingSignInKind.StaffMfa);
    }
    if (used.method === MfaMethod.RecoveryCode) {
      await authService.audit(STAFF, AuditAction.RecoveryCodeUsed, AuditOutcome.Success, {
        targetId: staff.id,
        details: { recoveryCodesLeft: used.recoveryCodesLeft },
      });
    }
    return this.completeSignIn(staff, req, PendingSignInKind.StaffMfa, null);
  }

  // A new key each time the setup page asks; the last one counts.
  public async startMfaSetup(pending: PendingSignIn) {
    const staff = await staffService.findActiveById(pending.subjectId);
    const setup = staff ? await mfaService.startSetup(STAFF, staff.id, `${staff.email} (staff)`) : null;
    if (!staff || !setup) return auth.pendingSignInOver(PendingSignInKind.StaffMfaSetup);
    await authService.audit(STAFF, AuditAction.MfaSetupStarted, AuditOutcome.Success, { targetId: staff.id });
    const data: IMfaSetupDto = { ...setup, expiresInSeconds: config.mfa.staffSetupSeconds };
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Scan the QR code, then enter the code your app shows.",
      data,
    });
  }

  public async confirmMfaSetup({ code }: IMfaCodeInput, pending: PendingSignIn, req: NextRequest) {
    const staff = await staffService.findActiveById(pending.subjectId);
    if (!staff) return auth.pendingSignInOver(PendingSignInKind.StaffMfaSetup);
    const recoveryCodes = await mfaService.confirmSetup(STAFF, staff.id, code);
    if (!recoveryCodes) {
      await authService.audit(STAFF, AuditAction.MfaFailure, AuditOutcome.Failure, { targetId: staff.id, reason: "setup_not_confirmed" });
      return this.error(400, "That code didn't work. Enter the newest code from your app, or start again.");
    }
    // confirmSetup succeeds once per account, so it decides who wins; the
    // token is only tidied up here, and the recovery codes are never lost.
    await pendingSignInService.consume(pending.tokenId);
    await authService.audit(STAFF, AuditAction.MfaEnabled, AuditOutcome.Success, { targetId: staff.id });
    return this.completeSignIn(staff, req, PendingSignInKind.StaffMfaSetup, recoveryCodes);
  }

  public async me(session: StaffSession) {
    const can = (permission: Permission) => staffService.can(session.role, permission);
    const data: IStaffProfileDto = {
      name: session.name,
      role: session.role,
      reviewsCheckDeposits: can(Permission.CheckDepositsReview),
      tools: {
        members: can(Permission.MembersRead),
        checkDeposits: can(Permission.CheckDepositsReview),
        holds: can(Permission.HoldsManage),
        lock: can(Permission.MembersLock),
        revokeSessions: can(Permission.MemberSessionsRevoke),
        reversals: can(Permission.ReversalsRequest),
        approveReversals: can(Permission.ReversalsApprove),
        disputes: can(Permission.DisputesResolve),
        audit: can(Permission.AuditReadOwn) || can(Permission.AuditReadAll),
        cash: can(Permission.CashPost),
        approveCash: can(Permission.CashApprove),
        pastActivity: can(Permission.PastActivityPost),
        deleteMember: can(Permission.MembersDelete),
      },
    };
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Profile found.", data });
  }

  public async signOut(req: NextRequest) {
    const current = await auth.sessionForSignOut(req, STAFF);
    if (current) {
      await sessionService.revoke(current.sessionId, SessionRevokedReason.SignOut);
      await authService.audit(STAFF, AuditAction.SignOut, AuditOutcome.Success, {
        actorId: current.subjectId,
        role: current.role,
        targetId: current.subjectId,
        sessionId: current.sessionId,
      });
    }
    const response = utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Signed out.", data: null });
    auth.clearSessionCookies(response, STAFF);
    return response;
  }

  // The same rotation and reuse detection as members (§5.1).
  public async refresh(req: NextRequest) {
    const presented = req.cookies.get(cookies.name(CookieName.StaffRefresh))?.value;
    if (!presented || presented.length > 128) return this.refreshRefused();

    const result = await sessionService.rotate(presented, STAFF);
    if (!("session" in result)) {
      // Another tab refreshed a moment ago: nothing is revoked or cleared.
      if (result.outcome === RefreshOutcome.Grace) return this.error(401, "Please sign in to continue.");
      await authService.audit(STAFF, AuditAction.RefreshFailure, AuditOutcome.Failure, { reason: "unknown_token" });
      return this.refreshRefused();
    }

    const { session } = result;
    const staffId = String(session.subjectId);
    const staff = await staffService.findActiveById(staffId);
    const who = { actorId: staffId, role: staff?.role, targetId: staffId, sessionId: session.id };
    if (result.outcome !== RefreshOutcome.Rotated) {
      const isReuse = result.outcome === RefreshOutcome.Reused;
      if (isReuse) logger.warn("Staff refresh token reuse detected; session family revoked", { sessionId: session.id });
      await authService.audit(STAFF, isReuse ? AuditAction.RefreshReuseDetected : AuditAction.SessionExpired, AuditOutcome.Failure, who);
      return this.refreshRefused();
    }
    if (!staff) {
      await sessionService.revoke(session.id, SessionRevokedReason.SignOut);
      return this.refreshRefused();
    }
    await authService.audit(STAFF, AuditAction.RefreshSuccess, AuditOutcome.Success, who);
    const response = utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Session refreshed.", data: null });
    await auth.setSessionCookies(response, STAFF, {
      subjectId: staff.id,
      sessionId: session.id,
      role: staff.role,
      refreshToken: result.refreshToken,
    });
    return response;
  }

  // The only place a staff session starts, always after a code.
  private async completeSignIn(staff: StaffDocument, req: NextRequest, kind: PendingSignInKind, recoveryCodes: string[] | null) {
    const { session, refreshToken } = await sessionService.create({
      subjectType: STAFF,
      subjectId: staff.id,
      deviceIdHash: null,
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 512),
      ip: utils.clientAddress(req),
      absoluteLifetimeMs: config.session.staff.absoluteLifetimeMs,
      mfaVerifiedAt: new Date(),
    });
    await lockoutService.clear(STAFF, staff.email);
    await staffService.recordSignIn(staff.id);
    await authService.audit(STAFF, AuditAction.SignInSuccess, AuditOutcome.Success, {
      actorId: staff.id,
      role: staff.role,
      targetId: staff.id,
      sessionId: session.id,
    });
    if (await staffService.ensurePublicId(staff.id)) {
      await authService.audit(STAFF, AuditAction.StaffPublicIdIssued, AuditOutcome.Success, { actorId: staff.id, role: staff.role, targetId: staff.id, sessionId: session.id });
    }
    const response = utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Signed in.",
      data: recoveryCodes ? { recoveryCodes } : null,
    });
    await auth.setSessionCookies(response, STAFF, { subjectId: staff.id, sessionId: session.id, role: staff.role, refreshToken });
    auth.clearPendingSignIn(response, kind);
    return response;
  }

  private async signInRefused(email: string, staff: StaffDocument | null, attempt: SignInAttempt, req: NextRequest) {
    await authService.audit(STAFF, AuditAction.SignInFailure, AuditOutcome.Failure, {
      targetId: staff?.id ?? null,
      ...(!attempt.allowed && { reason: "locked" }),
      // Without a target the record still says it was the staff sign-in.
      details: { ...authService.emailDetails(email), area: "staff" },
    });
    await authService.attemptFailed(STAFF, attempt, email, staff, req);
    return this.error(401, SIGN_IN_FAILURE_MESSAGE);
  }

  private refreshRefused() {
    const response = this.error(401, "Please sign in to continue.");
    auth.clearSessionCookies(response, STAFF);
    return response;
  }

  private error(status: number, description: string) {
    return utils.customResponse({ status, message: MessageResponse.Error, description, data: null });
  }
}

export const staffController = new StaffController();
