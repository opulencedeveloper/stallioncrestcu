import { NextResponse } from "next/server";
import { AuditOutcome } from "../audit/enum";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { AuditViewRefusal } from "./enum";
import { AuditViewRefused } from "./error";
import { IAuditQuery } from "./interface";
import { auditLogService } from "./service";

// The audit log viewer (D78). Every view and every refusal is audited.
class AuditLogController {
  public async page(staff: StaffSession, query: IAuditQuery) {
    try {
      return this.ok("Audit records found.", await auditLogService.page(staff, query));
    } catch (error) {
      if (!(error instanceof AuditViewRefused)) throw error;
      await auditLogService.audit(staff, AuditOutcome.Failure, error.reason, { at: "list" });
      return utils.customResponse({ status: error.status, message: MessageResponse.Error, description: error.message, data: { reason: error.reason } });
    }
  }

  public async actors(staff: StaffSession) {
    const data = await auditLogService.actors(staff);
    await auditLogService.audit(staff, AuditOutcome.Success, null, { at: "actors", results: data.actors.length });
    return this.ok("Staff found.", data);
  }

  public async refuse(staff: StaffSession, reason: AuditViewRefusal, response: NextResponse) {
    await auditLogService.audit(staff, AuditOutcome.Failure, reason, { at: "list" });
    return response;
  }

  private ok(description: string, data: unknown) {
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description, data });
  }
}

export const auditLogController = new AuditLogController();
