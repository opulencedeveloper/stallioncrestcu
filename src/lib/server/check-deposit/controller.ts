import { NextResponse } from "next/server";
import { AuditAction } from "../audit/enum";
import { IStoredAnswer } from "../idempotency/interface";
import { notificationService } from "../notification/service";
import { TransferRequestType } from "../transfer/enum";
import { transferController } from "../transfer/controller";
import { ITransferContext } from "../transfer/interface";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { CheckDecisionRefused } from "./error";
import { IApproveCheckBody, ICheckDepositDto, IRejectCheckBody, IStaffCheckDetailsDto, ISubmitCheckBody } from "./interface";
import { checkDepositService } from "./service";

// Mobile check deposits (D63-D66). Submitting answers like a transfer
// (D45); a reviewer's refusals are audited.
class CheckDepositController {
  // A check for the member to deposit, as values the page draws (D101).
  public async makeCheck(memberId: string, sessionId: string, amountCents: number) {
    const check = await checkDepositService.makeCheck(memberId, sessionId, amountCents);
    if (!check) return utils.notFound();
    return utils.customResponse({ status: 201, message: MessageResponse.Success, description: "Your check is ready.", data: { check } });
  }

  public async checks(memberId: string) {
    const checks = await checkDepositService.checks(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Checks found.", data: { checks } });
  }

  public async submit(body: ISubmitCheckBody, context: ITransferContext) {
    return transferController.answer(TransferRequestType.CheckDeposit, context, () => checkDepositService.submit(body, context, this.submitted));
  }

  public async list(memberId: string) {
    const data = await checkDepositService.list(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Check deposits found.", data });
  }

  public async get(memberId: string, publicId: string) {
    const deposit = await checkDepositService.details(memberId, publicId);
    if (!deposit) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Check deposit found.", data: { deposit } });
  }

  // ----- Staff -----

  public async queue(staff: StaffSession, page: number) {
    const data = await checkDepositService.queue(staff, page);
    await checkDepositService.auditStaffRead(staff, AuditAction.CheckDepositsListed, null, { results: data.deposits.length, page: data.page });
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Check deposits waiting.", data });
  }

  public async waiting() {
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Check deposits waiting.", data: { waiting: await checkDepositService.waiting() } });
  }

  public async staffGet(staff: StaffSession, publicId: string) {
    const deposit = await checkDepositService.staffDetails(staff, publicId);
    if (!deposit) return utils.notFound();
    await checkDepositService.auditStaffRead(staff, AuditAction.CheckDepositViewed, publicId, {});
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Check deposit found.", data: { deposit } });
  }

  public async claim(staff: StaffSession, publicId: string) {
    return this.decide(staff, AuditAction.CheckDepositClaimed, publicId, async () => {
      const deposit = await checkDepositService.claim(staff, publicId);
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "You're reviewing this deposit for 30 minutes.", data: { deposit } });
    });
  }

  public async approve(staff: StaffSession, publicId: string, body: IApproveCheckBody, key: string) {
    return this.decide(staff, AuditAction.CheckDepositApproveRefused, publicId, async () => {
      const { answer, notificationId } = await checkDepositService.approve(staff, publicId, body, key, this.approved);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return utils.customResponse({ status: answer.status, ...(answer.body as { message: MessageResponse; description: string; data: unknown }) });
    });
  }

  public async reject(staff: StaffSession, publicId: string, body: IRejectCheckBody) {
    return this.decide(staff, AuditAction.CheckDepositRejected, publicId, async () => {
      const { details, notificationId } = await checkDepositService.reject(staff, publicId, body);
      await notificationService.sendEmailSoon(notificationId);
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The deposit was rejected.", data: { deposit: details } });
    });
  }

  private async decide(staff: StaffSession, action: AuditAction, publicId: string, work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof CheckDecisionRefused)) throw error;
      if (error.status === 404) return utils.notFound();
      await checkDepositService.auditRefusal(staff, action, publicId, error.reason);
      return utils.customResponse({ status: error.status, message: MessageResponse.Error, description: error.message, data: { reason: error.reason, ...error.details } });
    }
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private submitted = (deposit: ICheckDepositDto): IStoredAnswer => ({
    status: 201,
    body: { message: MessageResponse.Success, description: "Your check deposit was submitted.", data: { deposit } },
  });

  private approved = (deposit: IStaffCheckDetailsDto): IStoredAnswer => ({
    status: 200,
    body: { message: MessageResponse.Success, description: "The deposit was approved.", data: { deposit } },
  });
}

export const checkDepositController = new CheckDepositController();
