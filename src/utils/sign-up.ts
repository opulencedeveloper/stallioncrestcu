import { AUTH_RULES } from "@/constants/auth";
import { signUpContent as t } from "@/resources/auth";
import { Address, SignUpErrors, SignUpValues } from "@/types/member";
import { isAtLeastYearsOld } from "@/utils/form";
import { emptyIdentity, identityBody, identityErrors } from "@/utils/membership";

export const emptySignUp: SignUpValues = {
  ...emptyIdentity,
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  email: "",
  phone: "",
  "address.line1": "",
  "address.line2": "",
  "address.city": "",
  "address.state": "",
  "address.zip": "",
  password: "",
};

// The fields of each step, in the order they are shown.
export const SIGN_UP_STEPS: (keyof SignUpValues)[][] = [
  ["firstName", "lastName", "dateOfBirth", "ssn", "citizenship"],
  ["email", "phone", "address.line1", "address.line2", "address.city", "address.state", "address.zip"],
  ["employmentStatus", "occupation", "eligibility"],
  ["password"],
  ["acceptTerms", "acceptElectronicDocuments"],
];
export const REVIEW_STEP = SIGN_UP_STEPS.length - 1;

// Checks the browser can do before sending; the API checks everything again.
function allErrors(values: SignUpValues): SignUpErrors {
  const errors: SignUpErrors = identityErrors(values);
  if (!values.firstName.trim()) errors.firstName = "First name is required";
  if (!values.lastName.trim()) errors.lastName = "Last name is required";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth)) errors.dateOfBirth = "Enter your date of birth";
  else if (!isAtLeastYearsOld(values.dateOfBirth, AUTH_RULES.MIN_AGE_YEARS)) errors.dateOfBirth = `You must be at least ${AUTH_RULES.MIN_AGE_YEARS}`;
  if (!AUTH_RULES.EMAIL_PATTERN.test(values.email.trim())) errors.email = "Enter a valid email address";
  if (!AUTH_RULES.PHONE_PATTERN.test(values.phone.trim())) errors.phone = t.phoneHelp;
  if (!values["address.line1"].trim()) errors["address.line1"] = "Street address is required";
  if (!values["address.city"].trim()) errors["address.city"] = "City is required";
  if (!values["address.state"]) errors["address.state"] = "Choose a US state";
  if (!AUTH_RULES.ZIP_PATTERN.test(values["address.zip"].trim())) errors["address.zip"] = "ZIP code must be 5 digits";
  if (values.password.length < AUTH_RULES.PASSWORD_MIN_LENGTH) errors.password = `Password must be at least ${AUTH_RULES.PASSWORD_MIN_LENGTH} characters`;
  return errors;
}

export function stepErrors(values: SignUpValues, step: number): SignUpErrors {
  const all = allErrors(values);
  return Object.fromEntries(SIGN_UP_STEPS[step].filter((field) => all[field]).map((field) => [field, all[field]]));
}

// The first step holding one of these errors; null when none is on the form.
export function stepOfErrors(errors: Record<string, string | undefined>): number | null {
  const step = SIGN_UP_STEPS.findIndex((fields) => fields.some((field) => errors[field]));
  return step < 0 ? null : step;
}

export const firstWrongStep = (values: SignUpValues) => stepOfErrors(allErrors(values));

export const addressOf = (values: SignUpValues): Address => ({
  line1: values["address.line1"].trim(),
  ...(values["address.line2"].trim() && { line2: values["address.line2"].trim() }),
  city: values["address.city"].trim(),
  state: values["address.state"],
  zip: values["address.zip"].trim(),
});

export const signUpBody = (values: SignUpValues) => ({
  firstName: values.firstName.trim(),
  lastName: values.lastName.trim(),
  dateOfBirth: values.dateOfBirth,
  email: values.email.trim().toLowerCase(),
  phone: values.phone.trim(),
  address: addressOf(values),
  password: values.password,
  ...identityBody({
    ssn: values.ssn,
    citizenship: values.citizenship,
    employmentStatus: values.employmentStatus,
    occupation: values.occupation,
    eligibility: values.eligibility,
    acceptTerms: values.acceptTerms,
    acceptElectronicDocuments: values.acceptElectronicDocuments,
  }),
});
