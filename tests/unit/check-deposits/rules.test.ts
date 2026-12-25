import { describe, expect, it } from "vitest";
import { checkDepositRules } from "@/lib/server/check-deposit/rules";
import { amountInWords } from "@/utils/check-words";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { withTestLimits } from "../../support/limits";

withTestLimits();

const at = (date: string, hour: number, minute = 0) => new Date(calendarDate.momentOf(date, hour).getTime() + minute * 60_000);

describe("check deposit rules (D64)", () => {
  it.each([
    ["Tue 4:59 PM", at("2027-03-09", 16, 59), "2027-03-09"],
    ["Tue 5:00 PM", at("2027-03-09", 17), "2027-03-10"],
    ["Tue 0:01 AM", at("2027-03-09", 0, 1), "2027-03-09"],
    ["Sat", at("2027-03-13", 10), "2027-03-15"],
    ["Thanksgiving", at("2027-11-25", 10), "2027-11-26"],
    ["Thursday 5:00 PM before Christmas on a Saturday: the Federal Reserve is open that Friday", at("2027-12-23", 17), "2027-12-24"],
  ])("banking day: %s", (_, moment, day) => {
    expect(checkDepositRules.bankingDayOf(moment)).toBe(day);
  });

  it("holds: the first $275.00 the next business day, the rest the second; $275.00 or less, one", () => {
    expect(checkDepositRules.holdsOf(1_200_00, "2027-03-12")).toEqual({ firstCents: 275_00, firstReleaseOn: "2027-03-15", restCents: 925_00, secondReleaseOn: "2027-03-16", collectsOn: "2027-03-16" });
    expect(checkDepositRules.holdsOf(275_00, "2027-03-09")).toMatchObject({ firstCents: 275_00, restCents: 0 });
    expect(checkDepositRules.holdsOf(1, "2027-03-09")).toMatchObject({ firstCents: 1, restCents: 0 });
    expect(checkDepositRules.holdsOf(275_01, "2027-03-09")).toMatchObject({ firstCents: 275_00, restCents: 1 });
  });

  it("the day's limit left never goes below zero", () => {
    expect([checkDepositRules.leftToday(0), checkDepositRules.leftToday(9_999_99), checkDepositRules.leftToday(12_000_00)]).toEqual([10_000_00, 1, 0]);
  });

  it("the amount in words on the drawn check", () => {
    expect(amountInWords(1_200_00)).toBe("One thousand two hundred and 00/100");
    expect(amountInWords(1)).toBe("Zero and 01/100");
    expect(amountInWords(5_000_00)).toBe("Five thousand and 00/100");
    expect(amountInWords(999_99)).toBe("Nine hundred ninety-nine and 99/100");
    expect(amountInWords(4_321_15)).toBe("Four thousand three hundred twenty-one and 15/100");
    expect(amountInWords(17_00)).toBe("Seventeen and 00/100");
  });
});
