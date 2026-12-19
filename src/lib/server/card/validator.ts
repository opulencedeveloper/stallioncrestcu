import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { IPinBody } from "./interface";

class CardValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  // The PIN rules themselves are the service's (cardRules), so each
  // refusal names what is wrong. Here only the shape.
  private pinField = Joi.string().allow("").max(8).required().messages({ "any.required": "Enter a 4-digit PIN", "string.max": "Enter a 4-digit PIN" });

  private pinSchema = Joi.object<IPinBody>({
    password: Joi.string().max(config.password.maxLength).required().messages({
      "string.empty": "Password is required",
      "string.max": "Password is too long",
      "any.required": "Password is required",
    }),
    // Required only when two-step sign-in is on: the controller decides.
    code: this.mfaCodeField.optional(),
    pin: this.pinField,
    pinAgain: this.pinField,
  });

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validatePin(data: unknown) {
    return this.validate(this.pinSchema, data);
  }
}

export const cardValidator = new CardValidator();
