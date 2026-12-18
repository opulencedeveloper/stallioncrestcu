import { NextResponse } from "next/server";
import { TransferRefusal, TransferRequestType } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransferContext } from "../transfer/interface";
import { transferService } from "../transfer/service";
import { utils } from "../utils";
import { MemberSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { IStoredAnswer } from "../idempotency/interface";
import { ScheduleRefusal } from "./enum";
import { ScheduleRefused } from "./error";
import { IScheduleBody, IScheduleChangeBody } from "./interface";
import { scheduleService } from "./service";

class ScheduleController {
  public async list(memberId: string) {
    const schedules = await scheduleService.list(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Schedules found.", data: { schedules } });
  }

  public async details(memberId: string, publicId: string) {
    const schedule = await scheduleService.details(memberId, publicId);
    if (!schedule) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Schedule found.", data: { schedule } });
  }

  public create(body: IScheduleBody, context: ITransferContext) {
    return this.answer(context, () => scheduleService.create(body, context));
  }

  public change(publicId: string, body: IScheduleChangeBody, context: ITransferContext) {
    return this.answer(context, () => scheduleService.change(publicId, body, context));
  }

  public skip(publicId: string, context: ITransferContext) {
    return this.answer(context, () => scheduleService.skip(publicId, context));
  }

  public cancel(publicId: string, context: ITransferContext) {
    return this.answer(context, () => scheduleService.cancel(publicId, context));
  }

  // A request that was refused before it reached the service (D45).
  public async refuse(reason: TransferRefusal, member: MemberSession, response: NextResponse) {
    await transferService.auditRefusal(TransferRequestType.Schedule, reason, member);
    return response;
  }

  // The service's answer, or its refusal with a trace in the audit log.
  private async answer(context: ITransferContext, work: () => Promise<IStoredAnswer>) {
    try {
      const { status, body } = await work();
      return utils.customResponse({ status, ...(body as { message: MessageResponse; description: string; data: unknown }) });
    } catch (error) {
      if (!(error instanceof TransferRefused) && !(error instanceof ScheduleRefused)) throw error;
      const { reason, status, message, details } = error;
      const isNotFound = reason === TransferRefusal.AccountNotFound || reason === ScheduleRefusal.NotFound;
      // The 404 says no more than any other one (SEC-009). The sender
      // doesn't learn that the other member can't receive any more.
      const shown = reason === TransferRefusal.RecipientUnavailable ? TransferRefusal.ConfirmationInvalid : reason;
      const response = isNotFound ? utils.notFound() : utils.customResponse({ status, message: MessageResponse.Error, description: message, data: { reason: shown, ...details } });
      await transferService.auditRefusal(TransferRequestType.Schedule, reason as TransferRefusal, context);
      return response;
    }
  }
}

export const scheduleController = new ScheduleController();
