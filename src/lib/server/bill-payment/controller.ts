import { AccountDocument } from "../account/interface";
import { transferController } from "../transfer/controller";
import { TransferKind } from "../transfer/enum";
import { ITransfer, ITransferContext } from "../transfer/interface";
import { transferRecords } from "../transfer/records";
import { MessageResponse } from "../utils/enum";
import { IBillPaymentBody } from "./interface";
import { billPaymentService } from "./service";

class BillPaymentController {
  public async submit(body: IBillPaymentBody, context: ITransferContext) {
    return transferController.answer(TransferKind.BillPay, context, () => billPaymentService.submit(body, context, this.answer));
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  public answer = (transfer: ITransfer, own: AccountDocument[]) => ({
    status: 201,
    body: {
      message: MessageResponse.Success,
      description: "The payment is pending. The amount is on hold until it leaves.",
      data: { transfer: transferRecords.toRecord(transfer as ITransfer & { _id: never }, own) },
    },
  });
}

export const billPaymentController = new BillPaymentController();
