import Joi from "joi";
import config from "../config";
import { REFERENCE_PATTERN } from "../reversal/validator";
import { BaseValidator } from "../utils/validator";
import { DisputeOutcome, DisputeReason, ProvisionalCreditReason, ResolveForCreditUnionReason, ResolveForMemberReason } from "./enum";
import { IDisputeQuoteQuery, IProvisionalCreditInput, IResolveDisputeInput, ISubmitDisputeInput } from "./interface";

const REASON = "Choose a reason";
const NOTE_NEEDED = "Add a note when the reason is Other";
const REFERENCE = "Enter the transaction's reference";
const ACCOUNT = "Choose the account";
const AMOUNT = "Enter the amount you dispute";
const DESCRIBE = "Tell us what went wrong";
const { maxNoteLength } = config.staff.disputes;
const { maxDescriptionLength, publicIdLength } = config.disputes;

export const DISPUTE_ID_PATTERN = new RegExp(`^[${config.accounts.publicIdAlphabet}]{${publicIdLength}}$`);
const ACCOUNT_ID_PATTERN = new RegExp(`^[${config.accounts.publicIdAlphabet}]{${config.accounts.publicIdLength}}$`);

// Member disputes (D76) and staff resolution (D77). Unknown fields refused.
// The member's amount is checked against the entry in the service; no
// field anywhere carries a balance.
class DisputeValidator extends BaseValidator {
  private referenceField = Joi.string().trim().uppercase().pattern(REFERENCE_PATTERN).required().messages({
    "any.required": REFERENCE,
    "string.empty": REFERENCE,
    "string.base": REFERENCE,
    "string.pattern.base": REFERENCE,
  });

  private accountField = Joi.string().pattern(ACCOUNT_ID_PATTERN).required().messages({ "any.required": ACCOUNT, "string.empty": ACCOUNT, "string.base": ACCOUNT, "string.pattern.base": ACCOUNT });

  private reasonField = (values: string[]) =>
    Joi.string()
      .valid(...values)
      .required()
      .messages({ "any.required": REASON, "any.only": REASON, "string.base": REASON, "string.empty": REASON });

  private noteField = Joi.string()
    .trim()
    .allow("", null)
    .max(maxNoteLength)
    .when("reason", { is: "other", then: Joi.string().trim().required().invalid("", null).messages({ "any.required": NOTE_NEEDED, "any.invalid": NOTE_NEEDED, "string.empty": NOTE_NEEDED }) })
    .messages({ "string.max": `Keep the note under ${maxNoteLength} characters`, "string.base": "The note must be text" });

  private quoteSchema = Joi.object<IDisputeQuoteQuery>({ accountId: this.accountField, reference: this.referenceField });

  private submitSchema = Joi.object<ISubmitDisputeInput>({
    accountId: this.accountField,
    reference: this.referenceField,
    reason: this.reasonField(Object.values(DisputeReason)),
    // strict(): "100" is text, not an amount.
    amountCents: Joi.number().strict().integer().min(1).max(Number.MAX_SAFE_INTEGER).required().messages({
      "any.required": AMOUNT,
      "number.base": AMOUNT,
      "number.integer": AMOUNT,
      "number.min": AMOUNT,
      "number.max": AMOUNT,
    }),
    description: Joi.string()
      .trim()
      .min(1)
      .max(maxDescriptionLength)
      .required()
      .messages({ "any.required": DESCRIBE, "string.empty": DESCRIBE, "string.min": DESCRIBE, "string.base": DESCRIBE, "string.max": `Keep it under ${maxDescriptionLength} characters` }),
  });

  private creditSchema = Joi.object<IProvisionalCreditInput>({ reason: this.reasonField(Object.values(ProvisionalCreditReason)), note: this.noteField });

  // The reason's list depends on the outcome.
  private resolveSchema = Joi.object<IResolveDisputeInput>({
    outcome: Joi.string()
      .valid(...Object.values(DisputeOutcome))
      .required()
      .messages({ "any.required": "Choose the outcome", "any.only": "Choose the outcome", "string.base": "Choose the outcome", "string.empty": "Choose the outcome" }),
    reason: Joi.when("outcome", {
      is: DisputeOutcome.Member,
      then: this.reasonField(Object.values(ResolveForMemberReason)),
      otherwise: this.reasonField(Object.values(ResolveForCreditUnionReason)),
    }),
    note: this.noteField,
  });

  private emptySchema = Joi.object({});

  private cursorSchema = Joi.object<{ cursor?: string }>({
    cursor: Joi.string().pattern(DISPUTE_ID_PATTERN).messages({ "string.pattern.base": "That page doesn't exist", "string.base": "That page doesn't exist" }),
  });

  validateQuote(data: unknown) {
    return this.validate(this.quoteSchema, data);
  }

  validateSubmit(data: unknown) {
    return this.validate(this.submitSchema, data);
  }

  validateCredit(data: unknown) {
    return this.validate(this.creditSchema, data);
  }

  validateResolve(data: unknown) {
    return this.validate(this.resolveSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateCursor(data: unknown) {
    return this.validate(this.cursorSchema, data);
  }

  isDisputeId(id: string) {
    return DISPUTE_ID_PATTERN.test(id);
  }
}

export const disputeValidator = new DisputeValidator();
