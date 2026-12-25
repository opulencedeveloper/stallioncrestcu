import { NextResponse } from "next/server";
import { IStoredAnswer } from "../idempotency/interface";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { PastActivityRefusal } from "./enum";
import { PastActivityRefused } from "./error";
import { IFinishPastActivityInput, IPastActivityInput } from "./interface";
import { pastActivityService } from "./service";

// Past activity a Manager adds to a member's history (owner, 2026-12-25).
// Every refusal of a signed-in staff member is audited, the not-found ones
// too.
class PastActivityController {
  public async form(staff: StaffSession, memberPublicId: string) {
    return this.run(staff, memberPublicId, async () =>
      utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Past activity form.", data: await pastActivityService.form(staff, memberPublicId) }),
    );
  }

  public async post(staff: StaffSession, memberPublicId: string, body: IPastActivityInput, key: string) {
    return this.run(staff, memberPublicId, async () => this.respond(await pastActivityService.post(staff, memberPublicId, body, key, this.posted)));
  }

  public async finish(staff: StaffSession, memberPublicId: string, body: IFinishPastActivityInput) {
    return this.run(staff, memberPublicId, async () => {
      const data = await pastActivityService.finish(staff, memberPublicId, body);
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: data.changed ? "Past activity finished." : "Nothing changed.", data });
    });
  }

  // A request refused before the service: a missing key or a bad field.
  public async refuse(staff: StaffSession, memberPublicId: string, reason: PastActivityRefusal, response: NextResponse, details: Record<string, unknown> = {}) {
    await pastActivityService.auditRefusal(staff, memberPublicId, reason, details);
    return response;
  }

  private async run(staff: StaffSession, memberPublicId: string, work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof PastActivityRefused)) throw error;
      await pastActivityService.auditRefusal(staff, memberPublicId, error.reason, error.details);
      if (error.status === 404) return utils.notFound();
      return utils.customResponse({ status: error.status, message: MessageResponse.Error, description: error.message, data: { reason: error.reason, ...error.details } });
    }
  }

  private respond(answer: IStoredAnswer) {
    return utils.customResponse({ status: answer.status, ...(answer.body as { message: MessageResponse; description: string; data: unknown }) });
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private posted = (data: unknown): IStoredAnswer => ({ status: 201, body: { message: MessageResponse.Success, description: "The entry was added.", data } });
}

export const pastActivityController = new PastActivityController();
