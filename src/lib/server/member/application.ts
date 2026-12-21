import { ClientSession } from "mongoose";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { JobName } from "../job/enum";
import { ledgerService } from "../ledger/service";
import { onDuplicateRetry } from "../ledger/error";
import { MEMBER_ROLE } from "../utils/auth";
import { IdentityRefusal } from "./enum";
import { IIdentityDetails } from "./interface";
import { memberService } from "./service";

// What happens to an application, and to the details of members from before
// Phase 7B, outside sign-up itself (D97, D98).
class MemberApplicationService {
  public due() {
    return memberService.dueUnverified();
  }

  // One application whose email was never verified, with everything typed
  // in it. Checked again inside the transaction, so a code that arrives at
  // the same moment wins or finds nothing. The record keeps the id only.
  public async deleteUnfinished(memberId: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      if ((await accountService.listForMember(memberId, session)).length) return false;
      if (!(await memberService.deleteUnverified(memberId, session))) return false;
      await auditService.record(
        {
          actor: { type: AuditActorType.Job, id: JobName.UnfinishedApplications },
          action: AuditAction.ApplicationDeleted,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Member, id: memberId },
        },
        session,
      );
      return true;
    });
  }

  public async addDetails(memberId: string, sessionId: string, identity: IIdentityDetails): Promise<IdentityRefusal | "present" | null> {
    return ledgerService.transaction(async (session) => {
      const refusal = await onDuplicateRetry("This number was taken at the same moment", () => memberService.addIdentity(memberId, identity, session));
      await this.auditDetails(memberId, sessionId, refusal, session);
      return refusal;
    });
  }

  private auditDetails(memberId: string, sessionId: string, refusal: string | null, session: ClientSession) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
        action: refusal ? AuditAction.MemberDetailsRefused : AuditAction.MemberDetailsAdded,
        outcome: refusal ? AuditOutcome.Failure : AuditOutcome.Success,
        target: { type: AuditTargetType.Member, id: memberId },
        sessionId,
        reason: refusal,
      },
      session,
    );
  }
}

export const memberApplicationService = new MemberApplicationService();
