import Joi from "joi";
import { BaseValidator } from "../utils/validator";

// Account ids aren't checked here: a malformed one gets the same 404 as
// one that doesn't exist or belongs to someone else (SEC-009).
class AccountValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  // strict(): "true" and 1 are not answers to a yes or no question.
  private overdraftProtectionSchema = Joi.object<{ enabled: boolean }>({
    enabled: Joi.boolean().strict().required().messages({ "any.required": "Choose on or off", "boolean.base": "Choose on or off" }),
  });

  validateOverdraftProtection(data: unknown) {
    return this.validate(this.overdraftProtectionSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const accountValidator = new AccountValidator();
