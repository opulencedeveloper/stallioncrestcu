import Joi from "joi";
import config from "../config";
import { TransferKind } from "../transfer/enum";
import { NOT_PLAIN_TEXT } from "../utils/plain-text";
import { BaseValidator } from "../utils/validator";
import { LAST_DAY, ScheduleEndType, ScheduleFrequency } from "./enum";
import { IScheduleBody, IScheduleChangeBody } from "./interface";

const AMOUNT_FORMAT = "Enter an amount above $0.00, in whole cents";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const { maxCount } = config.schedules;
const { maxNoteLength } = config.transfers;

// Which fields each kind takes: the fields of its own transfer (D54).
// Transfers abroad can't be scheduled (owner, 2026-12-25).
const FIELDS: Record<Exclude<TransferKind, TransferKind.International>, string[]> = {
  [TransferKind.Internal]: ["fromAccountId", "toAccountId"],
  [TransferKind.P2p]: ["fromAccountId", "confirmation", "note"],
  [TransferKind.ExternalOut]: ["accountId", "linkedAccountId"],
  [TransferKind.ExternalIn]: ["accountId", "linkedAccountId"],
  [TransferKind.BillPay]: ["accountId", "payeeId"],
};
const OPTIONAL = ["note"];
const ALL = [...new Set(Object.values(FIELDS).flat())];
const SCHEDULABLE = Object.keys(FIELDS) as (keyof typeof FIELDS)[];

class ScheduleValidator extends BaseValidator {
  private idField = (message: string) => Joi.string().max(128).messages({ "any.required": message, "string.empty": message, "string.base": message });

  private amountField = Joi.number().strict().integer().min(1).messages({
    "any.required": AMOUNT_FORMAT,
    "number.base": AMOUNT_FORMAT,
    "number.integer": AMOUNT_FORMAT,
    "number.min": AMOUNT_FORMAT,
    "number.unsafe": AMOUNT_FORMAT,
    "number.infinity": AMOUNT_FORMAT,
  });

  private dateField = (message: string) => Joi.string().pattern(DATE).messages({ "any.required": message, "string.empty": message, "string.pattern.base": message, "string.base": message });

  private monthDayField = Joi.alternatives()
    .try(Joi.number().strict().integer().min(1).max(28), Joi.string().valid(LAST_DAY))
    .messages({ "alternatives.match": "Choose a day from 1 to 28, or the last day", "any.required": "Choose a day of the month" });

  private endField = Joi.object({
    type: Joi.string()
      .valid(...Object.values(ScheduleEndType))
      .required()
      .messages({ "any.only": "Choose when it ends", "any.required": "Choose when it ends", "string.base": "Choose when it ends" }),
    count: Joi.when("type", {
      is: ScheduleEndType.Count,
      then: Joi.number().strict().integer().min(1).max(maxCount).required(),
      otherwise: Joi.forbidden(),
    }).messages({ "number.base": `Enter a number from 1 to ${maxCount}`, "number.min": `Enter a number from 1 to ${maxCount}`, "number.max": `Enter a number from 1 to ${maxCount}`, "number.integer": `Enter a number from 1 to ${maxCount}`, "any.required": `Enter a number from 1 to ${maxCount}` }),
    date: Joi.when("type", { is: ScheduleEndType.Date, then: this.dateField("Choose the end date").required(), otherwise: Joi.forbidden() }),
  });

  private noteField = Joi.string()
    .trim()
    .max(maxNoteLength)
    .custom((value: string, helpers) => (NOT_PLAIN_TEXT.test(value) ? helpers.error("note.plain") : value))
    .messages({
      "string.empty": "Leave the note out when there is none",
      "string.max": `A note can have up to ${maxNoteLength} characters`,
      "note.plain": "The note can only be plain text on one line",
    });

  private createSchema = Joi.object<IScheduleBody>({
    kind: Joi.string()
      .valid(...SCHEDULABLE)
      .required()
      .messages({ "any.only": "Choose what to schedule", "any.required": "Choose what to schedule", "string.base": "Choose what to schedule" }),
    // Each kind's own fields are required, and the others refused.
    ...Object.fromEntries(
      ALL.map((field) => {
        const base = field === "note" ? this.noteField : this.idField(MESSAGES[field]);
        const kinds = SCHEDULABLE.filter((kind) => FIELDS[kind].includes(field));
        return [field, Joi.when("kind", { is: Joi.valid(...kinds), then: OPTIONAL.includes(field) ? base : base.required(), otherwise: Joi.forbidden() })];
      }),
    ),
    amountCents: this.amountField.required(),
    frequency: Joi.string()
      .valid(...Object.values(ScheduleFrequency))
      .required()
      .messages({ "any.only": "Choose how often", "any.required": "Choose how often", "string.base": "Choose how often" }),
    monthDay: Joi.when("frequency", { is: ScheduleFrequency.Monthly, then: this.monthDayField.required(), otherwise: Joi.forbidden() }),
    startDate: this.dateField("Choose the first date").required(),
    end: Joi.when("frequency", { is: ScheduleFrequency.Once, then: Joi.forbidden(), otherwise: this.endField.required().messages({ "any.required": "Choose when it ends" }) }),
  });

  private changeSchema = Joi.object<IScheduleChangeBody>({
    amountCents: this.amountField,
    nextDate: this.dateField("Choose the next date"),
    monthDay: this.monthDayField,
    end: this.endField,
  })
    .or("amountCents", "nextDate", "monthDay", "end")
    .messages({ "object.missing": "Change the amount, the next date or the end" });

  private emptySchema = Joi.object({});

  validateCreate(data: unknown) {
    return this.validate(this.createSchema, data);
  }

  validateChange(data: unknown) {
    return this.validate(this.changeSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

const MESSAGES: Record<string, string> = {
  fromAccountId: "Choose the account to send from",
  toAccountId: "Choose the account to send to",
  confirmation: "Find the member first",
  accountId: "Choose your account here",
  linkedAccountId: "Choose your account at the other bank",
  payeeId: "Choose who to pay",
};

export const scheduleValidator = new ScheduleValidator();
