import Joi from "joi";
import { linkedAccountDigits, routingDigits } from "../../../utils/linked-account-number";
import config from "../config";
import { NOT_PLAIN_TEXT } from "../utils/plain-text";
import { BaseValidator } from "../utils/validator";
import { LinkedAccountType } from "./enum";
import { ILinkBody, INicknameBody } from "./interface";

const { maxNicknameLength, maxBankNameLength } = config.linkedAccounts;

export const ROUTING_DIGITS = "A routing number has 9 digits.";
export const NUMBER_SHAPE = "An account number has 4 to 17 digits.";
export const BANK_NAME = "Enter the bank's name";
export const CHOOSE_TYPE = "Choose the type of account";
const anyWrong = (message: string) => ({ "any.required": message, "string.base": message, "string.empty": message });

class LinkedAccountValidator extends BaseValidator {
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

  // The bank as the member names it: plain text on one line.
  private bankNameField = Joi.string()
    .trim()
    .required()
    .max(maxBankNameLength)
    .custom((value: string, helpers) => (NOT_PLAIN_TEXT.test(value) ? helpers.error("bank.plain") : value))
    .messages({
      ...anyWrong(BANK_NAME),
      "string.max": `A bank's name can have up to ${maxBankNameLength} characters`,
      "bank.plain": "A bank's name can only be plain text on one line",
    });

  // 9 and 4 to 17 digits (src/utils/linked-account-number.ts). No message
  // repeats what was typed.
  private routingField = Joi.string()
    .required()
    .custom((value: string, helpers) => routingDigits(value) ?? helpers.error("routing.digits"))
    .messages({ ...anyWrong(ROUTING_DIGITS), "routing.digits": ROUTING_DIGITS });

  private accountNumberField = Joi.string()
    .required()
    .custom((value: string, helpers) => linkedAccountDigits(value) ?? helpers.error("number.shape"))
    .messages({ ...anyWrong(NUMBER_SHAPE), "number.shape": NUMBER_SHAPE });

  private linkSchema = Joi.object<ILinkBody>({
    bankName: this.bankNameField,
    routingNumber: this.routingField,
    type: Joi.valid(...Object.values(LinkedAccountType)).required().messages({ "any.required": CHOOSE_TYPE, "any.only": CHOOSE_TYPE }),
    accountNumber: this.accountNumberField,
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
