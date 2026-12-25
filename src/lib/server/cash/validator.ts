import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { CashDirection, CashRejectReason, CashView } from "./enum";
import { IApproveCashInput, ICashListQuery, ICashQuoteQuery, IPostCashInput, IRejectCashInput } from "./interface";

const REASON = "Choose a reason";
const NOTE_NEEDED = "Add a note when the reason is Other";
const AMOUNT = "Enter an amount above $0.00, in whole cents";
const AMOUNT_MAX = "That amount is too large.";
const AMOUNT_MAX_DEPOSIT = "That amount is too large.";
const ID_CHECK = "Check the member's ID before paying out cash.";
const { maxNoteLength, publicIdLength } = config.staff.cash;
const PUBLIC_ID = new RegExp(`^[${config.accounts.publicIdAlphabet}]+$`);

// The public id has a fixed shape: anything else is refused before any
// query (§9).
export const CASH_REQUEST_ID_PATTERN = new RegExp(`^[${config.accounts.publicIdAlphabet}]{${publicIdLength}}$`);

// Cash at the counter (D104-D108). The one amount a staff member types:
// `amountCents`, the cash handed over or paid out (owner, Phase 7C: the
// only field added to D80's list). Never a balance. Unknown fields refused.
class CashValidator extends BaseValidator {
  private publicIdField = (message: string) => Joi.string().max(64).pattern(PUBLIC_ID).required().messages({ "any.required": message, "string.empty": message, "string.base": message, "string.pattern.base": message, "string.max": message });

  private optionalNote = Joi.string()
    .trim()
    .allow("", null)
    .max(maxNoteLength)
    .messages({ "string.max": `Keep the note under ${maxNoteLength} characters`, "string.base": "The note must be text" });

  private noteField = this.optionalNote.when("reason", {
    is: "other",
    then: Joi.string().trim().required().invalid("", null).messages({ "any.required": NOTE_NEEDED, "any.invalid": NOTE_NEEDED, "string.empty": NOTE_NEEDED }),
  });

  // Built on each request, so the limits are read when it is used.
  private get postSchema() {
    return Joi.object<IPostCashInput>({
      member: this.publicIdField("Choose a member"),
      accountId: this.publicIdField("Choose an account"),
      direction: Joi.string()
        .valid(...Object.values(CashDirection))
        .required()
        .messages({ "any.required": "Choose deposit or withdrawal", "any.only": "Choose deposit or withdrawal", "string.base": "Choose deposit or withdrawal" }),
      // Each direction's own most (owner, 2026-12-25: a deposit has no limit).
      amountCents: Joi.when("direction", {
        is: CashDirection.Withdrawal,
        then: Joi.number().integer().strict().min(1).max(config.staff.cash.withdrawal.perRequestCents).required().messages({ "number.max": AMOUNT_MAX }),
        otherwise: Joi.number().integer().strict().min(1).max(config.staff.cash.deposit.perRequestCents).required().messages({ "number.max": AMOUNT_MAX_DEPOSIT }),
      }).messages({ "any.required": AMOUNT, "number.base": AMOUNT, "number.integer": AMOUNT, "number.min": AMOUNT, "number.unsafe": AMOUNT }),
      note: this.optionalNote,
      // Required and true for a withdrawal; refused for a deposit (D108).
      idChecked: Joi.when("direction", {
        is: CashDirection.Withdrawal,
        then: Joi.boolean().strict().valid(true).required().messages({ "any.required": ID_CHECK, "any.only": ID_CHECK, "boolean.base": ID_CHECK }),
        otherwise: Joi.forbidden().messages({ "any.unknown": "Only a withdrawal asks for the ID check" }),
      }),
    });
  }

  private approveSchema = Joi.object<IApproveCashInput>({ note: this.optionalNote });

  private rejectSchema = Joi.object<IRejectCashInput>({
    reason: Joi.string()
      .valid(...Object.values(CashRejectReason))
      .required()
      .messages({ "any.required": REASON, "any.only": REASON, "string.base": REASON, "string.empty": REASON }),
    note: this.noteField,
  });

  private emptySchema = Joi.object({});

  private listSchema = Joi.object<ICashListQuery>({
    view: Joi.string()
      .valid(...Object.values(CashView))
      .default(CashView.Mine)
      .messages({ "any.only": "Choose which requests to see", "string.base": "Choose which requests to see" }),
    cursor: Joi.string().pattern(CASH_REQUEST_ID_PATTERN).messages({ "string.pattern.base": "That page doesn't exist", "string.base": "That page doesn't exist" }),
  });

  private quoteSchema = Joi.object<ICashQuoteQuery>({ member: this.publicIdField("Choose a member") });

  validatePost(data: unknown) {
    return this.validate(this.postSchema, data);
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

  validateQuote(data: unknown) {
    return this.validate(this.quoteSchema, data);
  }

  isRequestId(id: string) {
    return CASH_REQUEST_ID_PATTERN.test(id);
  }
}

export const cashValidator = new CashValidator();
