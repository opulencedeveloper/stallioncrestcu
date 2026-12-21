import { NextResponse } from "next/server";
import { IStoredAnswer } from "../idempotency/interface";
import { notificationService } from "../notification/service";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { CashRefusal } from "./enum";
import { CashRefused } from "./error";
import { IApproveCashInput, ICashListQuery, IPostCashInput, IRejectCashInput } from "./interface";
import { cashService } from "./service";

// Cash at the counter (D104-D108). Every refusal of a signed-in staff
// member is audited, the not-found ones too.
class CashController {
  public async post(staff: StaffSession, body: IPostCashInput, key: string) {
    return this.run(staff, { at: "post", member: body.member }, async () => {
      const { answer, notificationId } = await cashService.post(staff, body, key, { posted: this.posted, pending: this.pending });
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return this.respond(answer);
    });
  }

  public async approve(staff: StaffSession, id: string, body: IApproveCashInput, key: string) {
    return this.run(staff, { at: "approve", request: id }, async () => {
      const { answer, notificationId } = await cashService.approve(staff, id, body, key, this.approved);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return this.respond(answer);
    });
  }

  public async reject(staff: StaffSession, id: string, body: IRejectCashInput, key: string) {
    return this.run(staff, { at: "reject", request: id }, async () => this.respond(await cashService.reject(staff, id, body, key, this.rejected)));
  }

  public async cancel(staff: StaffSession, id: string, key: string) {
    return this.run(staff, { at: "cancel", request: id }, async () => this.respond(await cashService.cancel(staff, id, key, this.cancelled)));
  }

  public async list(staff: StaffSession, query: ICashListQuery) {
    return this.run(staff, { at: "list", view: query.view }, async () => this.ok("Requests found.", await cashService.list(staff, query)));
  }

  public async get(staff: StaffSession, id: string) {
    return this.run(staff, { at: "view", request: id }, async () => this.ok("Request found.", await cashService.get(staff, id)));
  }

  public async quote(staff: StaffSession, member: string) {
    return this.run(staff, { at: "quote", member }, async () => this.ok("The member's accounts were found.", await cashService.quote(staff, member)));
  }

  // A request refused before the service: a missing key, a bad field or a
  // made-up id.
  public async refuse(staff: StaffSession, reason: CashRefusal, response: NextResponse, details: Record<string, unknown> = {}) {
    await cashService.auditRefusal(staff, reason, details);
    return response;
  }

  public async notFound(staff: StaffSession, details: Record<string, unknown>) {
    await cashService.auditRefusal(staff, CashRefusal.NotFound, details);
    return utils.notFound();
  }

  private async run(staff: StaffSession, details: Record<string, unknown>, work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof CashRefused)) throw error;
      await cashService.auditRefusal(staff, error.reason, { ...details, ...error.details });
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

  // Stored with the key, so a repeat gets exactly this (D39).
  private posted = (data: unknown): IStoredAnswer => ({ status: 201, body: { message: MessageResponse.Success, description: "The cash was posted.", data } });

  private pending = (data: unknown): IStoredAnswer => ({ status: 202, body: { message: MessageResponse.Success, description: "Waiting for a Manager to approve. Nothing moves until then.", data } });

  private approved = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The cash was approved and posted.", data } });

  private rejected = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The request was rejected. Nothing moved.", data } });

  private cancelled = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The request was cancelled. Nothing moved.", data } });
}

export const cashController = new CashController();
