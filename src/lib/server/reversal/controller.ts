import { NextResponse } from "next/server";
import { IStoredAnswer } from "../idempotency/interface";
import { notificationService } from "../notification/service";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { ReversalRefusal } from "./enum";
import { ReversalRefused } from "./error";
import { IApproveReversalInput, IRejectReversalInput, IRequestReversalInput, IReversalListQuery } from "./interface";
import { reversalService } from "./service";

// Staff reversals (D75). Every refusal of a signed-in staff member is
// audited, the not-found ones too.
class ReversalController {
  public async quote(staff: StaffSession, reference: string) {
    return this.run(staff, { reference }, async () => this.ok("The transaction was found.", await reversalService.quote(staff, reference)));
  }

  public async request(staff: StaffSession, body: IRequestReversalInput, key: string) {
    return this.run(staff, { reference: body.reference }, async () => {
      const { answer, notificationIds } = await reversalService.request(staff, body, key, { posted: this.posted, pending: this.pending });
      for (const id of notificationIds) await notificationService.sendEmailSoon(id);
      return this.respond(answer);
    });
  }

  public async approve(staff: StaffSession, id: string, body: IApproveReversalInput, key: string) {
    return this.run(staff, { request: id }, async () => {
      const { answer, notificationIds } = await reversalService.approve(staff, id, body, key, this.approved);
      for (const each of notificationIds) await notificationService.sendEmailSoon(each);
      return this.respond(answer);
    });
  }

  public async reject(staff: StaffSession, id: string, body: IRejectReversalInput, key: string) {
    return this.run(staff, { request: id }, async () => this.respond(await reversalService.reject(staff, id, body, key, this.rejected)));
  }

  public async cancel(staff: StaffSession, id: string, key: string) {
    return this.run(staff, { request: id }, async () => this.respond(await reversalService.cancel(staff, id, key, this.cancelled)));
  }

  public async list(staff: StaffSession, query: IReversalListQuery) {
    return this.run(staff, { view: query.view }, async () => this.ok("Requests found.", await reversalService.list(staff, query)));
  }

  public async get(staff: StaffSession, id: string) {
    return this.run(staff, { request: id }, async () => this.ok("Request found.", await reversalService.get(staff, id)));
  }

  // A request refused before the service: a missing key, a bad field or a
  // made-up id.
  public async refuse(staff: StaffSession, reason: ReversalRefusal, response: NextResponse, details: Record<string, unknown> = {}) {
    await reversalService.auditRefusal(staff, reason, details);
    return response;
  }

  public async notFound(staff: StaffSession, details: Record<string, unknown>) {
    await reversalService.auditRefusal(staff, ReversalRefusal.NotFound, details);
    return utils.notFound();
  }

  private async run(staff: StaffSession, details: Record<string, unknown>, work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof ReversalRefused)) throw error;
      await reversalService.auditRefusal(staff, error.reason, { ...details, ...error.details });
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
  private posted = (data: unknown): IStoredAnswer => ({ status: 201, body: { message: MessageResponse.Success, description: "The transaction was reversed.", data } });

  private pending = (data: unknown): IStoredAnswer => ({ status: 202, body: { message: MessageResponse.Success, description: "The reversal is waiting for a second approver. Nothing moves until then.", data } });

  private approved = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The reversal was approved and posted.", data } });

  private rejected = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The reversal request was rejected. Nothing moved.", data } });

  private cancelled = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The reversal request was cancelled. Nothing moved.", data } });
}

export const reversalController = new ReversalController();
