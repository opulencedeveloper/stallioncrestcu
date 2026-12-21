import { OCCUPATION_MAX_LENGTH, OCCUPATION_PATTERN } from "@/constants/member";
import { identityContent } from "@/resources/membership";
import { Address, IdentityErrors, IdentityValues } from "@/types/member";
import { Citizenship, EmploymentStatus } from "@/utils/enum";
import { checkSsn, SsnCheck } from "@/utils/ssn";

const t = identityContent.errors;

export const emptyIdentity: IdentityValues = {
  ssn: "",
  citizenship: "",
  employmentStatus: "",
  occupation: "",
  eligibility: "",
  acceptTerms: false,
  acceptElectronicDocuments: false,
};

// Only these two are asked for an occupation (D95).
export const isWorking = (status: IdentityValues["employmentStatus"]) => status === EmploymentStatus.Employed || status === EmploymentStatus.SelfEmployed;

function occupationError(typed: string) {
  const occupation = typed.trim();
  if (!occupation) return t.occupation;
  if (occupation.length > OCCUPATION_MAX_LENGTH) return t.occupationLength(OCCUPATION_MAX_LENGTH);
  return OCCUPATION_PATTERN.test(occupation) ? undefined : t.occupationCharacters;
}

// What the browser checks before anything is sent, so a refused number never
// leaves the page (D93); the API checks everything again.
export function identityErrors(values: IdentityValues): IdentityErrors {
  const errors: IdentityErrors = {};
  const ssn = checkSsn(values.ssn);
  if (ssn !== SsnCheck.Accepted) errors.ssn = ssn === SsnCheck.Refused ? t.ssnRefused : t.ssnIncomplete;
  if (!values.citizenship) errors.citizenship = t.citizenship;
  else if (values.citizenship === Citizenship.Neither) errors.citizenship = t.citizenshipNeither;
  if (!values.employmentStatus) errors.employmentStatus = t.employmentStatus;
  const occupation = isWorking(values.employmentStatus) && occupationError(values.occupation);
  if (occupation) errors.occupation = occupation;
  if (!values.eligibility) errors.eligibility = t.eligibility;
  if (!values.acceptTerms) errors.acceptTerms = t.acceptTerms;
  if (!values.acceptElectronicDocuments) errors.acceptElectronicDocuments = t.acceptElectronicDocuments;
  return errors;
}

// The body the API takes: an occupation only from someone who works.
export const identityBody = ({ occupation, ...values }: IdentityValues) => ({
  ...values,
  ...(isWorking(values.employmentStatus) && { occupation: occupation.trim() }),
});

export const addressLines = ({ line1, line2, city, state, zip }: Address) => [line1, line2, `${city}, ${state} ${zip}`].filter((line): line is string => Boolean(line));
