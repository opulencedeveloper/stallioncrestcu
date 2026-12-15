import Joi from "joi";
import { BaseValidator } from "../utils/validator";

class SessionValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  private paramsSchema = Joi.object<{ id: string }>({
    id: Joi.string().hex().length(24).required().messages({
      "string.hex": "That session id isn't valid",
      "string.length": "That session id isn't valid",
    }),
  });

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateParams(data: unknown) {
    return this.validate(this.paramsSchema, data);
  }
}

export const sessionValidator = new SessionValidator();
