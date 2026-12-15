import Joi from "joi";
import config from "../config";
import { IMfaCodeInput } from "../mfa/interface";
import { BaseValidator } from "../utils/validator";
import { IStaffSignInInput } from "./interface";

class StaffValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  private signInSchema = Joi.object<IStaffSignInInput>({
    email: Joi.string().trim().lowercase().email({ tlds: false }).max(254).required().messages({
      "string.empty": "Email is required",
      "string.email": "Enter a valid email address",
      "string.max": "Email is too long",
      "any.required": "Email is required",
    }),
    password: Joi.string().max(config.password.maxLength).required().messages({
      "string.empty": "Password is required",
      "string.max": "Email or password is incorrect.",
      "any.required": "Password is required",
    }),
  });

  private codeSchema = Joi.object<IMfaCodeInput>({ code: this.mfaCodeField });

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateSignIn(data: unknown) {
    return this.validate(this.signInSchema, data);
  }

  validateCode(data: unknown) {
    return this.validate(this.codeSchema, data);
  }
}

export const staffValidator = new StaffValidator();
