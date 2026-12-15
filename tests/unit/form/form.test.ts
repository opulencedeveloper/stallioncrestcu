import { describe, expect, it } from "vitest";
import { authValidator } from "@/lib/server/auth/validator";
import { AUTH_RULES } from "@/constants/auth";
import { isAtLeastYearsOld } from "@/utils/form";
import { application } from "../../support/members";

const today = new Date("2026-12-15T12:00:00Z");

describe("isAtLeastYearsOld (the sign-up form's age check)", () => {
  it.each([
    ["2008-12-15", true], // 18 today
    ["2008-12-16", false], // 18 tomorrow
    ["1990-04-12", true],
    ["2015-01-01", false],
    ["2030-01-01", false],
  ])("%s at 18 → %s", (date, expected) => {
    expect(isAtLeastYearsOld(date, 18, today)).toBe(expected);
  });

  it("agrees with the API on the boundary, so the form never sends what the API refuses", () => {
    const iso = (days: number) => {
      const date = new Date();
      date.setUTCFullYear(date.getUTCFullYear() - AUTH_RULES.MIN_AGE_YEARS);
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    };
    for (const dateOfBirth of [iso(-1), iso(0), iso(1)]) {
      expect(isAtLeastYearsOld(dateOfBirth, AUTH_RULES.MIN_AGE_YEARS)).toBe(authValidator.validateSignUp(application({ dateOfBirth })).valid);
    }
  });
});
