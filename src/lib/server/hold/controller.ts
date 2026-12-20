import { NextResponse } from "next/server";
import { IStoredAnswer } from "../idempotency/interface";
import { notificationService } from "../notification/service";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { StaffHoldRefusal } from "./enum";
import { StaffHoldRefused } from "./error";
import { IPlaceStaffHoldInput, IReleaseHoldInput } from "./interface";
import { staffHoldService } from "./staff";

// Staff holds (D69, D70). Every refusal of a signed-in staff member is
// audited (Phase 6A task 6), the not-found ones too.
class HoldController {
  public async place(staff: StaffSession, memberPublicId: string, body: IPlaceStaffHoldInput, key: string) {
    return this.run(staff, memberPublicId, async () => {
      const { answer, notificationId } = await staffHoldService.place(staff, memberPublicId, body, key, this.placed);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return this.respond(answer);
    });
  }

  public async release(staff: StaffSession, memberPublicId: string, holdPublicId: string, body: IReleaseHoldInput, key: string) {
    return this.run(staff, memberPublicId, async () => this.respond(await staffHoldService.release(staff, memberPublicId, holdPublicId, body, key, this.released)), { holdId: holdPublicId });
  }

  // A request refused before the service: a missing key or a bad field.
  public async refuse(staff: StaffSession, memberPublicId: string, reason: StaffHoldRefusal, response: NextResponse, details: Record<string, unknown> = {}) {
    await staffHoldService.auditRefusal(staff, memberPublicId, reason, details);
    return response;
  }

  private async run(staff: StaffSession, memberPublicId: string, work: () => Promise<NextResponse>, details: Record<string, unknown> = {}) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof StaffHoldRefused)) throw error;
      await staffHoldService.auditRefusal(staff, memberPublicId, error.reason, { ...details, ...error.details });
      if (error.status === 404) return utils.notFound();
      return utils.customResponse({ status: error.status, message: MessageResponse.Error, description: error.message, data: { reason: error.reason, ...error.details } });
    }
  }

  private respond(answer: IStoredAnswer) {
    return utils.customResponse({ status: answer.status, ...(answer.body as { message: MessageResponse; description: string; data: unknown }) });
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private placed = (data: unknown): IStoredAnswer => ({ status: 201, body: { message: MessageResponse.Success, description: "The hold was placed.", data } });

  private released = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The hold was released.", data } });
}

export const holdController = new HoldController();
