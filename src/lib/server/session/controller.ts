import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { authService } from "../auth/service";
import { utils } from "../utils";
import { auth, MEMBER_ROLE, MemberSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { SessionRevokedReason, SessionSubjectType } from "./enum";
import { ISessionDto, SessionDocument } from "./interface";
import { sessionService } from "./service";

const MEMBER = SessionSubjectType.Member;

// A member's own sessions (architecture.md §5.6). Every query is scoped to
// the member in the caller's session.
class SessionController {
  public async list(current: MemberSession) {
    const sessions = await sessionService.listLive(MEMBER, current.memberId);
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Active sessions found.",
      data: { sessions: sessions.map((session) => this.toDto(session, current.sessionId)) },
    });
  }

  // Another member's session, an ended one and an unknown id all answer 404.
  // Ending the current session is the same as signing out.
  public async revoke(sessionId: string, current: MemberSession) {
    const session = await sessionService.findLive(sessionId, MEMBER, current.memberId);
    if (!session) {
      return utils.customResponse({ status: 404, message: MessageResponse.Error, description: "That session wasn't found. It may have ended already.", data: null });
    }
    const isCurrent = session.id === current.sessionId;
    await sessionService.revoke(session.id, isCurrent ? SessionRevokedReason.SignOut : SessionRevokedReason.RevokedByMember);
    // An older session of this same browser: the browser stays known.
    const isThisBrowser = !isCurrent && session.deviceIdHash === (await this.currentDevice(current));
    const devicesForgotten = isCurrent ? 0 : await authService.forgetDevice(current.memberId, isThisBrowser ? null : session.deviceIdHash);
    await this.audit(isCurrent ? AuditAction.SignOut : AuditAction.SessionRevoked, current, session.id, isCurrent ? undefined : { devicesForgotten });
    const response = utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: isCurrent ? "Signed out." : "That device was signed out.",
      data: { isCurrent },
    });
    if (isCurrent) auth.clearSessionCookies(response, MEMBER);
    return response;
  }

  public async revokeOthers(current: MemberSession) {
    const sessionsEnded = await sessionService.revokeAll(MEMBER, current.memberId, SessionRevokedReason.RevokedByMember, current.sessionId);
    const devicesForgotten = await authService.forgetOtherDevices(current.memberId, await this.currentDevice(current));
    await this.audit(AuditAction.OtherSessionsRevoked, current, null, { sessionsEnded, devicesForgotten });
    return utils.customResponse({
      status: 200,
      message: MessageResponse.Success,
      description: "Other browsers were signed out and forgotten. The next time one signs in, it counts as new.",
      data: { sessionsEnded },
    });
  }

  // The browser of the caller's own session, as the server recorded it.
  private async currentDevice(current: MemberSession) {
    return (await sessionService.findLive(current.sessionId, MEMBER, current.memberId))?.deviceIdHash ?? null;
  }

  private toDto(session: SessionDocument, currentSessionId: string): ISessionDto {
    return {
      id: session.id,
      label: session.label,
      ipPrefix: session.ipPrefix,
      lastUsedAt: session.lastUsedAt.toISOString(),
      isCurrent: session.id === currentSessionId,
    };
  }

  private audit(action: AuditAction, current: MemberSession, targetSessionId: string | null, details?: Record<string, unknown>) {
    return auditService.record({
      actor: { type: AuditActorType.Member, id: current.memberId, role: MEMBER_ROLE },
      action,
      outcome: AuditOutcome.Success,
      target: targetSessionId
        ? { type: AuditTargetType.Session, id: targetSessionId }
        : { type: AuditTargetType.Member, id: current.memberId },
      sessionId: current.sessionId,
      details: details ?? null,
    });
  }
}

export const sessionController = new SessionController();
