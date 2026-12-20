import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { HoldReleaseReason, StaffHoldReason } from "./enum";
import { IPlaceStaffHoldInput, IReleaseHoldInput } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
const REASON = "Choose a reason";
const NOTE_NEEDED = "Add a note when the reason is Other";
const DATE_FORMAT = "Enter the date as YYYY-MM-DD";
const { maxNoteLength } = config.staff.holds;

// Staff holds (D69, D70). The note is staff-only; "other" needs one.
class HoldValidator extends BaseValidator {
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

  private placeSchema = Joi.object<IPlaceStaffHoldInput>({
    accountId: Joi.string().max(64).required().messages({ "any.required": "Choose the account", "string.empty": "Choose the account", "string.base": "Choose the account" }),
    // strict(): "100" is text, not an amount.
    amountCents: Joi.number()
      .strict()
      .integer()
      .min(1)
      .required()
      .messages({ "any.required": AMOUNT_FORMAT, "number.base": AMOUNT_FORMAT, "number.integer": AMOUNT_FORMAT, "number.min": AMOUNT_FORMAT, "number.unsafe": AMOUNT_FORMAT, "number.infinity": AMOUNT_FORMAT }),
    reason: this.reasonField(Object.values(StaffHoldReason)),
    note: this.noteField,
    until: Joi.string()
      .allow("", null)
      .pattern(/^\d{4}-\d{2}-\d{2}$/)
      .messages({ "string.pattern.base": DATE_FORMAT, "string.base": DATE_FORMAT }),
  });

  private releaseSchema = Joi.object<IReleaseHoldInput>({
    reason: this.reasonField(Object.values(HoldReleaseReason)),
    note: this.noteField,
  });

  validatePlace(data: unknown) {
    return this.validate(this.placeSchema, data);
  }

  validateRelease(data: unknown) {
    return this.validate(this.releaseSchema, data);
  }
}

export const holdValidator = new HoldValidator();
