import Joi from "joi";
import config from "../config";
import { utils } from "./index";
import { MessageResponse } from "./enum";

const { alphabet, groupLength } = config.mfa.recoveryCodes;
const RECOVERY_GROUP = `[${alphabet}]{${groupLength}}`;
const MFA_CODE_PATTERN = new RegExp(`^(\\d{${config.mfa.digits}}|${RECOVERY_GROUP}-?${RECOVERY_GROUP})$`, "i");
const MFA_CODE_FORMAT = "Enter the 6-digit code, or a recovery code like ABCDE-23456";

// Unknown fields are rejected, not dropped (CONVENTIONS.md §5, C1): a
// request with an extra field answers 400 ("\"x\" is not allowed").
export class BaseValidator {
  // A 6-digit code or a recovery code ("K7QF2-MXP4T"). Spaces people copy
  // along ("123 456") are dropped.
  protected mfaCodeField = Joi.string()
    .max(32)
    .replace(/\s/g, "")
    .pattern(MFA_CODE_PATTERN)
    .required()
    .messages({
      "string.empty": "Code is required",
      "string.max": MFA_CODE_FORMAT,
      "string.pattern.base": MFA_CODE_FORMAT,
      "any.required": "Code is required",
    });

  protected validate<T>(schema: Joi.ObjectSchema<T>, data: unknown) {
    const { error, value } = schema.validate(data, {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: false,
      convert: true,
      // Missing or malformed bodies reach here as null (see parseJsonBody).
      messages: { "object.base": "Request body must be a JSON object" },
    });

    if (error) {
      return {
        valid: false as const,
        response: utils.customResponse({
          status: 400,
          message: MessageResponse.Error,
          description: error.details[0].message,
          data: error.details.map((detail) => ({
            field: detail.path.join("."),
            message: detail.message,
          })),
        }),
      };
    }

    return { valid: true as const, value: value as T };
  }
}
