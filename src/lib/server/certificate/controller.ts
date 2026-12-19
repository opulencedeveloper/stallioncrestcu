import { IStoredAnswer } from "../idempotency/interface";
import { TransferRequestType } from "../transfer/enum";
import { transferController } from "../transfer/controller";
import { TransferRefused } from "../transfer/error";
import { ITransferContext } from "../transfer/interface";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { ICertificateDto, ICloseCertificateBody, IMaturityChoiceBody, IOpenCertificateBody } from "./interface";
import { certificateService } from "./service";

// Share certificates (D60-D62). Opening and closing are money routes: their
// refusals are audited and answered like a transfer's (D45).
class CertificateController {
  public async quote(memberId: string, amountCents: number | null) {
    const data = await certificateService.quote(memberId, amountCents);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Certificate terms found.", data });
  }

  public async open(body: IOpenCertificateBody, context: ITransferContext) {
    return transferController.answer(TransferRequestType.Certificate, context, () => certificateService.open(body, context, this.opened));
  }

  public async get(memberId: string, publicId: string) {
    const certificate = await certificateService.details(memberId, publicId);
    if (!certificate) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Certificate found.", data: { certificate } });
  }

  public async changeChoice(memberId: string, sessionId: string, publicId: string, body: IMaturityChoiceBody) {
    try {
      const certificate = await certificateService.changeChoice(memberId, publicId, body, sessionId);
      if (!certificate) return utils.notFound();
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Your choice for maturity is saved.", data: { certificate } });
    } catch (error) {
      return this.refused(error);
    }
  }

  public async closeQuote(memberId: string, publicId: string) {
    try {
      const quote = await certificateService.closeQuote(memberId, publicId);
      if (!quote) return utils.notFound();
      return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "What a close would pay now.", data: { quote } });
    } catch (error) {
      return this.refused(error);
    }
  }

  public async close(publicId: string, body: ICloseCertificateBody, context: ITransferContext) {
    return transferController.answer(TransferRequestType.CertificateClose, context, () => certificateService.close(publicId, body, context, this.closed));
  }

  // Stored with the key, so a repeat gets exactly this (D39).
  private opened = (certificate: ICertificateDto): IStoredAnswer => ({
    status: 201,
    body: { message: MessageResponse.Success, description: "Your certificate is open.", data: { certificate } },
  });

  private closed = (certificate: ICertificateDto): IStoredAnswer => ({
    status: 200,
    body: { message: MessageResponse.Success, description: "Your certificate is closed.", data: { certificate } },
  });

  // A refusal that moves nothing; anything else is the error handler's.
  private refused(error: unknown) {
    if (!(error instanceof TransferRefused)) throw error;
    const { reason, status, message, details } = error;
    if (status === 404) return utils.notFound();
    return utils.customResponse({ status, message: MessageResponse.Error, description: message, data: { reason, ...details } });
  }
}

export const certificateController = new CertificateController();
