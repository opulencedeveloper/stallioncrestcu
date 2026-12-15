import Joi from "joi";
import { BaseValidator } from "../utils/validator";

class MemberValidator extends BaseValidator {
  // GET /members/me takes no query parameters.
  private meQuerySchema = Joi.object({});

  validateMeQuery(data: unknown) {
    return this.validate(this.meQuerySchema, data);
  }
}

export const memberValidator = new MemberValidator();
