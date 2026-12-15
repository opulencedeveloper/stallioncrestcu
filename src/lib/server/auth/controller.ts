import { NextRequest } from "next/server";
import config from "../config";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { MemberStatus } from "../member/enum";
import { IEmailVerification, MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { RefreshOutcome, SessionRevokedReason, SessionSubjectType } from "../session/enum";
import { sessionService } from "../session/service";
import { utils } from "../utils";
import { auth } from "../utils/auth";
import { cookies } from "../utils/cookies";
import { email } from "../utils/email";
import { CookieName, MessageResponse } from "../utils/enum";
import { logger } from "../utils/logger";
import { password } from "../utils/password";
import {
  RESEND_MESSAGE,
  SIGN_IN_FAILURE_MESSAGE,
  SIGN_UP_SENT_MESSAGE,
  VERIFY_FAILURE_MESSAGE,
} from "./constant";
import { IResendCodeInput, ISignInInput, ISignUpInput, IVerifyEmailInput } from "./interface";

const DUPLICATE_KEY = 11000;

class AuthController {
  // Membership application (fake data). The answer is the same whether or
  // not the email already has a membership (architecture.md §5.3); what
  // differs is only what lands in this browser's demo inbox.
  public async signUp(input: ISignUpInput, req: NextRequest) {
    const inbox = auth.inboxFor(req);
    const existing = await memberService.findByEmailWithVerification(input.email);
    // Always hashed, so an existing email answers as slowly as a new one.
    const passwordHash = await password.hash(input.password);
    const details = this.applicationDetails(input, passwordHash);

    if (existing && existing.status !== MemberStatus.PendingVerification) {
      await email.sendExistingMembershipNotice(input.email, inbox.hash);
      await this.audit(AuditAction.SignUpExistingEmail, AuditOutcome.Failure, { targetId: existing.id });
    } else if (existing) {
      // An abandoned application can be started again, but not more often
      // than a code can be resent; inside the cooldown nothing changes.
      if (this.secondsUntilResend(existing.emailVerification) <= 0) {
        const { code, emailVerification } = this.createEmailVerification(inbox.hash);
        await memberService.restartPending(existing.id, { ...details, emailVerification });
        await email.sendVerificationCode(input.email, code, inbox.hash);
        await this.audit(AuditAction.SignUpRestarted, AuditOutcome.Success, { targetId: existing.id });
      }
    } else {
      const { code, emailVerification } = this.createEmailVerification(inbox.hash);
      try {
        const member = await memberService.createPending({ ...details, emailVerification });
        await email.sendVerificationCode(input.email, code, inbox.hash);
        await this.audit(AuditAction.SignUpStarted, AuditOutcome.Success, { targetId: member.id });
      } catch (error) {
        // Two applications for one new email at once: the other one won,
        // and this one answers the same way.
        if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
      }
    }

    const response = utils.customResponse({
      status: 201,
      message: MessageResponse.Success,
      description: SIGN_UP_SENT_MESSAGE,
      data: { email: input.email, resendAvailableInSeconds: config.otp.resendCooldownSeconds },
    });
    auth.setInboxCookie(response, inbox.value);
    return response;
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

    const verified = await memberService.markVerified(member.id);
    if (!verified) return this.error(400, VERIFY_FAILURE_MESSAGE);
    await this.audit(AuditAction.VerifyEmailSuccess, AuditOutcome.Success, { targetId: member.id });
    return this.signedInResponse(verified, req, redirectTo, "Email verified. Welcome to Stallion Crest (demo).");
  }

  // Always the same answer. A new code goes only to the demo inbox of the
  // browser that started the application, never to the one asking, so a
  // stranger can't resend themselves someone else's code.
  public async resendCode({ email: memberEmail }: IResendCodeInput) {
    const member = await memberService.findByEmailWithVerification(memberEmail);
    const pending = member?.status === MemberStatus.PendingVerification ? member.emailVerification : null;
    if (member && pending && this.secondsUntilResend(pending) <= 0) {
      const { code, emailVerification } = this.createEmailVerification(pending.inboxTokenHash);
      await memberService.setEmailVerification(member.id, emailVerification);
      await email.sendVerificationCode(member.email, code, pending.inboxTokenHash);
      await this.audit(AuditAction.VerifyEmailCodeResent, AuditOutcome.Success, { targetId: member.id });
    }
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: RESEND_MESSAGE,
      data: { resendAvailableInSeconds: config.otp.resendCooldownSeconds },
    });
  }

  public async signIn({ email: memberEmail, password: candidate, redirectTo }: ISignInInput, req: NextRequest) {
    const member = await memberService.findByEmailForSignIn(memberEmail);
    // A full argon2 verify runs even for an unknown email (dummy hash), and
    // every failure gets the same message and status (§5.4).
    const isPasswordValid = await password.verify(candidate, member?.passwordHash);
    const canSignIn =
      member && isPasswordValid && [MemberStatus.Active, MemberStatus.PendingVerification].includes(member.status);

    if (!member || !canSignIn) {
      await this.audit(AuditAction.SignInFailure, AuditOutcome.Failure, {
        targetId: member?.id ?? null,
        details: { emailHash: utils.sha256(memberEmail).slice(0, 16) },
      });
      return this.error(401, SIGN_IN_FAILURE_MESSAGE);
    }

    // Only reached with the right password: the application isn't verified
    // yet, so a code goes to this browser's demo inbox (unless one was sent
    // within the cooldown, which is still valid).
    if (member.status === MemberStatus.PendingVerification) {
      const inbox = auth.inboxFor(req);
      let resendAvailableInSeconds = this.secondsUntilResend(member.emailVerification);
      if (resendAvailableInSeconds <= 0) {
        const { code, emailVerification } = this.createEmailVerification(inbox.hash);
        await memberService.setEmailVerification(member.id, emailVerification);
        await email.sendVerificationCode(member.email, code, inbox.hash);
        resendAvailableInSeconds = config.otp.resendCooldownSeconds;
      }
      await this.audit(AuditAction.SignInUnverified, AuditOutcome.Success, { targetId: member.id });
      const response = utils.customResponse({
        status: 200,
        message: MessageResponse.VerifyEmail,
        description: "Verify your email to continue. Your code is in the demo inbox.",
        data: { email: member.email, resendAvailableInSeconds },
      });
      auth.setInboxCookie(response, inbox.value);
      return response;
    }

    await memberService.recordSignIn(member.id);
    return this.signedInResponse(member, req, redirectTo, "Signed in.");
  }

  // Works with an expired access token too, so a stale session can always
  // be ended. The cookies are cleared whatever happens.
  public async signOut(req: NextRequest) {
    const current = await auth.sessionIdForSignOut(req);
    if (current) {
      await sessionService.revoke(current.sessionId, SessionRevokedReason.SignOut);
      await this.audit(AuditAction.SignOut, AuditOutcome.Success, {
        actorId: current.memberId,
        targetId: current.memberId,
        sessionId: current.sessionId,
      });
    }
    const response = utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Signed out.", data: null });
    auth.clearMemberSessionCookies(response);
    return response;
  }

  // Rotates the refresh token (architecture.md §5.1).
  public async refresh(req: NextRequest) {
    const presented = req.cookies.get(cookies.name(CookieName.MemberRefresh))?.value;
    // Nothing to refresh with. Any access cookie left over is cleared too:
    // if its session is over, the proxy (which checks only the signature)
    // would keep sending the visitor from sign-in back to member home.
    if (!presented || presented.length > 128) return this.refreshRefused();

    const result = await sessionService.rotate(presented);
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
        await auth.setMemberSessionCookies(response, { memberId: member.id, sessionId: session.id, refreshToken });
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
    auth.clearMemberSessionCookies(response);
    return response;
  }

  private async signedInResponse(member: MemberDocument, req: NextRequest, redirectTo: string | undefined, description: string) {
    const response = utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description,
      data: { redirectTo: utils.getSafeRedirectPath(redirectTo, config.app.afterSignInPath) },
    });
    const { session, refreshToken } = await sessionService.create({
      subjectType: SessionSubjectType.Member,
      subjectId: member.id,
      deviceIdHash: auth.deviceIdHash(req, response),
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 512),
      ip: utils.clientAddress(req),
      absoluteLifetimeMs: config.session.member.absoluteLifetimeMs,
    });
    await auth.setMemberSessionCookies(response, { memberId: member.id, sessionId: session.id, refreshToken });
    await this.audit(AuditAction.SignInSuccess, AuditOutcome.Success, {
      actorId: member.id,
      targetId: member.id,
      sessionId: session.id,
    });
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
    };
  }

  private createEmailVerification(inboxTokenHash: string | null) {
    const code = auth.generateOtp();
    const now = Date.now();
    const emailVerification: IEmailVerification = {
      codeHash: auth.hashOtp(code),
      expiresAt: new Date(now + config.otp.expiresInSeconds * 1000),
      sentAt: new Date(now),
      attempts: 0,
      inboxTokenHash,
    };
    return { code, emailVerification };
  }

  private secondsUntilResend(verification: IEmailVerification | null | undefined) {
    if (!verification) return 0;
    const elapsedSeconds = (Date.now() - verification.sentAt.getTime()) / 1000;
    return Math.max(0, Math.ceil(config.otp.resendCooldownSeconds - elapsedSeconds));
  }

  private error(status: number, description: string) {
    return utils.customResponse({ status, message: MessageResponse.Error, description, data: null });
  }

  private audit(
    action: AuditAction,
    outcome: AuditOutcome,
    opts: {
      actorId?: string | null;
      targetId?: string | null;
      sessionId?: string | null;
      reason?: string;
      details?: Record<string, unknown>;
    } = {},
  ) {
    return auditService.record({
      actor: opts.actorId
        ? { type: AuditActorType.Member, id: opts.actorId, role: "member" }
        : { type: AuditActorType.Anonymous },
      action,
      outcome,
      target: opts.targetId ? { type: AuditTargetType.Member, id: opts.targetId } : null,
      sessionId: opts.sessionId ?? null,
      reason: opts.reason ?? null,
      details: opts.details ?? null,
    });
  }
}

export const authController = new AuthController();
