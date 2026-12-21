import { describe, expect, it } from "vitest";
import { authValidator } from "@/lib/server/auth/validator";
import { application } from "../../support/members";

async function body(result: { valid: boolean; response?: Response }) {
  return result.valid ? null : ((await result.response!.json()) as { description: string; data: { field: string }[] });
}

describe("authValidator (SEC-007)", () => {
  it("accepts a complete application and normalises it, the identity number to 9 digits", () => {
    const result = authValidator.validateSignUp(application({ email: " Avery@Example.COM ", phone: "(212) 555-0142" }));
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.email).toBe("avery@example.com");
      expect(result.value.phone).toBe("212-555-0142");
      expect(result.value.ssn).toMatch(/^9\d{2}24\d{4}$/);
    }
  });

  it("rejects unknown fields instead of dropping them (C1)", async () => {
    const result = authValidator.validateSignUp({ ...application(), passport: "X123" });
    expect(result.valid).toBe(false);
    expect((await body(result))!.description).toBe('"passport" is not allowed');
  });

  it("rejects unknown nested fields", async () => {
    const input = application();
    const result = authValidator.validateSignUp({ ...input, address: { ...input.address, country: "US" } });
    expect((await body(result))!.data[0].field).toBe("address.country");
  });

  it("rejects operator objects where strings belong (no operator injection)", async () => {
    const result = authValidator.validateSignIn({ email: { $gt: "" }, password: { $ne: null } });
    expect(result.valid).toBe(false);
  });

  it.each([
    ["phone", "212-555-1234"],
    ["dateOfBirth", "2020-01-01"],
    ["dateOfBirth", "1990-02-30"],
    ["password", "short"],
    ["password", "password1234"],
    ["acceptTerms", false],
  ])("rejects %s = %s", (field, value) => {
    expect(authValidator.validateSignUp(application({ [field]: value })).valid).toBe(false);
  });

  it("refuses a non-object body with a clear message", async () => {
    expect((await body(authValidator.validateSignIn(null)))!.description).toBe("Request body must be a JSON object");
  });

  it("empty-body routes refuse any field", () => {
    expect(authValidator.validateEmpty({}).valid).toBe(true);
    expect(authValidator.validateEmpty({ all: true }).valid).toBe(false);
  });
});
