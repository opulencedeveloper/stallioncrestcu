import { describe, expect, it } from "vitest";
import { passesIdentityCheck } from "@/lib/server/member/identity-check";
import { Citizenship } from "@/lib/server/member/enum";


describe("the identity check (D96)", () => {
  it.each([
    [Citizenship.UsCitizen, "1234", true],
    [Citizenship.PermanentResident, "6789", true],
    [Citizenship.Neither, "1234", false],
    [Citizenship.UsCitizen, "9001", false],
    [Citizenship.UsCitizen, "9000", true],
    [Citizenship.UsCitizen, "9002", true],
  ])("%s with …%s passes: %s", (citizenship, last4, passes) => {
    expect(passesIdentityCheck({ citizenship, last4 })).toBe(passes);
  });
});
