import Joi from "joi";
import config from "../config";
import { NOT_PLAIN_TEXT } from "../utils/plain-text";
import { BaseValidator } from "../utils/validator";
import { IExternalTransferBody } from "../external-transfer/interface";
import { TransferKind, TransferStatus } from "./enum";
import { IInternalTransferBody, IP2pTransferBody, ITransferQuery } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
const { maxNoteLength } = config.transfers;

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

  private externalSchema = Joi.object<IExternalTransferBody>({
    kind: Joi.string().valid(TransferKind.ExternalOut, TransferKind.ExternalIn).required().messages({
      "any.required": "Choose to send or to bring money",
      "any.only": "Choose to send or to bring money",
      "string.base": "Choose to send or to bring money",
    }),
    accountId: this.accountField("Choose your account here"),
    linkedAccountId: this.accountField("Choose your account at the other bank"),
    amountCents: this.amountField,
  });

  private querySchema = Joi.object<ITransferQuery>({
    kind: Joi.string().valid(...Object.values(TransferKind)).messages({ "any.only": "That kind of transfer doesn't exist" }),
    status: Joi.string().valid(...Object.values(TransferStatus)).messages({ "any.only": "That state doesn't exist" }),
    cursor: Joi.string().max(64),
  });

  private emptySchema = Joi.object({});

  // The dates of a transfer made on a later day, for a schedule (D54).
  private datesSchema = Joi.object<{ date?: string }>({
    date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).messages({ "string.pattern.base": "Choose a date", "string.empty": "Choose a date" }),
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

  validateExternal(data: unknown) {
    return this.validate(this.externalSchema, data);
  }

  validateQuery(data: unknown) {
    return this.validate(this.querySchema, data);
  }

  validateDatesQuery(data: unknown) {
    return this.validate(this.datesSchema, data);
  }

  // For the requests that take no fields.
  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateRecipient(data: unknown) {
    return this.validate(this.recipientSchema, data);
  }
}

export const transferValidator = new TransferValidator();
