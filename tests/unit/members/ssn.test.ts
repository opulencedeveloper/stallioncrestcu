import { describe, expect, it } from "vitest";
import { checkSsn, formatSsn, isSpecimenSsn, maskedSsn, SsnCheck, ssnDigits } from "@/utils/ssn";
import { passesIdentityCheck } from "@/lib/server/member/identity-check";
import { Citizenship } from "@/lib/server/member/enum";

const { Accepted, Incomplete, Refused } = SsnCheck;
const dashed = (digits: string) => `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
const pad = (n: number, length: number) => String(n).padStart(length, "0");

describe("the identity number rule (D93, SAFE-006)", () => {
  it.each(["123456789", "078051120", "219099999"])("accepts the specimen number %s, and neither neighbour", (digits) => {
    for (const text of [digits, dashed(digits), ` ${dashed(digits)} `]) expect(checkSsn(text)).toBe(Accepted);
    expect(isSpecimenSsn(digits)).toBe(true);
    for (const step of [-1, 1]) {
      const near = pad(Number(digits) + step, 9);
      expect([checkSsn(near), checkSsn(dashed(near)), isSpecimenSsn(near)]).toEqual([Refused, Refused, false]);
    }
  });

  it.each([[19, Refused], [20, Accepted], [21, Accepted], [26, Accepted], [27, Accepted], [28, Refused]])("a first digit 9 with the middle pair %i is %s", (pair, expected) => {
    for (const area of [900, 912, 987, 999]) for (const serial of ["0001", "1234", "9999"]) expect(checkSsn(`${area}-${pair}-${serial}`)).toBe(expected);
  });

  it("never accepts 0000 as the last four", () => {
    for (let pair = 20; pair <= 27; pair += 1) expect(checkSsn(`912-${pair}-0000`)).toBe(Refused);
  });

  // The ranges the IRS uses, one number from each: ITINs, ATINs and its own.
  it.each([
    ...[50, 65, 70, 88, 90, 92, 94, 99].map((pair) => ["ITIN", pair] as const),
    ["ATIN", 93] as const,
    ...[1, 10, 17, 19, 28, 29, 37, 39, 49, 66, 89].map((pair) => ["IRS", pair] as const),
  ])("refuses a number from the %s pair %i", (_kind, pair) => {
    expect(checkSsn(`912-${pad(pair, 2)}-1234`)).toBe(Refused);
  });

  it("refuses 000 and 666, and every area from 001 to 899 with several middles", () => {
    for (const area of ["000", "666"]) expect(checkSsn(`${area}-24-1234`)).toBe(Refused);
    const taken: string[] = [];
    for (let area = 1; area <= 899; area += 1) {
      for (const [pair, serial] of [[24, "1234"], [1, "0001"], [50, "5555"], [99, "9999"], [area % 100, pad(area * 11, 4)]] as const) {
        const digits = `${pad(area, 3)}${pad(pair, 2)}${serial}`;
        if (checkSsn(digits) !== Refused) taken.push(digits);
      }
    }
    expect(taken).toEqual([]);
  });

  it("accepts exactly 8 pairs of the 100 for a first digit 9", () => {
    const accepted = Array.from({ length: 100 }, (_, pair) => pair).filter((pair) => checkSsn(`950${pad(pair, 2)}4321`) === Accepted);
    expect(accepted).toEqual([20, 21, 22, 23, 24, 25, 26, 27]);
  });

  it.each(["", "12345678", "1234567890", "123 45 6789", "12-345-6789", "123-456789", "12345678a", "١٢٣٤٥٦٧٨٩", "123-45-6789; 1"])("asks for all 9 digits: %j", (text) => {
    expect(checkSsn(text)).toBe(Incomplete);
    expect(ssnDigits(text)).toBeNull();
  });

  it("adds the dashes while it is typed, and shows the last 4 only", () => {
    expect(["1", "123", "1234", "12345", "123456", "123-45-67890", "912241234"].map(formatSsn)).toEqual(["1", "123", "123-4", "123-45", "123-45-6", "123-45-6789", "912-24-1234"]);
    expect(maskedSsn("1234")).toBe("•••-••-1234");
  });
});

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
