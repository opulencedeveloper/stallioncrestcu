import { ClientSession } from "mongoose";
import { NextRequest } from "next/server";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { IAuditActor } from "../audit/interface";
import { auditService } from "../audit/service";
import { deviceService } from "../device/service";
import { SignInAttempt } from "../lockout/interface";
import { lockoutService } from "../lockout/service";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { mfaService } from "../mfa/service";
import { NotificationKind } from "../notification/enum";
import { AlertDetails, SecurityAlertKind } from "../notification/interface";
import { notificationService } from "../notification/service";
import { SessionSubjectType } from "../session/enum";
import { utils } from "../utils";
import { MEMBER_ROLE } from "../utils/auth";
import { password } from "../utils/password";

interface AuditOptions {
  // Signed in as this person; otherwise the actor is anonymous.
  actorId?: string | null;
  role?: string;
  targetId?: string | null;
  sessionId?: string | null;
  reason?: string;
  details?: Record<string, unknown>;
}

// Shared by every sign-in and security flow of members and staff: audit
// records, security alerts, and what happens when a failed try locks.
class AuthService {
  public audit(subjectType: SessionSubjectType, action: AuditAction, outcome: AuditOutcome, opts: AuditOptions = {}, session?: ClientSession) {
    const isStaff = subjectType === SessionSubjectType.Staff;
    const actor: IAuditActor = opts.actorId
      ? {
          type: isStaff ? AuditActorType.Staff : AuditActorType.Member,
          id: opts.actorId,
          role: isStaff ? (opts.role ?? null) : MEMBER_ROLE,
        }
      : { type: AuditActorType.Anonymous };
    const record = {
      actor,
      action,
      outcome,
      target: opts.targetId ? { type: isStaff ? AuditTargetType.Staff : AuditTargetType.Member, id: opts.targetId } : null,
      sessionId: opts.sessionId ?? null,
      reason: opts.reason ?? null,
      details: opts.details ?? null,
    };
    return auditService.record(record, session);
  }

  // The password again, and a code when one is asked for (the two-factor
  // settings, and from Phase 5A a card PIN). Wrong tries count toward the
  // sign-in lock (D27), so a borrowed session can't be used to guess either
  // of them. A right try is given back, not a reason to clear. `reason`
  // says why it failed, for the caller's audit record.
  public async confirmMember(memberId: string, candidate: string, code: string | null, req: NextRequest): Promise<{ member: MemberDocument | null; reason: "not_confirmed" | "locked" | null }> {
    const member = await memberService.findActiveWithPassword(memberId);
    // No active member behind the session: nothing to count or audit.
    if (!member) return { member: null, reason: null };
    const attempt = await lockoutService.begin(SessionSubjectType.Member, member.email);
    const isPasswordValid = await password.verify(candidate, member.passwordHash);
    const isAllowed = attempt.allowed && isPasswordValid;
    const isConfirmed = isAllowed && (code === null || (await mfaService.useCode(SessionSubjectType.Member, member.id, code)) !== null);
    if (isConfirmed) {
      await lockoutService.release(attempt);
      return { member, reason: null };
    }
    await this.attemptFailed(SessionSubjectType.Member, attempt, member.email, member, req);
    return { member: null, reason: attempt.allowed ? "not_confirmed" : "locked" };
  }

  // Enough of a hash to link records about one unknown email, never the
  // address itself.
  public emailDetails(email: string) {
    return { emailHash: utils.sha256(email).slice(0, 16) };
  }

  public async alertMember(
    member: { id: string; email: string },
    kind: SecurityAlertKind,
    req: NextRequest,
    extra: Partial<AlertDetails> = {},
  ) {
    const details = { ...this.whereFrom(req), ...extra };
    await notificationService.alertMember(member, kind, details);
  }

  // A browser the member locked out stops being known (D26): it counts as
  // new when it signs in again, and causes an alert.
  // A reset code it may already hold is cancelled after, not before, so a
  // request for one that is still running ends up with a dead code too.
  public async forgetDevice(memberId: string, deviceIdHash: string | null) {
    const forgotten = deviceIdHash ? await deviceService.forget(memberId, deviceIdHash) : 0;
    await memberService.cancelPasswordReset(memberId);
    return forgotten;
  }

  public async forgetOtherDevices(memberId: string, keptDeviceIdHash: string | null) {
    const forgotten = await deviceService.forgetAllExcept(memberId, keptDeviceIdHash);
    await memberService.cancelPasswordReset(memberId);
    return forgotten;
  }

  // Called after every failed try. If it is the one that locks: one audit
  // record for any email, and for a real account one alert. The alert waits
  // until the answer is sent, so a known email isn't slower (D30).
  public async attemptFailed(
    subjectType: SessionSubjectType,
    attempt: SignInAttempt,
    email: string,
    subject: { id: string; email: string } | null,
    req: NextRequest,
  ) {
    if (!attempt.locks) return;
    await this.audit(subjectType, AuditAction.SignInLocked, AuditOutcome.Failure, {
      targetId: subject?.id ?? null,
      details: this.emailDetails(email),
    });
    if (!subject) return;
    await utils.afterResponse(async () => {
      if (subjectType === SessionSubjectType.Member) await this.alertMember(subject, NotificationKind.SignInLocked, req);
      else await notificationService.alertStaff(subject, NotificationKind.SignInLocked, this.whereFrom(req));
    });
  }

  // A browser label and the network prefix, never the full address.
  private whereFrom(req: NextRequest): AlertDetails {
    return {
      deviceLabel: utils.deviceLabel(req.headers.get("user-agent") ?? ""),
      ipPrefix: utils.ipPrefix(utils.clientAddress(req)),
    };
  }
}

export const authService = new AuthService();
