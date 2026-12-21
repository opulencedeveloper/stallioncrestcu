import Joi from "joi";
import { checkSsn, SsnCheck, ssnDigits } from "../../../utils/ssn";
import config from "../config";
import { Citizenship, Eligibility, EmploymentStatus } from "./enum";
import { IIdentityDetails } from "./interface";

export const SSN_INCOMPLETE = "Enter all 9 digits";
export const SSN_REFUSED = "We can't accept this number. Try 123-45-6789, or a number that starts with 912-24.";
const WORKING = [EmploymentStatus.Employed, EmploymentStatus.SelfEmployed];

const choice = (values: string[], message: string) => Joi.string().valid(...values).required().messages({ "any.only": message, "any.required": message, "string.base": message });
const consent = (message: string) => Joi.boolean().valid(true).required().messages({ "any.only": message, "any.required": message, "boolean.base": message });

// The fields the sign-up and "Finish your details" share (D93, D95, D98).
// No message ever repeats what was typed.
export const identityFields: Joi.PartialSchemaMap<IIdentityDetails> = {
  // Only the numbers of src/utils/ssn.ts; kept as 9 digits from here on.
  ssn: Joi.string()
    .required()
    .custom((value: string, helpers) => {
      const check = checkSsn(value);
      if (check === SsnCheck.Accepted) return ssnDigits(value);
      return helpers.error(check === SsnCheck.Refused ? "ssn.refused" : "ssn.incomplete");
    })
    .messages({ "any.required": SSN_INCOMPLETE, "string.base": SSN_INCOMPLETE, "string.empty": SSN_INCOMPLETE, "ssn.incomplete": SSN_INCOMPLETE, "ssn.refused": SSN_REFUSED }),
  citizenship: choice(Object.values(Citizenship), "Choose your citizenship"),
  employmentStatus: choice(Object.values(EmploymentStatus), "Choose your employment status"),
  // Letters and punctuation, no digits: no number can be typed here.
  occupation: Joi.when("employmentStatus", {
    is: Joi.valid(...WORKING),
    then: Joi.string()
      .trim()
      .max(config.members.maxOccupationLength)
      .pattern(/^\p{L}[\p{L}\p{M} .,'&/()-]*$/u)
      .required()
      .messages({
        "any.required": "Occupation is required",
        "string.base": "Occupation is required",
        "string.empty": "Occupation is required",
        "string.max": `Occupation must be at most ${config.members.maxOccupationLength} characters`,
        "string.pattern.base": "Occupation can use letters, spaces and simple punctuation",
      }),
    otherwise: Joi.forbidden().messages({ "any.unknown": "Occupation is only for people who work" }),
  }),
  eligibility: choice(Object.values(Eligibility), "Choose how you're eligible to join"),
  acceptTerms: consent("Confirm that your details are correct"),
  acceptElectronicDocuments: consent("Agree to receive documents electronically"),
};
