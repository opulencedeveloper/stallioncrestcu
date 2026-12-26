import { NextResponse } from "next/server";
import { AuditAction } from "../audit/enum";
import { IStoredAnswer } from "../idempotency/interface";
import { memberErasureService } from "../member-erasure/service";
import { notificationService } from "../notification/service";
import { statementController } from "../statement/controller";
import { transactionController } from "../transaction/controller";
import { HistoryView } from "../transaction/enum";
import { ITransactionQuery } from "../transaction/interface";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { StaffMemberRefusal } from "./enum";
import { StaffMemberRefused } from "./error";
import { IDeleteMemberInput, ILockMemberInput, IRevokeSessionsInput, IUnlockMemberInput } from "./interface";
import { staffMemberService } from "./service";

// The filters a history page used, by name only (D68).
const FILTER_KINDS = ["search", "type", "direction", "from", "to", "minCents", "maxCents"] as const;

// Staff reads of a member and the changes staff may make (D67-D73). Every
// refusal of a signed-in staff member is audited (Phase 6A task 6).
class StaffMemberController {
  public async search(staff: StaffSession, q: string, cursor?: string) {
    return this.run(staff, AuditAction.StaffMemberSearched, "", async () => {
      const data = await staffMemberService.search(staff, q, cursor);
      return this.ok(data.members.length ? "Members found." : "No member matches.", data);
    });
  }

  public async overview(staff: StaffSession, publicId: string) {
    return this.run(staff, AuditAction.StaffMemberViewed, publicId, async () => this.ok("Member found.", await staffMemberService.overview(staff, publicId)));
  }

  public async account(staff: StaffSession, publicId: string, accountId: string) {
    return this.run(staff, AuditAction.StaffMemberAccountViewed, publicId, async () => this.ok("Account found.", await staffMemberService.account(staff, publicId, accountId)));
  }

  public async transactions(staff: StaffSession, publicId: string, accountId: string, query: ITransactionQuery) {
    return this.run(staff, AuditAction.StaffMemberHistoryViewed, publicId, async () => {
      const { member, account } = await staffMemberService.accountOf(publicId, accountId);
      const data = await transactionController.page(account, query, HistoryView.Staff);
      const filters = FILTER_KINDS.filter((name) => query[name] !== undefined && query[name] !== "");
      await staffMemberService.auditRead(staff, AuditAction.StaffMemberHistoryViewed, member, { account: accountId, filters, nextPage: query.cursor !== undefined });
      return this.ok("Transactions found.", data);
    });
  }

  public async statement(staff: StaffSession, publicId: string, accountId: string, period: string) {
    return this.run(staff, AuditAction.StaffMemberStatementViewed, publicId, async () => {
      const { member, account } = await staffMemberService.accountOf(publicId, accountId);
      const data = await statementController.build(account, member.id, period);
      if (!data) throw new StaffMemberRefused(StaffMemberRefusal.NotFound, 404, "We couldn't find that.");
      await staffMemberService.auditRead(staff, AuditAction.StaffMemberStatementViewed, member, { account: accountId, period });
      return this.ok("Statement found.", data);
    });
  }

  public async lock(staff: StaffSession, publicId: string, body: ILockMemberInput, key: string) {
    return this.run(staff, AuditAction.StaffMemberLockRefused, publicId, async () => {
      const result = await staffMemberService.lock(staff, publicId, body, key, this.answered("Online banking is locked for this member. They were signed out everywhere."));
      if (result.memberId) await staffMemberService.sweepSessions(result.memberId);
      if (result.notificationId) await notificationService.sendEmailSoon(result.notificationId);
      return this.respond(result.answer);
    });
  }

  public async unlock(staff: StaffSession, publicId: string, body: IUnlockMemberInput, key: string) {
    return this.run(staff, AuditAction.StaffMemberLockRefused, publicId, async () => {
      const result = await staffMemberService.unlock(staff, publicId, body, key, this.answered("Online banking is unlocked. The member can sign in again."));
      if (result.notificationId) await notificationService.sendEmailSoon(result.notificationId);
      return this.respond(result.answer);
    });
  }

  public async revokeSessions(staff: StaffSession, publicId: string, body: IRevokeSessionsInput, key: string) {
    return this.run(staff, AuditAction.StaffMemberSessionsRevokeRefused, publicId, async () => {
      const result = await staffMemberService.revokeSessions(staff, publicId, body, key, this.answered("The member was signed out of every device."));
      if (result.notificationId) await notificationService.sendEmailSoon(result.notificationId);
      return this.respond(result.answer);
    });
  }

  public async remove(staff: StaffSession, publicId: string, body: IDeleteMemberInput, key: string) {
    return this.run(staff, AuditAction.StaffMemberDeleteRefused, publicId, async () => {
      const result = await staffMemberService.remove(staff, publicId, body, key, this.answered("The member and all their records were deleted."));
      if ("erased" in result && result.erased) await memberErasureService.sweep(result.erased);
      return this.respond(result.answer);
    });
  }

  // A request refused before the service: a missing key or a bad field.
  public async refuse(staff: StaffSession, action: AuditAction, publicId: string, reason: StaffMemberRefusal, response: NextResponse) {
    await staffMemberService.auditRefusal(staff, action, publicId, reason);
    return response;
  }

  private async run(staff: StaffSession, action: AuditAction, publicId: string, work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof StaffMemberRefused)) throw error;
      await staffMemberService.auditRefusal(staff, action, publicId, error.reason);
      if (error.status === 404) return utils.notFound();
      return utils.customResponse({ status: error.status, message: MessageResponse.Error, description: error.message, data: { reason: error.reason, ...error.details } });
    }
  }

  private ok(description: string, data: unknown) {
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description, data });
  }

  private respond(answer: IStoredAnswer) {
    return utils.customResponse({ status: answer.status, ...(answer.body as { message: MessageResponse; description: string; data: unknown }) });
  }

  // Stored with the key, so a repeat gets exactly this (D39). A change
  // that changed nothing says so in its own words.
  private answered =
    (description: string) =>
    (data: unknown): IStoredAnswer => {
      const { message, ...rest } = data as { message?: string };
      return { status: 200, body: { message: MessageResponse.Success, description: message ?? description, data: rest } };
    };
}

export const staffMemberController = new StaffMemberController();
