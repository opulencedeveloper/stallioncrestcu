import Joi from "joi";
import { BaseValidator } from "../utils/validator";
import { IBillPaymentBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";

class BillPaymentValidator extends BaseValidator {
  // Any text: an unknown id gets the same 404 as someone else's.
  private idField = (message: string) => Joi.string().max(64).required().messages({ "any.required": message, "string.empty": message, "string.base": message });

  private paymentSchema = Joi.object<IBillPaymentBody>({
    accountId: this.idField("Choose the account to pay from"),
    payeeId: this.idField("Choose who to pay"),
    // strict(): "100" is text, not an amount.
    amountCents: Joi.number().strict().integer().min(1).required().messages({
      "any.required": AMOUNT_FORMAT,
      "number.base": AMOUNT_FORMAT,
      "number.integer": AMOUNT_FORMAT,
      "number.min": AMOUNT_FORMAT,
      "number.unsafe": AMOUNT_FORMAT,
      "number.infinity": AMOUNT_FORMAT,
    }),
  });

  validatePayment(data: unknown) {
    return this.validate(this.paymentSchema, data);
  }
}

export const billPaymentValidator = new BillPaymentValidator();
