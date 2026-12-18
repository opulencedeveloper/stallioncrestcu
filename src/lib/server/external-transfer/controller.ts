import { AccountDocument } from "../account/interface";
import { transferController } from "../transfer/controller";
import { TransferKind, TransferRequestType } from "../transfer/enum";
import { ITransfer, ITransferContext } from "../transfer/interface";
import { transferRecords } from "../transfer/records";
import { utils } from "../utils";
import { calendarDate } from "../utils/calendar-date";
import { MessageResponse } from "../utils/enum";
import { IExternalTransfer, IExternalTransferBody } from "./interface";
import { externalTransferService } from "./service";

const SUBMITTED = {
  [TransferKind.ExternalOut]: "The transfer is pending. The amount is on hold until it leaves.",
  [TransferKind.ExternalIn]: "The transfer is pending.",
};

class ExternalTransferController {
  public async submit(body: IExternalTransferBody, context: ITransferContext) {
    return transferController.answer(TransferRequestType.External, context, () => externalTransferService.submit(body, context, this.answer(201, SUBMITTED[body.kind])));
  }

  public async cancel(reference: string, context: ITransferContext) {
    return transferController.answer(TransferRequestType.Cancel, context, () =>
      externalTransferService.cancel(reference, context, this.answer(200, (transfer) => `The ${transfer.kind === TransferKind.BillPay ? "payment" : "transfer"} is cancelled. No money moved.`)),
    );
  }

  public async schedule(memberId: string, date?: string) {
    if (date && !calendarDate.isValid(date)) return utils.customResponse({ status: 400, message: MessageResponse.Error, description: "Choose a date", data: [{ field: "date", message: "Choose a date" }] });
    const data = await externalTransferService.schedule(memberId, date);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Dates and limits for a transfer sent now.", data });
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private answer = (status: number, description: string | ((transfer: ITransfer) => string)) => (transfer: ITransfer, own: AccountDocument[]) => ({
    status,
    body: { message: MessageResponse.Success, description: typeof description === "string" ? description : description(transfer), data: { transfer: transferRecords.toRecord(transfer as IExternalTransfer, own) } },
  });
}

export const externalTransferController = new ExternalTransferController();
