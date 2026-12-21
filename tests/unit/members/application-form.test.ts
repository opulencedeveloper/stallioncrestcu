import { describe, expect, it } from "vitest";
import * as server from "@/lib/server/member/enum";
import config from "@/lib/server/config";
import { SSN_INCOMPLETE, SSN_REFUSED } from "@/lib/server/member/identity-fields";
import { authValidator } from "@/lib/server/auth/validator";
import { OCCUPATION_MAX_LENGTH } from "@/constants/member";
import { identityContent } from "@/resources/membership";
import { SignUpValues } from "@/types/member";
import * as client from "@/utils/enum";
import { identityBody, identityErrors } from "@/utils/membership";
import { emptySignUp, firstWrongStep, SIGN_UP_STEPS, signUpBody, stepErrors, stepOfErrors } from "@/utils/sign-up";
import { formatSsnAt } from "@/utils/ssn";

// The five steps of the application in the browser (D95, design.md §14.1).
const filled: SignUpValues = {
  firstName: " Robin ",
  lastName: "Vale",
  dateOfBirth: "1990-04-12",
  ssn: "912-24-0001",
  citizenship: client.Citizenship.UsCitizen,
  email: "Robin@Example.com",
  phone: "212-555-0142",
  "address.line1": "100 Example Street",
  "address.line2": "",
  "address.city": "Springfield",
  "address.state": "IL",
  "address.zip": "62701",
  employmentStatus: client.EmploymentStatus.Employed,
  occupation: "Carpenter",
  eligibility: client.Eligibility.Community,
  password: "a long enough passphrase",
  acceptTerms: true,
  acceptElectronicDocuments: true,
};

describe("the client's copies", () => {
  it.each([
    ["Citizenship", server.Citizenship, client.Citizenship],
    ["EmploymentStatus", server.EmploymentStatus, client.EmploymentStatus],
    ["Eligibility", server.Eligibility, client.Eligibility],
  ])("%s mirrors the server's", (_, serverEnum, clientEnum) => expect(clientEnum).toEqual(serverEnum));

  it("the limits and the two refusals of the number are the server's, word for word", () => {
    expect(OCCUPATION_MAX_LENGTH).toBe(config.members.maxOccupationLength);
    expect([identityContent.errors.ssnIncomplete, identityContent.errors.ssnRefused]).toEqual([SSN_INCOMPLETE, SSN_REFUSED]);
  });
});

describe("the steps", () => {
  it("hold every field once", () => {
    expect(SIGN_UP_STEPS.flat().sort()).toEqual(Object.keys(emptySignUp).sort());
    expect(SIGN_UP_STEPS).toHaveLength(5);
  });

  it("each asks only for its own fields", () => {
    expect(SIGN_UP_STEPS.map((_, step) => Object.keys(stepErrors(emptySignUp, step)))).toEqual([
      ["firstName", "lastName", "dateOfBirth", "ssn", "citizenship"],
      ["email", "phone", "address.line1", "address.city", "address.state", "address.zip"],
      ["employmentStatus", "eligibility"],
      ["password"],
      ["acceptTerms", "acceptElectronicDocuments"],
    ]);
    expect(SIGN_UP_STEPS.map((_, step) => stepErrors(filled, step))).toEqual([{}, {}, {}, {}, {}]);
  });

  it("an error from the server opens the step that holds its field", () => {
    expect(stepOfErrors({ "address.zip": "ZIP code must be 5 digits" })).toBe(1);
    expect(stepOfErrors({ password: "x", ssn: "y" })).toBe(0);
    expect(stepOfErrors({ somethingElse: "x" })).toBeNull();
    expect(firstWrongStep({ ...filled, occupation: "" })).toBe(2);
    expect(firstWrongStep(filled)).toBeNull();
  });

  it("the phone's error says which numbers can be used", () => {
    expect(stepErrors({ ...filled, phone: "212-867-5309" }, 1)).toEqual({ phone: "Use a 555 number from 555-0100 to 555-0199. For example, 212-555-0142." });
  });
});

describe("identity questions", () => {
  it("a refused number, a short one and Neither are told before anything is sent", () => {
    expect(identityErrors({ ...filled, ssn: "123-45-6788" }).ssn).toBe(SSN_REFUSED);
    expect(identityErrors({ ...filled, ssn: "912-24-00" }).ssn).toBe(SSN_INCOMPLETE);
    expect(identityErrors({ ...filled, citizenship: client.Citizenship.Neither }).citizenship).toBe("Online opening is for US citizens and permanent residents.");
  });

  it.each(Object.values(client.EmploymentStatus))("occupation for someone %s", (employmentStatus) => {
    const works = ["employed", "self_employed"].includes(employmentStatus);
    expect(identityErrors({ ...filled, employmentStatus, occupation: " " }).occupation).toBe(works ? "Occupation is required" : undefined);
    expect("occupation" in identityBody({ ...filled, employmentStatus })).toBe(works);
  });

  it("an occupation is letters, at most 60", () => {
    expect(identityErrors({ ...filled, occupation: "a".repeat(61) }).occupation).toBe("Occupation must be at most 60 characters");
    expect(identityErrors({ ...filled, occupation: "912240001" }).occupation).toBe("Occupation can use letters, spaces and simple punctuation");
  });
});

it("the body is what the API takes, whole", () => {
  const body = signUpBody(filled);
  const result = authValidator.validateSignUp(body);
  expect(result.valid).toBe(true);
  expect(body).toMatchObject({ firstName: "Robin", email: "robin@example.com", occupation: "Carpenter" });
  expect(body.address).not.toHaveProperty("line2");
  expect(signUpBody({ ...filled, "address.line2": " Apt 4 " }).address.line2).toBe("Apt 4");
});

describe("typing the number", () => {
  // What is in the field after an edit, where the caret then is.
  it.each([
    ["the fourth digit brings the first dash", "1234", 4, "123-4", 5],
    ["a digit in the middle", "1293-45-6", 3, "129-34-56", 3],
    ["deleting a dash keeps the caret where it was", "12345", 3, "123-45", 3],
    ["pasting without dashes", "123456789", 9, "123-45-6789", 11],
    ["pasting with spaces", "123 45 6789", 11, "123-45-6789", 11],
    ["letters change nothing", "123-4a", 6, "123-4", 5],
    ["empty", "", 0, "", 0],
  ])("%s", (_, text, caret, value, after) => expect(formatSsnAt(text, caret)).toEqual({ value, caret: after }));

  it("a tenth digit is not taken", () => expect(formatSsnAt("123-45-67890", 12)).toBeNull());
});
