import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { PastActivityDirection } from "./enum";
import { IFinishPastActivityInput, IPastActivityInput } from "./interface";

const { maxAmountCents, maxDescriptionLength } = config.staff.pastActivity;
const ACCOUNT = "Choose the account";
const DIRECTION = "Choose credit or debit";
const AMOUNT = "Enter an amount above $0.00, in whole cents";
const AMOUNT_MAX = "An entry can be up to $100,000.00";
const DATE = "Enter the date as YYYY-MM-DD";
const DESCRIPTION = "Enter a description";

// Past activity a Manager adds (owner, 2026-12-25). Unknown fields are
// refused; the service checks the date against the account.
class PastActivityValidator extends BaseValidator {
  private accountField = Joi.string().max(64).required().messages({ "any.required": ACCOUNT, "string.empty": ACCOUNT, "string.base": ACCOUNT, "string.max": ACCOUNT });

  private postSchema = Joi.object<IPastActivityInput>({
    accountId: this.accountField,
    direction: Joi.string()
      .valid(...Object.values(PastActivityDirection))
      .required()
      .messages({ "any.required": DIRECTION, "any.only": DIRECTION, "string.base": DIRECTION, "string.empty": DIRECTION }),
    // strict(): "100" is text, not an amount.
    amountCents: Joi.number()
      .strict()
      .integer()
      .min(1)
      .max(maxAmountCents)
      .required()
      .messages({ "any.required": AMOUNT, "number.base": AMOUNT, "number.integer": AMOUNT, "number.min": AMOUNT, "number.max": AMOUNT_MAX, "number.unsafe": AMOUNT, "number.infinity": AMOUNT }),
    date: Joi.string()
      .pattern(/^\d{4}-\d{2}-\d{2}$/)
      .required()
      .messages({ "any.required": DATE, "string.empty": DATE, "string.pattern.base": DATE, "string.base": DATE }),
    description: Joi.string()
      .trim()
      .max(maxDescriptionLength)
      // Plain text: no angle brackets or control characters.
      .pattern(/^[^<>\p{Cc}]+$/u)
      .required()
      .messages({
        "any.required": DESCRIPTION,
        "string.empty": DESCRIPTION,
        "string.base": DESCRIPTION,
        "string.max": `Keep the description under ${maxDescriptionLength} characters`,
        "string.pattern.base": "Use letters, numbers and common punctuation only",
      }),
  });

  private finishSchema = Joi.object<IFinishPastActivityInput>({ accountId: this.accountField });

  validatePost(data: unknown) {
    return this.validate(this.postSchema, data);
  }

  // The form's address takes no query.
  validateEmpty(data: unknown) {
    return this.validate(Joi.object({}), data);
  }

  validateFinish(data: unknown) {
    return this.validate(this.finishSchema, data);
  }
}

export const pastActivityValidator = new PastActivityValidator();
