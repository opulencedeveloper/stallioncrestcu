import Joi from "joi";
import { CertificateAction } from "../account/enum";
import { BaseValidator } from "../utils/validator";
import { ICloseCertificateBody, IMaturityChoiceBody, IOpenCertificateBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
const CHOICE = "Choose what happens at maturity";

class CertificateValidator extends BaseValidator {
  // Any text: an unknown id gets the same 404 as someone else's account.
  private accountField = (message: string) => Joi.string().max(64).messages({ "any.required": message, "string.empty": message });

  // strict(): "100" is text, not an amount.
  private amountField = Joi.number()
    .strict()
    .integer()
    .min(1)
    .messages({
      "any.required": AMOUNT_FORMAT,
      "number.base": AMOUNT_FORMAT,
      "number.integer": AMOUNT_FORMAT,
      "number.min": AMOUNT_FORMAT,
      "number.unsafe": AMOUNT_FORMAT,
      "number.infinity": AMOUNT_FORMAT,
    });

  private choiceSchema = Joi.object<IMaturityChoiceBody>({
    action: Joi.string()
      .valid(...Object.values(CertificateAction))
      .required()
      .messages({ "any.required": CHOICE, "any.only": CHOICE, "string.base": CHOICE }),
    // Whether it belongs is the service's: it names the field.
    toAccountId: this.accountField("Choose the account the money goes to"),
  });

  private openSchema = Joi.object<IOpenCertificateBody>({
    fromAccountId: this.accountField("Choose the account the money comes from").required(),
    amountCents: this.amountField.required(),
    maturity: this.choiceSchema.required().messages({ "any.required": CHOICE }),
    // false gets the service's plain refusal, next to the checkbox.
    termsAccepted: Joi.boolean().strict().required().messages({ "any.required": "Tick “I've read the certificate terms”", "boolean.base": "Tick “I've read the certificate terms”" }),
  });

  private closeSchema = Joi.object<ICloseCertificateBody>({
    toAccountId: this.accountField("Choose the account the money goes to").required(),
  });

  private quoteSchema = Joi.object<{ amountCents?: number }>({
    amountCents: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).messages({ "number.base": AMOUNT_FORMAT, "number.integer": AMOUNT_FORMAT, "number.min": AMOUNT_FORMAT }),
  });

  validateOpen(data: unknown) {
    return this.validate(this.openSchema, data);
  }

  validateChoice(data: unknown) {
    return this.validate(this.choiceSchema, data);
  }

  validateClose(data: unknown) {
    return this.validate(this.closeSchema, data);
  }

  validateQuote(data: unknown) {
    return this.validate(this.quoteSchema, data);
  }
}

export const certificateValidator = new CertificateValidator();
