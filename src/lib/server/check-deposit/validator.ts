import Joi from "joi";
import { formatCents } from "../../../utils/money";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { CheckRejectReason } from "./enum";
import { IApproveCheckBody, IMakeCheckBody, IRejectCheckBody, ISubmitCheckBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";

class CheckDepositValidator extends BaseValidator {
  // Any text: an unknown id gets the same answer as someone else's.
  private idField = (message: string) => Joi.string().max(64).required().messages({ "any.required": message, "string.empty": message, "string.base": message });

  // strict(): "100" is text, not an amount.
  private amountField = Joi.number()
    .strict()
    .integer()
    .min(1)
    .required()
    .messages({ "any.required": AMOUNT_FORMAT, "number.base": AMOUNT_FORMAT, "number.integer": AMOUNT_FORMAT, "number.min": AMOUNT_FORMAT, "number.unsafe": AMOUNT_FORMAT, "number.infinity": AMOUNT_FORMAT });

  private submitSchema = Joi.object<ISubmitCheckBody>({
    accountId: this.idField("Choose the account for the deposit"),
    amountCents: this.amountField,
    checkId: this.idField("Get a check to deposit first"),
  });

  // From $0.01 to $5,000.00.
  private makeSchema = Joi.object<IMakeCheckBody>({
    amountCents: this.amountField.max(config.checkDeposits.perCheckCents).messages({ "number.max": `A check can be up to ${formatCents(config.checkDeposits.perCheckCents)}` }),
  });

  private pageSchema = Joi.object<{ page?: number }>({ page: Joi.number().integer().min(1).max(10_000).messages({ "number.base": "Page must be a number" }) });

  private emptySchema = Joi.object({});

  private approveSchema = Joi.object<IApproveCheckBody>({ amountCents: this.amountField });

  private rejectSchema = Joi.object<IRejectCheckBody>({
    reason: Joi.string()
      .valid(...Object.values(CheckRejectReason))
      .required()
      .messages({ "any.required": "Choose a reason", "any.only": "Choose a reason", "string.base": "Choose a reason" }),
    note: Joi.string().allow("").max(config.checkDeposits.maxNoteLength).messages({ "string.max": `Keep the note under ${config.checkDeposits.maxNoteLength} characters`, "string.base": "The note must be text" }),
  });

  validateSubmit(data: unknown) {
    return this.validate(this.submitSchema, data);
  }

  validateMake(data: unknown) {
    return this.validate(this.makeSchema, data);
  }

  validatePage(data: unknown) {
    return this.validate(this.pageSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateApprove(data: unknown) {
    return this.validate(this.approveSchema, data);
  }

  validateReject(data: unknown) {
    return this.validate(this.rejectSchema, data);
  }
}

export const checkDepositValidator = new CheckDepositValidator();
