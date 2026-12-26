import Joi from "joi";
import { ACCOUNT_DIGITS, recipientAccountOf, swiftOf } from "../../../utils/international";
import { NOT_PLAIN_TEXT } from "../utils/plain-text";
import { BaseValidator } from "../utils/validator";
import { FOREIGN_COUNTRIES } from "./constant";
import { IInternationalTransferBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
export const CHOOSE_COUNTRY = "Choose the country";
export const BANK_NAME = "Enter the bank's name";
export const SWIFT_SHAPE = "Enter the bank's SWIFT code: 8 or 11 letters and digits, with the country's 2 letters in the middle";
export const RECIPIENT_NAME = "Enter the recipient's name";
export const IBAN_SHAPE = "Enter the recipient's IBAN for this country";
export const ACCOUNT_SHAPE = `Enter the recipient's account number: ${ACCOUNT_DIGITS.min} to ${ACCOUNT_DIGITS.max} digits`;
export const MAX_BANK_NAME = 60;
export const MAX_RECIPIENT_NAME = 70;

const anyWrong = (message: string) => ({ "any.required": message, "string.base": message, "string.empty": message });
const countryOf = (helpers: Joi.CustomHelpers) => FOREIGN_COUNTRIES.find(({ code }) => code === helpers.state.ancestors[0]?.country);

// Plain text on one line, trimmed, of a length.
const textField = (message: string, max: number) =>
  Joi.string()
    .trim()
    .required()
    .max(max)
    .custom((value: string, helpers) => (NOT_PLAIN_TEXT.test(value) ? helpers.error("text.plain") : value))
    .messages({ ...anyWrong(message), "string.max": `Up to ${max} characters`, "text.plain": "Only plain text on one line" });

// Transfers abroad (owner, 2026-12-25). No message repeats what was typed.
class InternationalTransferValidator extends BaseValidator {
  private transferSchema = Joi.object<IInternationalTransferBody>({
    accountId: Joi.string().max(64).required().messages(anyWrong("Choose the account to send from")),
    country: Joi.string()
      .valid(...FOREIGN_COUNTRIES.map(({ code }) => code))
      .required()
      .messages({ ...anyWrong(CHOOSE_COUNTRY), "any.only": CHOOSE_COUNTRY }),
    bankName: textField(BANK_NAME, MAX_BANK_NAME),
    // Checked against the country: an unknown country fails on its own.
    swift: Joi.string()
      .required()
      .custom((value: string, helpers) => {
        const country = countryOf(helpers);
        return (country && swiftOf(value, country.code)) ?? helpers.error("swift.shape");
      })
      .messages({ ...anyWrong(SWIFT_SHAPE), "swift.shape": SWIFT_SHAPE }),
    recipientName: textField(RECIPIENT_NAME, MAX_RECIPIENT_NAME),
    iban: Joi.string()
      .required()
      .max(64)
      .custom((value: string, helpers) => {
        const country = countryOf(helpers);
        if (country?.ibanLength === null) return recipientAccountOf(value, country) ?? helpers.error("account.shape");
        return (country && recipientAccountOf(value, country)) ?? helpers.error("iban.shape");
      })
      .messages({ ...anyWrong(IBAN_SHAPE), "string.max": IBAN_SHAPE, "iban.shape": IBAN_SHAPE, "account.shape": ACCOUNT_SHAPE }),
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

  private emptySchema = Joi.object({});

  validateTransfer(data: unknown) {
    return this.validate(this.transferSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const internationalTransferValidator = new InternationalTransferValidator();
