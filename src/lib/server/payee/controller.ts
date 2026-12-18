import { NextResponse } from "next/server";
import config from "../config";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { PayeeRefusal } from "./enum";
import { PayeeRefused } from "./error";
import { IAddPayeeBody } from "./interface";
import { payeeService } from "./service";

const REFUSALS: Record<Exclude<PayeeRefusal, PayeeRefusal.NotFound | PayeeRefusal.InUse>, { status: number; description: string }> = {
  [PayeeRefusal.AlreadyAdded]: { status: 409, description: "You added this payee already." },
  [PayeeRefusal.TooMany]: { status: 422, description: `You can have up to ${config.payees.max} payees. Remove one first.` },
};

class PayeeController {
  public async list(memberId: string) {
    const payees = await payeeService.list(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Payees found.", data: { payees, max: config.payees.max } });
  }

  public async billers(memberId: string) {
    const billers = await payeeService.billers(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Billers found.", data: { billers } });
  }

  public async add(memberId: string, sessionId: string, body: IAddPayeeBody) {
    return this.refusable(async () => {
      const payee = await payeeService.add(memberId, sessionId, body);
      return utils.customResponse({ status: 201, message: MessageResponse.Success, description: "The payee is added.", data: { payee } });
    });
  }

  public async rename(memberId: string, sessionId: string, id: string, nickname: string) {
    const payee = await payeeService.rename(memberId, sessionId, id, nickname);
    if (!payee) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The nickname is saved.", data: { payee } });
  }

  public async remove(memberId: string, sessionId: string, id: string) {
    return this.refusable(async () => {
      if (!(await payeeService.remove(memberId, sessionId, id))) return utils.notFound();
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The payee is removed.", data: null });
    });
  }

  private async refusable(work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof PayeeRefused)) throw error;
      const { reason, details } = error;
      if (reason === PayeeRefusal.NotFound) return utils.notFound();
      if (reason === PayeeRefusal.InUse) {
        const { description, ...which } = details;
        return utils.customResponse({ status: 409, message: MessageResponse.Error, description: description!, data: { reason, ...which } });
      }
      const { status, description } = REFUSALS[reason];
      return utils.customResponse({ status, message: MessageResponse.Error, description, data: { reason } });
    }
  }
}

export const payeeController = new PayeeController();
