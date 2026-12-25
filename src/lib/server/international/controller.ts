import { AccountDocument } from "../account/interface";
import { transferController } from "../transfer/controller";
import { TransferKind } from "../transfer/enum";
import { ITransfer, ITransferContext } from "../transfer/interface";
import { transferRecords } from "../transfer/records";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { IInternationalTransferBody } from "./interface";
import { internationalTransferService } from "./service";

class InternationalTransferController {
  public async submit(body: IInternationalTransferBody, context: ITransferContext) {
    return transferController.answer(TransferKind.International, context, () => internationalTransferService.submit(body, context, this.answer));
  }

  public async options(memberId: string) {
    const data = await internationalTransferService.options(memberId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Countries, rates and limits.", data });
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  public answer = (transfer: ITransfer, own: AccountDocument[]) => ({
    status: 201,
    body: {
      message: MessageResponse.Success,
      description: "The transfer is pending. The amount is on hold until it leaves.",
      data: { transfer: transferRecords.toRecord(transfer as ITransfer & { _id: never }, own) },
    },
  });
}

export const internationalTransferController = new InternationalTransferController();
