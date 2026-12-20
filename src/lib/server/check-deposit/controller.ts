import { NextResponse } from "next/server";
import { AuditAction, AuditActorType, AuditOutcome } from "../audit/enum";
import { auditService } from "../audit/service";
import { IStoredAnswer } from "../idempotency/interface";
import Member from "../member/entity";
import { notificationService } from "../notification/service";
import { TransferRequestType } from "../transfer/enum";
import { transferController } from "../transfer/controller";
import { ITransferContext } from "../transfer/interface";
import { utils } from "../utils";
import { MEMBER_ROLE, StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { CheckImageSide } from "./enum";
import { CheckDecisionRefused } from "./error";
import { checkImageStore, ImageRefused } from "./image";
import { IApproveCheckBody, ICheckDepositDto, IRejectCheckBody, IStaffCheckDetailsDto, ISubmitCheckBody } from "./interface";
import { sampleCheck } from "./sample";
import { checkDepositService } from "./service";

// Images are never cached, never sniffed as anything but what they are,
// and shown in the page, not downloaded (§9).
const IMAGE_HEADERS = { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

// Mobile check deposits (D63-D66). Submitting answers like a transfer
// (D45); a reviewer's refusals are audited.
class CheckDepositController {
  // The sample check, drawn for this member: payable to their name.
  public async sample(memberId: string, side: CheckImageSide, amountCents: number) {
    const member = await Member.findById(memberId, { firstName: 1, lastName: 1 }).lean();
    if (!member) return utils.notFound();
    const png = await sampleCheck.png(side, { name: `${member.firstName} ${member.lastName}`.trim(), amountCents });
    return new NextResponse(new Uint8Array(png), {
      status: 200,
      headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename="sample-check-${side}.png"` },
    });
  }

  public async upload(body: ReadableStream<Uint8Array> | null, declaredLength: string | null, memberId: string, sessionId: string, side: CheckImageSide) {
    try {
      const bytes = await checkImageStore.readCapped(body, declaredLength);
      const image = await checkDepositService.upload(memberId, sessionId, side, bytes);
      return utils.customResponse({ status: 201, message: MessageResponse.Success, description: "Photo added.", data: { image } });
    } catch (error) {
      if (!(error instanceof ImageRefused)) throw error;
      await auditService.record({
        actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
        action: AuditAction.CheckImageRefused,
        outcome: AuditOutcome.Failure,
        sessionId,
        reason: error.reason,
        details: { side },
      });
      return utils.customResponse({ status: error.status, message: MessageResponse.Error, description: error.message, data: { reason: error.reason, field: side === CheckImageSide.Front ? "frontImageId" : "backImageId" } });
    }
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

  public async memberImage(memberId: string, publicId: string, side: CheckImageSide) {
    return this.image(await checkDepositService.memberImage(memberId, publicId, side), side);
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

  public async staffImage(staff: StaffSession, publicId: string, side: CheckImageSide) {
    const image = await checkDepositService.staffImage(publicId, side);
    if (image) await checkDepositService.auditStaffRead(staff, AuditAction.CheckImageViewed, publicId, { kind: side });
    return this.image(image, side);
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

  private image(bytes: Buffer | null, side: CheckImageSide) {
    if (!bytes) return utils.notFound();
    return new NextResponse(new Uint8Array(bytes), { status: 200, headers: { ...IMAGE_HEADERS, "Content-Disposition": `inline; filename="check-${side}.jpg"` } });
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
