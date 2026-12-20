import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { ReversalRejectReason, ReversalReason, ReversalView } from "./enum";
import { IApproveReversalInput, IRejectReversalInput, IRequestReversalInput, IReversalListQuery } from "./interface";

const REASON = "Choose a reason";
const NOTE_NEEDED = "Add a note when the reason is Other";
const REFERENCE = "Enter the transaction's reference";
const { maxNoteLength, publicIdLength } = config.staff.reversals;
const { referenceAlphabet, referenceLength } = config.ledger;

// The reference and the public id have fixed shapes: anything else is
// refused before any query (§9).
export const REFERENCE_PATTERN = new RegExp(`^[${referenceAlphabet}]{${referenceLength}}$`);
export const REQUEST_ID_PATTERN = new RegExp(`^[${config.accounts.publicIdAlphabet}]{${publicIdLength}}$`);

// Staff reversal requests (D75). No field carries an amount or a balance:
// a reversal is the whole journal. Unknown fields refused.
class ReversalValidator extends BaseValidator {
  private referenceField = Joi.string().trim().uppercase().pattern(REFERENCE_PATTERN).required().messages({
    "any.required": REFERENCE,
    "string.empty": REFERENCE,
    "string.base": REFERENCE,
    "string.pattern.base": REFERENCE,
  });

  private reasonField = (values: string[]) =>
    Joi.string()
      .valid(...values)
      .required()
      .messages({ "any.required": REASON, "any.only": REASON, "string.base": REASON, "string.empty": REASON });

  // Staff only. "other" needs one.
  private noteField = Joi.string()
    .trim()
    .allow("", null)
    .max(maxNoteLength)
    .when("reason", { is: "other", then: Joi.string().trim().required().invalid("", null).messages({ "any.required": NOTE_NEEDED, "any.invalid": NOTE_NEEDED, "string.empty": NOTE_NEEDED }) })
    .messages({ "string.max": `Keep the note under ${maxNoteLength} characters`, "string.base": "The note must be text" });

  private optionalNote = Joi.string()
    .trim()
    .allow("", null)
    .max(maxNoteLength)
    .messages({ "string.max": `Keep the note under ${maxNoteLength} characters`, "string.base": "The note must be text" });

  private quoteSchema = Joi.object<{ reference: string }>({ reference: this.referenceField });

  private requestSchema = Joi.object<IRequestReversalInput>({ reference: this.referenceField, reason: this.reasonField(Object.values(ReversalReason)), note: this.noteField });

  private approveSchema = Joi.object<IApproveReversalInput>({ note: this.optionalNote });

  private rejectSchema = Joi.object<IRejectReversalInput>({ reason: this.reasonField(Object.values(ReversalRejectReason)), note: this.noteField });

  private emptySchema = Joi.object({});

  private listSchema = Joi.object<IReversalListQuery>({
    view: Joi.string()
      .valid(...Object.values(ReversalView))
      .default(ReversalView.Mine)
      .messages({ "any.only": "Choose which requests to see", "string.base": "Choose which requests to see" }),
    cursor: Joi.string().pattern(REQUEST_ID_PATTERN).messages({ "string.pattern.base": "That page doesn't exist", "string.base": "That page doesn't exist" }),
  });

  validateQuote(data: unknown) {
    return this.validate(this.quoteSchema, data);
  }

  validateRequest(data: unknown) {
    return this.validate(this.requestSchema, data);
  }

  validateApprove(data: unknown) {
    return this.validate(this.approveSchema, data);
  }

  validateReject(data: unknown) {
    return this.validate(this.rejectSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateList(data: unknown) {
    return this.validate(this.listSchema, data);
  }

  isRequestId(id: string) {
    return REQUEST_ID_PATTERN.test(id);
  }
}

export const reversalValidator = new ReversalValidator();
