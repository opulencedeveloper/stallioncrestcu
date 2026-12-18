import { NextResponse } from "next/server";
import config from "../config";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { LinkedAccountRefusal } from "./enum";
import { LinkedAccountRefused } from "./error";
import { ILinkBody } from "./interface";
import { linkedAccountService } from "./service";

const REFUSALS: Record<Exclude<LinkedAccountRefusal, LinkedAccountRefusal.NotFound>, { status: number; description: string }> = {
  [LinkedAccountRefusal.AlreadyLinked]: { status: 409, description: "You linked this account already." },
  [LinkedAccountRefusal.TooMany]: { status: 422, description: `You can link up to ${config.linkedAccounts.max} accounts. Remove one first.` },
  [LinkedAccountRefusal.InUse]: { status: 409, description: "A transfer with this account isn't finished yet. You can remove the account after that." },
};

class LinkedAccountController {
  public async list(memberId: string) {
    const linkedAccounts = await linkedAccountService.list(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Linked accounts found.", data: { linkedAccounts, max: config.linkedAccounts.max } });
  }

  public async banks(memberId: string) {
    const banks = await linkedAccountService.banks(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Banks found.", data: { banks } });
  }

  public async link(memberId: string, sessionId: string, body: ILinkBody) {
    return this.refusable(async () => {
      const linkedAccount = await linkedAccountService.link(memberId, sessionId, body);
      return utils.customResponse({ status: 201, message: MessageResponse.Success, description: "The account is linked.", data: { linkedAccount } });
    });
  }

  public async rename(memberId: string, sessionId: string, id: string, nickname: string) {
    const linkedAccount = await linkedAccountService.rename(memberId, sessionId, id, nickname);
    if (!linkedAccount) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The nickname is saved.", data: { linkedAccount } });
  }

  public async remove(memberId: string, sessionId: string, id: string) {
    return this.refusable(async () => {
      if (!(await linkedAccountService.remove(memberId, sessionId, id))) return utils.notFound();
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The account is removed.", data: null });
    });
  }

  private async refusable(work: () => Promise<NextResponse>) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof LinkedAccountRefused)) throw error;
      const { reason, details } = error;
      if (reason === LinkedAccountRefusal.NotFound) return utils.notFound();
      const { status, description } = REFUSALS[reason];
      const { description: which, ...schedule } = details;
      return utils.customResponse({ status, message: MessageResponse.Error, description: which ?? description, data: { reason, ...schedule } });
    }
  }
}

export const linkedAccountController = new LinkedAccountController();
