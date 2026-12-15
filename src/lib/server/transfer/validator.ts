import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { IInternalTransferBody, IP2pTransferBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
const { maxNoteLength } = config.transfers;

// Characters that aren't text: control characters and line breaks, marks
// that turn the reading direction around (they could make one amount look
// like another), and invisible ones.
const NOT_PLAIN_TEXT = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/u;

class TransferValidator extends BaseValidator {
  // Any text: an unknown id gets the same 404 as someone else's account.
  private accountField = (message: string) => Joi.string().max(64).required().messages({ "any.required": message, "string.empty": message });

  // strict(): "100" is text, not an amount.
  private amountField = Joi.number()
    .strict()
    .integer()
    .min(1)
    .required()
    .messages({
      "any.required": AMOUNT_FORMAT,
      "number.base": AMOUNT_FORMAT,
      "number.integer": AMOUNT_FORMAT,
      "number.min": AMOUNT_FORMAT,
      "number.unsafe": AMOUNT_FORMAT,
      "number.infinity": AMOUNT_FORMAT,
    });

  private noteField = Joi.string()
    .trim()
    .max(maxNoteLength)
    .custom((value: string, helpers) => (NOT_PLAIN_TEXT.test(value) ? helpers.error("note.plain") : value))
    .messages({
      "string.empty": "Leave the note out when there is none",
      "string.max": `A note can have up to ${maxNoteLength} characters`,
      "note.plain": "The note can only be plain text on one line",
    });

  private internalSchema = Joi.object<IInternalTransferBody>({
    fromAccountId: this.accountField("Choose the account to send from"),
    toAccountId: this.accountField("Choose the account to send to"),
    amountCents: this.amountField,
  });

  private p2pSchema = Joi.object<IP2pTransferBody>({
    fromAccountId: this.accountField("Choose the account to send from"),
    confirmation: Joi.string().max(128).required().messages({ "any.required": "Find the member first", "string.empty": "Find the member first" }),
    amountCents: this.amountField,
    note: this.noteField,
  });

  // No format check: a malformed number is simply not found (D42).
  private recipientSchema = Joi.object<{ recipient: string }>({
    recipient: Joi.string().trim().max(254).required().messages({
      "any.required": "Enter an email or a Member number",
      "string.empty": "Enter an email or a Member number",
      "string.max": "Enter an email or a Member number",
    }),
  });

  validateInternal(data: unknown) {
    return this.validate(this.internalSchema, data);
  }

  validateP2p(data: unknown) {
    return this.validate(this.p2pSchema, data);
  }

  validateRecipient(data: unknown) {
    return this.validate(this.recipientSchema, data);
  }
}

export const transferValidator = new TransferValidator();
