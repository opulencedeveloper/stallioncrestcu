import Joi from "joi";
import config from "../config";
import { BaseValidator } from "../utils/validator";
import { IMfaCodeInput, IPasswordAndCodeInput, IPasswordInput } from "./interface";

class MfaValidator extends BaseValidator {
  private emptySchema = Joi.object({});

  private passwordField = Joi.string().max(config.password.maxLength).required().messages({
    "string.empty": "Password is required",
    "string.max": "Password is too long",
    "any.required": "Password is required",
  });

  private setupSchema = Joi.object<IPasswordInput>({ password: this.passwordField });

  private confirmSchema = Joi.object<IMfaCodeInput>({ code: this.mfaCodeField });

  private passwordAndCodeSchema = Joi.object<IPasswordAndCodeInput>({ password: this.passwordField, code: this.mfaCodeField });

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }

  validateSetup(data: unknown) {
    return this.validate(this.setupSchema, data);
  }

  validateConfirm(data: unknown) {
    return this.validate(this.confirmSchema, data);
  }

  validatePasswordAndCode(data: unknown) {
    return this.validate(this.passwordAndCodeSchema, data);
  }
}

export const mfaValidator = new MfaValidator();
