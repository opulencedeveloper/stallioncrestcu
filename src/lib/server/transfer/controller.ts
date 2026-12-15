import { NextResponse } from "next/server";
import { utils } from "../utils";
import { MemberSession } from "../utils/auth";
import { MessageResponse } from "../utils/enum";
import { IStoredAnswer } from "../idempotency/interface";
import { TransferKind, TransferRefusal } from "./enum";
import { TransferRefused } from "./error";
import { IInternalTransferBody, IP2pTransferBody, ITransferContext, ITransferDto } from "./interface";
import { transferService } from "./service";

class TransferController {
  public async sendInternal(body: IInternalTransferBody, context: ITransferContext) {
    return this.answer(TransferKind.Internal, context, () => transferService.sendInternal(body, context, this.posted));
  }

  public async sendToMember(body: IP2pTransferBody, context: ITransferContext) {
    return this.answer(TransferKind.P2p, context, () => transferService.sendToMember(body, context, this.posted));
  }

  public async findRecipient(memberId: string, text: string) {
    const found = await transferService.findRecipient(memberId, text);
    if (found === "own") {
      return utils.customResponse({
        status: 400,
        message: MessageResponse.Error,
        description: "That's you. To move money between your own accounts, choose “Between my accounts”.",
        data: { reason: "own_account", field: "recipient" },
      });
    }
    if (!found) {
      return utils.customResponse({
        status: 404,
        message: MessageResponse.Error,
        description: "We couldn't find a member who can receive money with that email or Member number.",
        data: null,
      });
    }
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Member found.", data: found });
  }

  // A request that was refused before it reached the service (D45).
  public async refuse(kind: TransferKind, reason: TransferRefusal, member: MemberSession, response: NextResponse) {
    await transferService.auditRefusal(kind, reason, member);
    return response;
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private posted = (transfer: ITransferDto): IStoredAnswer => ({
    status: 201,
    body: { message: MessageResponse.Success, description: "The money was moved.", data: { transfer } },
  });

  private async answer(kind: TransferKind, context: ITransferContext, send: () => Promise<IStoredAnswer>) {
    try {
      const { status, body } = await send();
      return utils.customResponse({ status, ...(body as { message: MessageResponse; description: string; data: unknown }) });
    } catch (error) {
      if (!(error instanceof TransferRefused)) throw error;
      const { reason, status, message, details } = error;
      // The 404 says no more than any other one (SEC-009).
      const response = reason === TransferRefusal.AccountNotFound
        ? utils.notFound()
        : utils.customResponse({ status, message: MessageResponse.Error, description: message, data: { reason: this.shownReason(reason), ...details } });
      return this.refuse(kind, reason, context, response);
    }
  }

  // The sender doesn't learn that the other member can't receive any more:
  // only that the confirmation is over.
  private shownReason(reason: TransferRefusal) {
    return reason === TransferRefusal.RecipientUnavailable ? TransferRefusal.ConfirmationInvalid : reason;
  }
}

export const transferController = new TransferController();
