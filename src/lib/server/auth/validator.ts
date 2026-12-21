import Joi from "joi";
import config from "../config";
import { identityFields } from "../member/identity-fields";
import { BaseValidator } from "../utils/validator";
import { US_STATE_CODES } from "./constant";
import {
  IEmptyInput,
  IForgotPasswordInput,
  IMfaSignInInput,
  IResendCodeInput,
  IResetPasswordInput,
  ISignInInput,
  ISignUpInput,
  IVerifyEmailInput,
} from "./interface";

// Today minus `years`, as "YYYY-MM-DD" (UTC is close enough for an age
// check).
function isoDateYearsAgo(years: number) {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date.toISOString().slice(0, 10);
}

class AuthValidator extends BaseValidator {
  private emailField = Joi.string().trim().lowercase().email({ tlds: false }).max(254).required().messages({
    "string.empty": "Email is required",
    "string.email": "Enter a valid email address",
    "string.max": "Email is too long",
    "any.required": "Email is required",
  });

  private nameField = (label: string) =>
    Joi.string()
      .trim()
      .min(1)
      .max(50)
      .pattern(/^[\p{L}][\p{L}\p{M} .'-]*$/u)
      .required()
      .messages({
        "string.empty": `${label} is required`,
        "string.max": `${label} must be at most 50 characters`,
        "string.pattern.base": `${label} can use letters, spaces, apostrophes, periods and hyphens`,
        "any.required": `${label} is required`,
      });

  private newPasswordField = Joi.string()
    .min(config.password.minLength)
    .max(config.password.maxLength)
    .invalid(...config.password.commonPasswords)
    .required()
    .messages({
      "string.empty": "Password is required",
      "string.min": `Password must be at least ${config.password.minLength} characters`,
      "string.max": `Password must be at most ${config.password.maxLength} characters`,
      "any.invalid": "This password is too common. Choose another one",
      "any.required": "Password is required",
    });

  // Members must be adults.
  private dateOfBirthField = Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .custom((value: string, helpers) => {
      const parsed = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        return helpers.error("date.invalid");
      }
      if (value > isoDateYearsAgo(config.demo.minAgeYears)) return helpers.error("date.tooYoung");
      if (value < isoDateYearsAgo(config.demo.maxAgeYears)) return helpers.error("date.tooOld");
      return value;
    })
    .required()
    .messages({
      "string.empty": "Date of birth is required",
      "string.pattern.base": "Enter the date as YYYY-MM-DD",
      "date.invalid": "Enter a real date",
      "date.tooYoung": `You must be at least ${config.demo.minAgeYears}`,
      "date.tooOld": "Enter a date within the last 120 years",
      "any.required": "Date of birth is required",
    });

  // Only fictional 555-0100 to 555-0199 numbers (safeguard: fake data only),
  // stored as "XXX-555-01XX".
  private phoneField = Joi.string()
    .trim()
    .custom((value: string, helpers) => {
      const match = config.demo.phonePattern.exec(value);
      return match ? `${match[1]}-555-${match[2]}` : helpers.error("string.pattern.base");
    })
    .required()
    .messages({
      "string.empty": "Phone is required",
      "string.pattern.base": "Use a 555 number from 555-0100 to 555-0199. For example, 212-555-0142.",
      "any.required": "Phone is required",
    });

  private addressSchema = Joi.object({
    line1: Joi.string().trim().min(1).max(100).required().messages({
      "string.empty": "Street address is required",
      "string.max": "Street address must be at most 100 characters",
      "any.required": "Street address is required",
    }),
    // Apartment or suite, optional; an empty one is left out.
    line2: Joi.string().trim().empty("").max(100).messages({ "string.max": "Apartment or suite must be at most 100 characters", "string.base": "Enter an apartment or suite, or leave it empty" }),
    city: Joi.string().trim().min(1).max(60).required().messages({
      "string.empty": "City is required",
      "string.max": "City must be at most 60 characters",
      "any.required": "City is required",
    }),
    state: Joi.string().trim().uppercase().valid(...US_STATE_CODES).required().messages({
      "any.only": "Choose a US state",
      "string.empty": "State is required",
      "any.required": "State is required",
    }),
    zip: Joi.string().trim().pattern(/^\d{5}$/).required().messages({
      "string.pattern.base": "ZIP code must be 5 digits",
      "string.empty": "ZIP code is required",
      "any.required": "ZIP code is required",
    }),
  }).required();

  private codeField = Joi.string()
    .trim()
    .pattern(new RegExp(`^\\d{${config.otp.length}}$`))
    .required()
    .messages({
      "string.empty": "Code is required",
      "string.pattern.base": `The code is ${config.otp.length} digits`,
      "any.required": "Code is required",
    });

  // Where to go after signing in; the controller still keeps it on this site.
  private redirectToField = Joi.string().max(2048).optional();

  private signUpSchema = Joi.object<ISignUpInput>({
    firstName: this.nameField("First name"),
    lastName: this.nameField("Last name"),
    email: this.emailField,
    password: this.newPasswordField,
    dateOfBirth: this.dateOfBirthField,
    address: this.addressSchema,
    phone: this.phoneField,
    ...identityFields,
  });

  private verifyEmailSchema = Joi.object<IVerifyEmailInput>({
    email: this.emailField,
    code: this.codeField,
    redirectTo: this.redirectToField,
  });

  private resendCodeSchema = Joi.object<IResendCodeInput>({ email: this.emailField });

  // No minimum length here: sign-in must not reveal the password policy.
  private signInSchema = Joi.object<ISignInInput>({
    email: this.emailField,
    password: Joi.string().max(config.password.maxLength).required().messages({
      "string.empty": "Password is required",
      "string.max": "Email or password is incorrect.",
      "any.required": "Password is required",
    }),
    redirectTo: this.redirectToField,
  });

  private mfaSchema = Joi.object<IMfaSignInInput>({ code: this.mfaCodeField, redirectTo: this.redirectToField });

  private forgotPasswordSchema = Joi.object<IForgotPasswordInput>({ email: this.emailField });

  // The same password rules as sign-up.
  private resetPasswordSchema = Joi.object<IResetPasswordInput>({
    email: this.emailField,
    code: this.codeField,
    password: this.newPasswordField,
  });

  private emptySchema = Joi.object<IEmptyInput>({});

  validateSignUp(data: unknown) {
    return this.validate(this.signUpSchema, data);
  }

  validateVerifyEmail(data: unknown) {
    return this.validate(this.verifyEmailSchema, data);
  }

  validateResendCode(data: unknown) {
    return this.validate(this.resendCodeSchema, data);
  }

  validateSignIn(data: unknown) {
    return this.validate(this.signInSchema, data);
  }

  validateMfa(data: unknown) {
    return this.validate(this.mfaSchema, data);
  }

  validateForgotPassword(data: unknown) {
    return this.validate(this.forgotPasswordSchema, data);
  }

  validateResetPassword(data: unknown) {
    return this.validate(this.resetPasswordSchema, data);
  }

  validateEmpty(data: unknown) {
    return this.validate(this.emptySchema, data);
  }
}

export const authValidator = new AuthValidator();
