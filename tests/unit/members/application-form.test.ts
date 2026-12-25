import { describe, expect, it } from "vitest";
import * as server from "@/lib/server/member/enum";
import config from "@/lib/server/config";
import { authValidator } from "@/lib/server/auth/validator";
import { OCCUPATION_MAX_LENGTH } from "@/constants/member";
import { SignUpValues } from "@/types/member";
import * as client from "@/utils/enum";
import { identityBody, identityErrors } from "@/utils/membership";
import { emptySignUp, firstWrongStep, SIGN_UP_STEPS, signUpBody, stepErrors, stepOfErrors } from "@/utils/sign-up";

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

  it("the occupation limit is the server's", () => {
    expect(OCCUPATION_MAX_LENGTH).toBe(config.members.maxOccupationLength);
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

  it("a phone is required, and any number is taken", () => {
    expect(stepErrors({ ...filled, phone: " " }, 1)).toEqual({ phone: "Phone is required" });
    expect(stepErrors({ ...filled, phone: "212-867-5309" }, 1)).toEqual({});
  });
});

describe("identity questions", () => {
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
