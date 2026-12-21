import { NextResponse } from "next/server";
import { accountService } from "../account/service";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { IStoredAnswer } from "../idempotency/interface";
import { TransferKind, TransferRefusal, TransferRequestType } from "./enum";
import { TransferRefused } from "./error";
import { IInternalTransferBody, IP2pTransferBody, ITransferContext, ITransferDto, ITransferQuery } from "./interface";
import { transferRecords } from "./records";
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

  public async list(memberId: string, query: ITransferQuery) {
    const data = await transferRecords.list(memberId, query);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Transfers found.", data });
  }

  public async get(memberId: string, reference: string) {
    const transfer = await transferRecords.find(memberId, reference);
    if (!transfer) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Transfer found.", data: transfer });
  }

  public async unfinished(memberId: string, accountId: string) {
    const account = await accountService.findForMember(memberId, accountId);
    if (!account) return utils.notFound();
    const transfers = await transferRecords.unfinishedOn(account);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Transfers found.", data: { transfers } });
  }

  // A request that was refused before it reached the service (D45).
  public async refuse(kind: TransferKind | TransferRequestType, reason: TransferRefusal, member: Pick<ITransferContext, "memberId" | "sessionId">, response: NextResponse) {
    await transferService.auditRefusal(kind, reason, member);
    return response;
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private posted = (transfer: ITransferDto): IStoredAnswer => ({
    status: 201,
    body: { message: MessageResponse.Success, description: "The money was moved.", data: { transfer } },
  });

  // The service's answer, or its refusal with a trace in the audit log.
  public async answer(kind: TransferKind | TransferRequestType, context: ITransferContext, send: () => Promise<IStoredAnswer>) {
    try {
      const { status, body } = await send();
      return utils.customResponse({ status, ...(body as { message: MessageResponse; description: string; data: unknown }) });
    } catch (error) {
      if (!(error instanceof TransferRefused)) throw error;
      const { reason, status, message, details } = error;
      // The 404 says no more than any other one (SEC-009).
      const response = [TransferRefusal.AccountNotFound, TransferRefusal.CheckNotFound].includes(reason)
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
