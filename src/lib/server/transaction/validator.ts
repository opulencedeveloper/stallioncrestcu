import Joi from "joi";
import config from "../config";
import { JournalType } from "../ledger/enum";
import { calendarDate } from "../utils/calendar-date";
import { BaseValidator } from "../utils/validator";
import { TransactionDirection } from "./enum";
import { ITransactionFilters, ITransactionQuery } from "./interface";

const DATE_FORMAT = "Enter a date as YYYY-MM-DD";
const AMOUNT_FORMAT = "Amounts must be whole cents, 0 or more";

class TransactionValidator extends BaseValidator {
  private dateField = Joi.string()
    .custom((value: string, helpers) => (calendarDate.isValid(value) ? value : helpers.error("date.invalid")))
    .messages({ "date.invalid": DATE_FORMAT, "string.empty": DATE_FORMAT });

  private centsField = Joi.number()
    .integer()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER)
    .messages({ "number.base": AMOUNT_FORMAT, "number.integer": AMOUNT_FORMAT, "number.min": AMOUNT_FORMAT, "number.unsafe": AMOUNT_FORMAT });

  private filterFields = {
    search: Joi.string().trim().max(config.transactions.maxSearchLength).messages({
      "string.max": `Search for at most ${config.transactions.maxSearchLength} characters`,
      "string.empty": "Enter something to search for",
    }),
    type: Joi.string()
      .valid(...Object.values(JournalType))
      .messages({ "any.only": "That transaction type doesn't exist" }),
    direction: Joi.string()
      .valid(...Object.values(TransactionDirection))
      .messages({ "any.only": "Choose credit or debit" }),
    from: this.dateField,
    to: this.dateField,
    minCents: this.centsField,
    maxCents: this.centsField,
  };

  private filtersSchema = this.inOrder(Joi.object<ITransactionFilters>(this.filterFields));

  private querySchema = this.inOrder(
    Joi.object<ITransactionQuery>({
      ...this.filterFields,
      cursor: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).messages({ "number.base": "That page doesn't exist" }),
      limit: Joi.number().integer().min(1).max(config.transactions.maxPageSize).default(config.transactions.pageSize),
    }),
  );

  validateQuery(data: unknown) {
    return this.validate(this.querySchema, data);
  }

  validateFilters(data: unknown) {
    return this.validate(this.filtersSchema, data);
  }

  private inOrder<T extends ITransactionFilters>(schema: Joi.ObjectSchema<T>) {
    return schema
      .custom((value: T, helpers) => {
        if (value.from && value.to && value.from > value.to) return helpers.error("range.date");
        if (value.minCents !== undefined && value.maxCents !== undefined && value.minCents > value.maxCents) return helpers.error("range.amount");
        return value;
      })
      .messages({
        "range.date": "The first date must be on or before the last one",
        "range.amount": "The lowest amount can't be above the highest one",
      });
  }
}

export const transactionValidator = new TransactionValidator();
