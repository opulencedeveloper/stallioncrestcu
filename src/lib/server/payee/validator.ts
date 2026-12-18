import Joi from "joi";
import config from "../config";
import { NOT_PLAIN_TEXT } from "../utils/plain-text";
import { BaseValidator } from "../utils/validator";
import { IAddPayeeBody } from "./interface";

const { maxNicknameLength } = config.payees;

class PayeeValidator extends BaseValidator {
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

  // No field for a name, an address or an account number, on purpose
  // (D52): anything else in the body is refused.
  private addSchema = Joi.object<IAddPayeeBody>({
    billerId: this.idField("Choose a biller"),
    accountId: this.idField("Choose an account"),
    nickname: this.nicknameField,
  });

  private nicknameSchema = Joi.object<{ nickname: string }>({ nickname: this.nicknameField.required() });

  private emptySchema = Joi.object({});

  validateAdd(data: unknown) {
    return this.validate(this.addSchema, data);
  }

  validateNickname(data: unknown) {
    return this.validate(this.nicknameSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const payeeValidator = new PayeeValidator();
