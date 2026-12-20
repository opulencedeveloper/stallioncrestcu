import { NextResponse } from "next/server";
import { IStoredAnswer } from "../idempotency/interface";
import { notificationService } from "../notification/service";
import { utils } from "../utils";
import { StaffSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { DisputeRefusal } from "./enum";
import { DisputeRefused } from "./error";
import { IDisputeQuoteQuery, IProvisionalCreditInput, IResolveDisputeInput, ISubmitDisputeInput } from "./interface";
import { disputeService, MemberActor } from "./service";

type Who = { member: MemberActor } | { staff: StaffSession };

// Member disputes (D76) and staff resolution (D77). Every refusal is
// audited, the not-found ones too.
class DisputeController {
  // ----- Member -----

  public async quote(member: MemberActor, query: IDisputeQuoteQuery) {
    return this.run({ member }, { reference: query.reference }, async () => this.ok("The transaction was found.", await disputeService.quote(member.memberId, query)));
  }

  public async submit(member: MemberActor, body: ISubmitDisputeInput, key: string) {
    return this.run({ member }, { reference: body.reference }, async () => {
      const { answer, notificationId } = await disputeService.submit(member, body, key, this.submitted);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return this.respond(answer);
    });
  }

  public async withdraw(member: MemberActor, id: string, key: string) {
    return this.run({ member }, { dispute: id }, async () => this.respond(await disputeService.withdraw(member, id, key, this.withdrawn)));
  }

  public async list(member: MemberActor) {
    return this.ok("Disputes found.", await disputeService.list(member.memberId));
  }

  public async get(member: MemberActor, id: string) {
    return this.run({ member }, { dispute: id }, async () => this.ok("Dispute found.", await disputeService.get(member.memberId, id)));
  }

  // ----- Staff -----

  public async queue(staff: StaffSession, cursor?: string) {
    return this.run({ staff }, { at: "list" }, async () => this.ok("Disputes found.", await disputeService.queue(staff, cursor)));
  }

  public async staffGet(staff: StaffSession, id: string) {
    return this.run({ staff }, { dispute: id }, async () => this.ok("Dispute found.", await disputeService.staffGet(staff, id)));
  }

  public async provisionalCredit(staff: StaffSession, id: string, body: IProvisionalCreditInput, key: string) {
    return this.run({ staff }, { dispute: id }, async () => {
      const { answer, notificationId } = await disputeService.provisionalCredit(staff, id, body, key, this.credited);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return this.respond(answer);
    });
  }

  public async resolve(staff: StaffSession, id: string, body: IResolveDisputeInput, key: string) {
    return this.run({ staff }, { dispute: id }, async () => {
      const { answer, notificationId } = await disputeService.resolve(staff, id, body, key, this.resolved);
      if (notificationId) await notificationService.sendEmailSoon(notificationId);
      return this.respond(answer);
    });
  }

  // ----- Refused before the service -----

  public async refuse(who: Who, reason: DisputeRefusal, response: NextResponse, details: Record<string, unknown> = {}) {
    await this.audit(who, reason, details);
    return response;
  }

  public async notFound(who: Who, details: Record<string, unknown>) {
    await this.audit(who, DisputeRefusal.NotFound, details);
    return utils.notFound();
  }

  private audit(who: Who, reason: DisputeRefusal, details: Record<string, unknown>) {
    return "member" in who ? disputeService.auditMemberRefusal(who.member, reason, details) : disputeService.auditStaffRefusal(who.staff, reason, details);
  }

  private async run(who: Who, details: Record<string, unknown>, work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof DisputeRefused)) throw error;
      await this.audit(who, error.reason, { ...details, ...error.details });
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
  private submitted = (data: unknown): IStoredAnswer => ({ status: 201, body: { message: MessageResponse.Success, description: "Your dispute was received.", data } });

  private withdrawn = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "Your dispute was withdrawn.", data } });

  private credited = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "Provisional credit was posted.", data } });

  private resolved = (data: unknown): IStoredAnswer => ({ status: 200, body: { message: MessageResponse.Success, description: "The dispute was resolved.", data } });
}

export const disputeController = new DisputeController();
