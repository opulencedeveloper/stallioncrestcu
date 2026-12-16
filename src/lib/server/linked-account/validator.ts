import Joi from "joi";
import config from "../config";
import { NOT_PLAIN_TEXT } from "../utils/plain-text";
import { BaseValidator } from "../utils/validator";
import { ILinkBody, INicknameBody } from "./interface";

const { maxNicknameLength } = config.linkedAccounts;

class LinkedAccountValidator extends BaseValidator {
  // Any text: an unknown id is simply not found.
  private idField = (message: string) => Joi.string().max(64).required().messages({ "any.required": message, "string.empty": message });

  private nicknameField = Joi.string()
    .trim()
    .allow("")
    .max(maxNicknameLength)
    .custom((value: string, helpers) => (NOT_PLAIN_TEXT.test(value) ? helpers.error("nickname.plain") : value))
    .messages({
      "string.max": `A nickname can have up to ${maxNicknameLength} characters`,
      "nickname.plain": "A nickname can only be plain text on one line",
      "any.required": "Enter a nickname, or leave it empty to take it away",
    });

  // No field for an account or routing number, on purpose (D51): anything
  // else in the body is refused.
  private linkSchema = Joi.object<ILinkBody>({
    bankId: this.idField("Choose a bank"),
    accountId: this.idField("Choose an account"),
    nickname: this.nicknameField,
  });

  private nicknameSchema = Joi.object<INicknameBody>({ nickname: this.nicknameField.required() });

  private emptySchema = Joi.object({});

  validateLink(data: unknown) {
    return this.validate(this.linkSchema, data);
  }

  validateNickname(data: unknown) {
    return this.validate(this.nicknameSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const linkedAccountValidator = new LinkedAccountValidator();
