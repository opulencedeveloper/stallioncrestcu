import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { CheckImageSide, CheckRejectReason } from "./enum";
import { IApproveCheckBody, IRejectCheckBody, ISubmitCheckBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
const SIDE = "Say which side of the check this is";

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

  private sideField = Joi.string()
    .valid(...Object.values(CheckImageSide))
    .required()
    .messages({ "any.required": SIDE, "any.only": SIDE, "string.base": SIDE });

  private submitSchema = Joi.object<ISubmitCheckBody>({
    accountId: this.idField("Choose the account for the deposit"),
    amountCents: this.amountField,
    frontImageId: this.idField("Add the photo of the front of the check"),
    backImageId: this.idField("Add the photo of the back of the check"),
  });

  private sideSchema = Joi.object<{ side: CheckImageSide }>({ side: this.sideField });

  // Query text: converted, from $0.01 to $5,000.00.
  private sampleSchema = Joi.object<{ side: CheckImageSide; amountCents: number }>({
    side: this.sideField,
    amountCents: Joi.number()
      .integer()
      .min(1)
      .max(config.checkDeposits.perCheckCents)
      .required()
      .messages({ "any.required": AMOUNT_FORMAT, "number.base": AMOUNT_FORMAT, "number.integer": AMOUNT_FORMAT, "number.min": AMOUNT_FORMAT, "number.max": "The sample check can be up to $5,000.00" }),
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

  validateSide(data: unknown) {
    return this.validate(this.sideSchema, data);
  }

  validateSample(data: unknown) {
    return this.validate(this.sampleSchema, data);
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
