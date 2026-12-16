import { NextRequest } from "next/server";
import { AuditAction, AuditOutcome } from "../audit/enum";
import { CONFIRM_FAILURE_MESSAGE } from "../auth/constant";
import { authService } from "../auth/service";
import config from "../config";
import { lockoutService } from "../lockout/service";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { NotificationKind } from "../notification/enum";
import { SecurityAlertKind } from "../notification/interface";
import { SessionSubjectType } from "../session/enum";
import { utils } from "../utils";
import { MemberSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { password } from "../utils/password";
import { IMfaCodeInput, IMfaSetupDto, IMfaStatusDto, IPasswordAndCodeInput, IPasswordInput } from "./interface";
import { mfaService } from "./service";

const MEMBER = SessionSubjectType.Member;

// A signed-in member's two-factor settings (Security page). Every change
// asks for the password again, so an unlocked laptop isn't enough.
class MfaController {
  public async status(session: MemberSession) {
    const mfa = await mfaService.get(MEMBER, session.memberId);
    const data: IMfaStatusDto = {
      enabled: mfa?.enabled ?? false,
      enabledAt: mfa?.enabledAt?.toISOString() ?? null,
      recoveryCodesLeft: mfa?.recoveryCodeHashes.length ?? 0,
    };
    return this.success("Two-factor settings found.", data);
  }

  public async startSetup({ password: candidate }: IPasswordInput, session: MemberSession, req: NextRequest) {
    const member = await this.confirmMember(session, candidate, null, req);
    if (!member) return this.error(400, CONFIRM_FAILURE_MESSAGE);
    const setup = await mfaService.startSetup(MEMBER, member.id, member.email);
    if (!setup) return this.error(409, "Two-factor sign-in is already on.");
    await this.audit(AuditAction.MfaSetupStarted, AuditOutcome.Success, session);
    const data: IMfaSetupDto = { ...setup, expiresInSeconds: config.mfa.setupExpiresInSeconds };
    return this.success("Scan the QR code, then enter the code your app shows.", data);
  }

  public async confirmSetup({ code }: IMfaCodeInput, session: MemberSession, req: NextRequest) {
    const recoveryCodes = await mfaService.confirmSetup(MEMBER, session.memberId, code);
    if (!recoveryCodes) {
      await this.audit(AuditAction.MfaFailure, AuditOutcome.Failure, session, "setup_not_confirmed");
      return this.error(400, "That code didn't work. Enter the newest code from your app, or start again.");
    }
    await this.audit(AuditAction.MfaEnabled, AuditOutcome.Success, session);
    await this.alert(NotificationKind.MfaEnabled, session, req);
    return this.success("Two-factor sign-in is on. Save your recovery codes now.", { recoveryCodes });
  }

  public async disable({ password: candidate, code }: IPasswordAndCodeInput, session: MemberSession, req: NextRequest) {
    const member = await this.confirmMember(session, candidate, code, req);
    if (!member) return this.error(400, CONFIRM_FAILURE_MESSAGE);
    await mfaService.disable(MEMBER, member.id);
    await this.audit(AuditAction.MfaDisabled, AuditOutcome.Success, session);
    await this.alert(NotificationKind.MfaDisabled, session, req);
    return this.success("Two-factor sign-in is off.", null);
  }

  public async replaceRecoveryCodes({ password: candidate, code }: IPasswordAndCodeInput, session: MemberSession, req: NextRequest) {
    const member = await this.confirmMember(session, candidate, code, req);
    const recoveryCodes = member ? await mfaService.replaceRecoveryCodes(MEMBER, member.id) : null;
    if (!recoveryCodes) return this.error(400, CONFIRM_FAILURE_MESSAGE);
    await this.audit(AuditAction.RecoveryCodesReplaced, AuditOutcome.Success, session);
    await this.alert(NotificationKind.RecoveryCodesReplaced, session, req);
    return this.success("New recovery codes created. The old ones no longer work.", { recoveryCodes });
  }

  // The password again, and a code when one is asked for. Wrong tries count
  // toward the sign-in lock (D27), so a borrowed session can't be used to
  // guess either of them. A right try is given back, not a reason to clear.
  private async confirmMember(session: MemberSession, candidate: string, code: string | null, req: NextRequest): Promise<MemberDocument | null> {
    const member = await memberService.findActiveWithPassword(session.memberId);
    if (!member) return null;
    const attempt = await lockoutService.begin(MEMBER, member.email);
    const isPasswordValid = await password.verify(candidate, member.passwordHash);
    const isAllowed = attempt.allowed && isPasswordValid;
    const isConfirmed = isAllowed && (code === null || (await mfaService.useCode(MEMBER, member.id, code)) !== null);
    if (isConfirmed) {
      await lockoutService.release(attempt);
      return member;
    }
    await this.audit(AuditAction.MfaFailure, AuditOutcome.Failure, session, attempt.allowed ? "not_confirmed" : "locked");
    await authService.attemptFailed(MEMBER, attempt, member.email, member, req);
    return null;
  }

  private async alert(kind: SecurityAlertKind, session: MemberSession, req: NextRequest) {
    const member = await memberService.findById(session.memberId);
    if (member) await authService.alertMember(member, kind, req);
  }

  private audit(action: AuditAction, outcome: AuditOutcome, { memberId, sessionId }: MemberSession, reason?: string) {
    return authService.audit(MEMBER, action, outcome, { actorId: memberId, targetId: memberId, sessionId, reason });
  }

  private success<T>(description: string, data: T) {
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description, data });
  }

  private error(status: number, description: string) {
    return utils.customResponse({ status, message: MessageResponse.Error, description, data: null });
  }
}

export const mfaController = new MfaController();
