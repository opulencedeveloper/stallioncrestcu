import Joi from "joi";
import { AuditAction, AuditOutcome } from "../audit/enum";
import config from "../config";
import { calendarDate } from "../utils/calendar-date";
import { BaseValidator } from "../utils/validator";
import { IAuditQuery } from "./interface";

const DATE = "Enter a date as YYYY-MM-DD";
const STAFF_ID = new RegExp(`^[${config.accounts.publicIdAlphabet}]{${config.staff.audit.publicIdLength}}$`);
const date = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .custom((value: string, helpers) => (calendarDate.isValid(value) ? value : helpers.error("string.pattern.base")))
  .messages({ "string.pattern.base": DATE, "string.base": DATE, "string.empty": DATE });

// The audit log viewer's filters (D78). Unknown fields refused; every text
// field has a fixed shape, so nothing typed reaches a query as an operator.
class AuditLogValidator extends BaseValidator {
  private querySchema = Joi.object<IAuditQuery>({
    from: date,
    to: date,
    action: Joi.string()
      .valid(...Object.values(AuditAction))
      .messages({ "any.only": "Choose an action from the list", "string.base": "Choose an action from the list" }),
    outcome: Joi.string()
      .valid(...Object.values(AuditOutcome))
      .messages({ "any.only": "Choose an outcome", "string.base": "Choose an outcome" }),
    actor: Joi.string().pattern(STAFF_ID).messages({ "string.pattern.base": "Choose a staff member from the list", "string.base": "Choose a staff member from the list" }),
    member: Joi.string()
      .trim()
      .max(16)
      .pattern(/^[A-Za-z0-9-]+$/)
      .messages({ "string.pattern.base": "Enter a Member number", "string.max": "Enter a Member number", "string.base": "Enter a Member number" }),
    cursor: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).messages({ "number.base": "That page doesn't exist", "number.min": "That page doesn't exist", "number.integer": "That page doesn't exist" }),
  });

  private emptySchema = Joi.object({});

  validateQuery(data: unknown) {
    return this.validate(this.querySchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const auditLogValidator = new AuditLogValidator();
