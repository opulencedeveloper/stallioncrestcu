import { ClientSession } from "mongoose";
import { NextRequest } from "next/server";
import { accountService } from "../account/service";
import { cardService } from "../card/service";
import config from "../config";
import { AuditAction, AuditOutcome } from "../audit/enum";
import { deviceService } from "../device/service";
import { emailService } from "../email/service";
import { SignInAttempt } from "../lockout/interface";
import { onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { lockoutService } from "../lockout/service";
import { MemberStatus } from "../member/enum";
import { IEmailVerification, MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { MfaMethod } from "../mfa/enum";
import { mfaService } from "../mfa/service";
import { NotificationKind } from "../notification/enum";
import { PendingSignInKind } from "../pending-sign-in/enum";
import { pendingSignInService } from "../pending-sign-in/service";
import { RefreshOutcome, SessionRevokedReason, SessionSubjectType } from "../session/enum";
import { sessionService } from "../session/service";
import { utils } from "../utils";
import { auth, MEMBER_ROLE, PendingSignIn } from "../utils/auth";
import { cookies } from "../utils/cookies";
import { CookieName, MessageResponse, RateLimitBucket } from "../utils/enum";
import { logger } from "../utils/logger";
import { password } from "../utils/password";
import { rateLimiter } from "../utils/rate-limiter";
import {
  EMAIL_NOT_SENT_MESSAGE,
  FORGOT_PASSWORD_MESSAGE,
  MFA_FAILURE_MESSAGE,
  NOT_OPENED_MESSAGE,
  RESEND_MESSAGE,
  RESET_FAILURE_MESSAGE,
  SIGN_IN_FAILURE_MESSAGE,
  SIGN_UP_SENT_MESSAGE,
  VERIFY_FAILURE_MESSAGE,
} from "./constant";
import {
  IForgotPasswordInput,
  IMfaSignInInput,
  IResendCodeInput,
  IResetPasswordInput,
  ISignInInput,
  ISignUpInput,
  IVerifyEmailInput,
} from "./interface";
import { authService } from "./service";

const DUPLICATE_KEY = 11000;
const MEMBER = SessionSubjectType.Member;

interface CompleteSignInOptions {
  redirectTo: string | undefined;
  description: string;
  // The account's securityVersion when the password was checked (D28).
  securityVersion: number;
  isMfaVerified?: boolean;
  // The browser that verified the email is the member's own: it becomes
  // known without an alert.
  isEmailVerification?: boolean;
}

class AuthController {
  // Membership application (D95). The answer is the same whether or
  // not the email already has a membership (architecture.md §5.3); what
  // differs is only what lands in that address's mailbox. Both send one
  // email and wait for it, no more often than once a minute, so neither the
  // time taken nor a failure shows which it was (D48).
  public async signUp(input: ISignUpInput) {
    let isEmailSent = true;
    const existing = await memberService.findByEmailWithVerification(input.email);
    // Always hashed, so an existing email answers as slowly as a new one.
    const passwordHash = await password.hash(input.password);
    const details = this.applicationDetails(input, passwordHash);

    if (existing && existing.status !== MemberStatus.PendingVerification) {
      if (await memberService.claimExistingNotice(existing.id)) {
        isEmailSent = await emailService.sendExistingMembershipNotice(existing.email);
        if (!isEmailSent) await memberService.existingNoticeNotSent(existing.id);
      }
      await this.audit(AuditAction.SignUpExistingEmail, AuditOutcome.Failure, { targetId: existing.id });
    } else if (existing) {
      // An abandoned application can be started again, but not more often
      // than a code can be resent; inside the cooldown nothing changes.
      if (this.secondsUntilResend(existing.emailVerification) <= 0) {
        const { code, emailVerification } = this.createEmailVerification();
        await memberService.restartPending(existing.id, { ...details, emailVerification });
        isEmailSent = await this.sendVerificationCode(existing, code, emailVerification);
        await this.audit(AuditAction.SignUpRestarted, AuditOutcome.Success, { targetId: existing.id });
      }
    } else {
      const { code, emailVerification } = this.createEmailVerification();
      try {
        const member = await memberService.createPending({ ...details, emailVerification });
        isEmailSent = await this.sendVerificationCode(member, code, emailVerification);
        await this.audit(AuditAction.SignUpStarted, AuditOutcome.Success, { targetId: member.id });
      } catch (error) {
        // Two applications for one new email at once: the other one won,
        // and this one answers the same way.
        if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
      }
    }

    return utils.customResponse({
      status: 201,
      message: MessageResponse.Success,
      description: isEmailSent ? SIGN_UP_SENT_MESSAGE : EMAIL_NOT_SENT_MESSAGE,
      data: { email: input.email, isEmailSent, resendAvailableInSeconds: isEmailSent ? config.otp.resendCooldownSeconds : 0 },
    });
  }

  public async verifyEmail({ email: memberEmail, code, redirectTo }: IVerifyEmailInput, req: NextRequest) {
    const member = await memberService.findByEmailWithVerification(memberEmail);
    const verification = member?.emailVerification;

    // One message for "no such application", "already verified", "expired"
    // and "wrong code", so this can't be used to probe which emails exist.
    if (!member || member.status !== MemberStatus.PendingVerification || !verification) {
      await this.audit(AuditAction.VerifyEmailFailure, AuditOutcome.Failure, { reason: "no_pending_application" });
      return this.error(400, VERIFY_FAILURE_MESSAGE);
    }
    if (verification.expiresAt.getTime() <= Date.now()) {
      await this.audit(AuditAction.VerifyEmailFailure, AuditOutcome.Failure, { targetId: member.id, reason: "expired" });
      return this.error(400, VERIFY_FAILURE_MESSAGE);
    }
    if (!(await memberService.consumeVerificationAttempt(member.id))) {
      await this.audit(AuditAction.VerifyEmailFailure, AuditOutcome.Failure, { targetId: member.id, reason: "attempts_used" });
      return this.error(429, "Too many incorrect attempts. Request a new code.");
    }
    if (!auth.isValidOtp(code, verification.codeHash)) {
      await this.audit(AuditAction.VerifyEmailFailure, AuditOutcome.Failure, { targetId: member.id, reason: "wrong_code" });
      return this.error(400, VERIFY_FAILURE_MESSAGE);
    }

    // Verified, both accounts and their opening deposits: all or nothing,
    // and once, however often the code is sent at the same moment (D34).
    // Before any of it: the identity check, and one membership per number
    // (D96). Either one deletes the application instead, in the same
    // transaction, with the reason in the audit record only.
    const verified = await ledgerService.transaction(async (session) => {
      const refusal = await memberService.refusalToOpen(member.id, session);
      if (refusal) {
        if (!(await memberService.deletePending(member.id, session))) return null;
        await this.audit(AuditAction.MembershipDeclined, AuditOutcome.Failure, { targetId: member.id, reason: refusal }, session);
        return "declined" as const;
      }
      const active = await onDuplicateRetry("This number got its membership at the same moment", () => memberService.markVerified(member.id, session));
      if (!active) return null;
      await accountService.open(active.id, config.accounts.openingDeposits.member, session);
      await this.audit(AuditAction.VerifyEmailSuccess, AuditOutcome.Success, { targetId: active.id }, session);
      return active;
    });
    if (!verified) return this.error(400, VERIFY_FAILURE_MESSAGE);
    if (verified === "declined") return utils.customResponse({ status: 422, message: MessageResponse.NotOpened, description: NOT_OPENED_MESSAGE, data: null });
    return this.completeSignIn(verified, req, {
      redirectTo,
      description: `Email verified. Welcome to ${config.app.shortName}.`,
      securityVersion: verified.securityVersion,
      isEmailVerification: true,
    });
  }

  // Always the same answer, before anything is sent. A new code goes only to
  // the address of the application, whoever asks.
  public async resendCode({ email: memberEmail }: IResendCodeInput) {
    await utils.afterResponse(() => this.sendNewCode(memberEmail));
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: RESEND_MESSAGE,
      data: { resendAvailableInSeconds: config.otp.resendCooldownSeconds },
    });
  }

  private async sendNewCode(memberEmail: string) {
    const member = await memberService.findByEmailWithVerification(memberEmail);
    const pending = member?.status === MemberStatus.PendingVerification ? member.emailVerification : null;
    if (member && pending && this.secondsUntilResend(pending) <= 0) {
      const { code, emailVerification } = this.createEmailVerification();
      await memberService.setEmailVerification(member.id, emailVerification);
      await this.sendVerificationCode(member, code, emailVerification);
      await this.audit(AuditAction.VerifyEmailCodeResent, AuditOutcome.Success, { targetId: member.id });
    }
  }

  // Every refusal (locked, wrong password, unknown email) does the same work
  // and gives the same answer (§5.4): one counted try, one lookup, one full
  // argon2 verify (a dummy hash for an unknown email), one audit record.
  public async signIn({ email: memberEmail, password: candidate, redirectTo }: ISignInInput, req: NextRequest) {
    const attempt = await lockoutService.begin(MEMBER, memberEmail);
    const member = await memberService.findByEmailForSignIn(memberEmail);
    const isPasswordValid = await password.verify(candidate, member?.passwordHash);
    const canSignIn =
      attempt.allowed &&
      member &&
      isPasswordValid &&
      [MemberStatus.Active, MemberStatus.PendingVerification].includes(member.status);

    if (!member || !canSignIn) return this.signInRefused(memberEmail, member, attempt, req);

    // Only reached with the right password: the application isn't verified
    // yet, so a new code goes to its address (unless one was sent within
    // the cooldown, which is still valid).
    if (member.status === MemberStatus.PendingVerification) {
      await lockoutService.release(attempt);
      let resendAvailableInSeconds = this.secondsUntilResend(member.emailVerification);
      let isEmailSent = true;
      if (resendAvailableInSeconds <= 0) {
        const { code, emailVerification } = this.createEmailVerification();
        await memberService.setEmailVerification(member.id, emailVerification);
        isEmailSent = await this.sendVerificationCode(member, code, emailVerification);
        resendAvailableInSeconds = isEmailSent ? config.otp.resendCooldownSeconds : 0;
      }
      await this.audit(AuditAction.SignInUnverified, AuditOutcome.Success, { targetId: member.id });
      return utils.customResponse({
        status: 200,
        message: MessageResponse.VerifyEmail,
        description: isEmailSent ? "Verify your email to continue. We sent you a 6-digit code." : EMAIL_NOT_SENT_MESSAGE,
        data: { email: member.email, isEmailSent, resendAvailableInSeconds },
      });
    }

    // The right password alone gives the try back but clears nothing, so
    // knowing the password never buys more guesses at the code (D27).
    if (member.mfa?.enabled) {
      await lockoutService.release(attempt);
      await this.audit(AuditAction.SignInMfaRequired, AuditOutcome.Success, { targetId: member.id });
      const response = utils.customResponse({
        status: 200,
        message: MessageResponse.MfaRequired,
        description: "Enter the code from your authenticator app to continue.",
        data: { redirectTo: utils.getSafeRedirectPath(redirectTo, config.app.afterSignInPath) },
      });
      await auth.setPendingSignIn(response, PendingSignInKind.MemberMfa, member.id, member.securityVersion);
      return response;
    }

    return this.completeSignIn(member, req, {
      redirectTo,
      description: "Signed in.",
      securityVersion: member.securityVersion,
    });
  }

  // The second step of a sign-in: a 6-digit code or a recovery code. Wrong
  // codes count toward the same lock as wrong passwords.
  public async verifyMfa({ code, redirectTo }: IMfaSignInInput, pending: PendingSignIn, req: NextRequest) {
    const member = await memberService.findActiveById(pending.subjectId);
    if (!member || member.securityVersion !== pending.securityVersion) {
      return auth.pendingSignInOver(PendingSignInKind.MemberMfa);
    }

    const attempt = await lockoutService.begin(MEMBER, member.email);
    const used = attempt.allowed ? await mfaService.useCode(MEMBER, member.id, code) : null;
    if (!used) {
      await this.audit(AuditAction.MfaFailure, AuditOutcome.Failure, {
        targetId: member.id,
        reason: attempt.allowed ? "wrong_code" : "locked",
      });
      await authService.attemptFailed(MEMBER, attempt, member.email, member, req);
      return this.error(400, MFA_FAILURE_MESSAGE);
    }
    // Single use: a second request with the same token stops here.
    if (!(await pendingSignInService.consume(pending.tokenId))) {
      return auth.pendingSignInOver(PendingSignInKind.MemberMfa);
    }
    if (used.method === MfaMethod.RecoveryCode) {
      await this.audit(AuditAction.RecoveryCodeUsed, AuditOutcome.Success, {
        targetId: member.id,
        details: { recoveryCodesLeft: used.recoveryCodesLeft },
      });
      await authService.alertMember(member, NotificationKind.RecoveryCodeUsed, req, {
        recoveryCodesLeft: used.recoveryCodesLeft,
      });
    }
    const response = await this.completeSignIn(member, req, {
      redirectTo,
      description: "Signed in.",
      securityVersion: pending.securityVersion,
      isMfaVerified: true,
    });
    auth.clearPendingSignIn(response, PendingSignInKind.MemberMfa);
    return response;
  }

  // Always the same answer, status and time (§5.5), before the code goes to
  // the member's own address. Whether there is one, and whether sending it
  // worked, shows only in email_outbox (D48).
  public async forgotPassword({ email: memberEmail }: IForgotPasswordInput) {
    await utils.afterResponse(() => this.sendResetCode(memberEmail));
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: FORGOT_PASSWORD_MESSAGE,
      data: { resendAvailableInSeconds: config.passwordReset.resendCooldownSeconds },
    });
  }

  private async sendResetCode(memberEmail: string) {
    const member = await memberService.findActiveByEmailWithReset(memberEmail);
    const isCoolingDown = this.secondsSince(member?.passwordReset?.sentAt) < config.passwordReset.resendCooldownSeconds;
    await this.audit(AuditAction.PasswordResetRequested, member ? AuditOutcome.Success : AuditOutcome.Failure, {
      targetId: member?.id ?? null,
      ...(!member && { reason: "no_active_member" }),
      ...(isCoolingDown && { reason: "cooldown" }),
      details: authService.emailDetails(memberEmail),
    });
    if (!member || isCoolingDown) return;

    const code = auth.generateOtp();
    const now = Date.now();
    await memberService.setPasswordReset(member.id, {
      codeHash: auth.hashOtp(code),
      expiresAt: new Date(now + config.passwordReset.expiresInSeconds * 1000),
      sentAt: new Date(now),
      attempts: 0,
    });
    await emailService.sendPasswordResetCode(member.email, code);
  }

  // One message for every refusal: wrong, expired or used-up code, unknown
  // or unverified email. The new password is hashed first in every case, so
  // they also take the same time.
  public async resetPassword({ email: memberEmail, code, password: newPassword }: IResetPasswordInput, req: NextRequest) {
    const passwordHash = await password.hash(newPassword);
    const member = await memberService.findActiveByEmailWithReset(memberEmail);
    const reset = member?.passwordReset;
    let reason: string | null = null;
    if (!member || !reset) reason = "no_reset_waiting";
    else if (reset.expiresAt.getTime() <= Date.now()) reason = "expired";
    else if (!(await memberService.consumeResetAttempt(member.id, reset.codeHash))) reason = "attempts_used";
    else if (!auth.isValidOtp(code, reset.codeHash)) reason = "wrong_code";
    else if (!(await memberService.resetPassword(member.id, reset.codeHash, passwordHash))) reason = "already_used";

    if (reason || !member) {
      await this.audit(AuditAction.PasswordResetFailure, AuditOutcome.Failure, {
        targetId: member?.id ?? null,
        reason: reason ?? undefined,
        details: authService.emailDetails(memberEmail),
      });
      return this.error(400, RESET_FAILURE_MESSAGE);
    }

    // Whoever knew the old password is out: every session, every
    // half-finished sign-in, every known browser but this one (if it was
    // known; a reset doesn't make it so). The owner is let back in: no lock, and a fresh
    // count of sign-in requests for this email (D27).
    const sessionsEnded = await sessionService.revokeAll(MEMBER, member.id, SessionRevokedReason.PasswordReset);
    await pendingSignInService.dropAll(member.id);
    const devicesForgotten = await authService.forgetOtherDevices(member.id, auth.existingDeviceIdHash(req));
    await lockoutService.clear(MEMBER, member.email);
    await rateLimiter.resetAccount(RateLimitBucket.SignInAccount, member.email);
    await this.audit(AuditAction.PasswordResetDone, AuditOutcome.Success, {
      targetId: member.id,
      details: { sessionsEnded, devicesForgotten },
    });
    await authService.alertMember(member, NotificationKind.PasswordChanged, req);

    const response = utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Your password was changed. Sign in with the new one.",
      data: null,
    });
    // This browser's cookies go too if they were for this member, so the
    // page guard doesn't send it to a home page it can no longer open.
    const current = await auth.sessionForSignOut(req, MEMBER);
    if (current?.subjectId === member.id) auth.clearSessionCookies(response, MEMBER);
    return response;
  }

  // Works with an expired access token too, so a stale session can always
  // be ended. The cookies are cleared whatever happens.
  public async signOut(req: NextRequest) {
    const current = await auth.sessionForSignOut(req, MEMBER);
    if (current) {
      await sessionService.revoke(current.sessionId, SessionRevokedReason.SignOut);
      await this.audit(AuditAction.SignOut, AuditOutcome.Success, {
        actorId: current.subjectId,
        targetId: current.subjectId,
        sessionId: current.sessionId,
      });
    }
    const response = utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Signed out.", data: null });
    auth.clearSessionCookies(response, MEMBER);
    return response;
  }

  // Rotates the refresh token (architecture.md §5.1).
  public async refresh(req: NextRequest) {
    const presented = req.cookies.get(cookies.name(CookieName.MemberRefresh))?.value;
    // Nothing to refresh with. Any access cookie left over is cleared too:
    // if its session is over, the proxy (which checks only the signature)
    // would keep sending the visitor from sign-in back to member home.
    if (!presented || presented.length > 128) return this.refreshRefused();

    const result = await sessionService.rotate(presented, MEMBER);
    switch (result.outcome) {
      case RefreshOutcome.Rotated: {
        const { session, refreshToken } = result;
        const member = await memberService.findById(String(session.subjectId));
        if (!member || member.status !== MemberStatus.Active) {
          await sessionService.revoke(session.id, SessionRevokedReason.SignOut);
          return this.refreshRefused();
        }
        await this.audit(AuditAction.RefreshSuccess, AuditOutcome.Success, {
          actorId: member.id,
          targetId: member.id,
          sessionId: session.id,
        });
        const response = utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Session refreshed.", data: null });
        await auth.setSessionCookies(response, MEMBER, { subjectId: member.id, sessionId: session.id, role: MEMBER_ROLE, refreshToken });
        return response;
      }
      case RefreshOutcome.Grace:
        // Another tab refreshed a moment ago; its new cookies are already in
        // this browser. Nothing is revoked or cleared.
        return this.error(401, "Please sign in to continue.");
      case RefreshOutcome.Reused:
        logger.warn("Refresh token reuse detected; session family revoked", { sessionId: result.session.id });
        await this.audit(AuditAction.RefreshReuseDetected, AuditOutcome.Failure, {
          actorId: String(result.session.subjectId),
          targetId: String(result.session.subjectId),
          sessionId: result.session.id,
        });
        await authService.forgetDevice(String(result.session.subjectId), result.session.deviceIdHash);
        await this.alertSessionReuse(String(result.session.subjectId), req);
        return this.refreshRefused();
      case RefreshOutcome.Expired:
        await this.audit(AuditAction.SessionExpired, AuditOutcome.Failure, {
          actorId: String(result.session.subjectId),
          targetId: String(result.session.subjectId),
          sessionId: result.session.id,
        });
        return this.refreshRefused();
      default:
        await this.audit(AuditAction.RefreshFailure, AuditOutcome.Failure, { reason: "unknown_token" });
        return this.refreshRefused();
    }
  }

  private refreshRefused() {
    const response = this.error(401, "Please sign in to continue.");
    auth.clearSessionCookies(response, MEMBER);
    return response;
  }

  private async alertSessionReuse(memberId: string, req: NextRequest) {
    const member = await memberService.findById(memberId);
    if (member) await authService.alertMember(member, NotificationKind.SessionReuse, req);
  }

  private async signInRefused(memberEmail: string, member: MemberDocument | null, attempt: SignInAttempt, req: NextRequest) {
    await this.audit(AuditAction.SignInFailure, AuditOutcome.Failure, {
      targetId: member?.id ?? null,
      ...(!attempt.allowed && { reason: "locked" }),
      details: authService.emailDetails(memberEmail),
    });
    await authService.attemptFailed(MEMBER, attempt, memberEmail, member, req);
    return this.error(401, SIGN_IN_FAILURE_MESSAGE);
  }

  // The only place a member session starts: after the password, and the
  // code when two-factor is on.
  private async completeSignIn(member: MemberDocument, req: NextRequest, options: CompleteSignInOptions) {
    const response = utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: options.description,
      data: { redirectTo: utils.getSafeRedirectPath(options.redirectTo, config.app.afterSignInPath) },
    });
    const deviceIdHash = auth.deviceIdHash(req, response);
    const { session, refreshToken } = await sessionService.create({
      subjectType: MEMBER,
      subjectId: member.id,
      deviceIdHash,
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 512),
      ip: utils.clientAddress(req),
      absoluteLifetimeMs: config.session.member.absoluteLifetimeMs,
      mfaVerifiedAt: options.isMfaVerified ? new Date() : null,
    });
    // A password reset that finished while this sign-in was running ended
    // every session it could see; this one came just after (D28).
    if ((await memberService.securityVersion(member.id)) !== options.securityVersion) {
      await sessionService.revoke(session.id, SessionRevokedReason.PasswordReset);
      return this.error(401, SIGN_IN_FAILURE_MESSAGE);
    }

    await lockoutService.clear(MEMBER, member.email);
    if (!options.isEmailVerification) await memberService.recordSignIn(member.id);
    // A member from before Phase 6A gets the id staff pages use (D68).
    if (await memberService.ensurePublicId(member.id)) await this.audit(AuditAction.MemberPublicIdIssued, AuditOutcome.Success, { actorId: member.id, targetId: member.id, sessionId: session.id });
    await auth.setSessionCookies(response, MEMBER, {
      subjectId: member.id,
      sessionId: session.id,
      role: MEMBER_ROLE,
      refreshToken,
    });
    const opts = { actorId: member.id, targetId: member.id, sessionId: session.id };
    await this.audit(AuditAction.SignInSuccess, AuditOutcome.Success, opts);

    const wasKnown = await deviceService.isKnown(member.id, deviceIdHash);
    if (!wasKnown && !options.isEmailVerification) {
      await authService.alertMember(member, NotificationKind.NewDevice, req);
      await this.audit(AuditAction.NewDevice, AuditOutcome.Success, { ...opts, details: { device: session.label } });
    }
    await deviceService.remember(member.id, deviceIdHash, session.label);
    // The member may have locked this browser out (a reset, "sign out other
    // devices") while its sign-in was running: sessions end before browsers
    // are forgotten, so an ended session here means this record came too late.
    if (!(await sessionService.findLive(session.id, MEMBER, member.id))) {
      await authService.forgetDevice(member.id, deviceIdHash);
      return this.error(401, SIGN_IN_FAILURE_MESSAGE);
    }
    // Members verified before accounts existed get them now (D34).
    // Members whose checking existed before cards get theirs now (D56).
    if (!options.isEmailVerification) {
      await accountService.openIfMissing(member.id);
      await cardService.issueIfMissing(member.id);
    }
    return response;
  }

  private applicationDetails(input: ISignUpInput, passwordHash: string) {
    return {
      email: input.email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      dateOfBirth: input.dateOfBirth,
      address: input.address,
      phone: input.phone,
      identity: {
        ssn: input.ssn,
        citizenship: input.citizenship,
        employmentStatus: input.employmentStatus,
        occupation: input.occupation,
        eligibility: input.eligibility,
        acceptTerms: input.acceptTerms,
        acceptElectronicDocuments: input.acceptElectronicDocuments,
      },
    };
  }

  // Says whether the email went out. If not, the next one needn't wait.
  private async sendVerificationCode(member: MemberDocument, code: string, { codeHash }: IEmailVerification) {
    const isEmailSent = await emailService.sendVerificationCode(member.email, code);
    if (!isEmailSent) await memberService.verificationNotSent(member.id, codeHash);
    return isEmailSent;
  }

  private createEmailVerification() {
    const code = auth.generateOtp();
    const now = Date.now();
    const emailVerification: IEmailVerification = {
      codeHash: auth.hashOtp(code),
      expiresAt: new Date(now + config.otp.expiresInSeconds * 1000),
      sentAt: new Date(now),
      attempts: 0,
    };
    return { code, emailVerification };
  }

  private secondsUntilResend(verification: IEmailVerification | null | undefined) {
    if (!verification) return 0;
    return Math.max(0, Math.ceil(config.otp.resendCooldownSeconds - this.secondsSince(verification.sentAt)));
  }

  private secondsSince(date: Date | null | undefined) {
    return date ? (Date.now() - date.getTime()) / 1000 : Infinity;
  }

  private error(status: number, description: string) {
    return utils.customResponse({ status, message: MessageResponse.Error, description, data: null });
  }

  private audit(action: AuditAction, outcome: AuditOutcome, opts: Parameters<typeof authService.audit>[3] = {}, session?: ClientSession) {
    return authService.audit(MEMBER, action, outcome, opts, session);
  }
}

export const authController = new AuthController();
