import Joi from "joi";
import { BaseValidator } from "../utils/validator";

// Account ids aren't checked here: a malformed one gets the same 404 as
// one that doesn't exist or belongs to someone else (SEC-009).
class AccountValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const accountValidator = new AccountValidator();
