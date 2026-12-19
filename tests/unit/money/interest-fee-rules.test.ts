import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { cardRules } from "@/lib/server/card/rules";
import { PinProblem } from "@/lib/server/card/enum";
import { FeeResult } from "@/lib/server/fee/enum";
import { feeRules } from "@/lib/server/fee/rules";
import { interestRules } from "@/lib/server/interest/rules";
import { calendarDate } from "@/lib/server/utils/calendar-date";

const sumOver = (balanceCents: number, date: string, days: number) => days * interestRules.accrualOn(balanceCents, date).accruedMicros;

describe("savings interest, E13 field by field (D57)", () => {
  it("accrues a day at 2.00% on 365 days", () => {
    expect(interestRules.accrualOn(10_000_00, "2027-11-01")).toEqual({ rateBps: 200, daysInYear: 365, accruedMicros: 547_945 });
    expect(interestRules.accrual(12_500_00, 200, 365)).toBe(684_931);
  });

  it("November 2027: 14 days at $10,000.00 and 16 at $12,500.00, with 4,210 carried in", () => {
    const accruedMicros = sumOver(10_000_00, "2027-11-01", 14) + sumOver(12_500_00, "2027-11-15", 16);
    expect(accruedMicros).toBe(18_630_126);
    expect(interestRules.pay(accruedMicros, 4_210)).toEqual({ paidCents: 1863, carryOutMicros: 4_336 });
  });

  it("$1.00 earns 54 a day, 1,620 in 30 days: nothing posted, all of it carried", () => {
    expect(interestRules.accrual(100, 200, 365)).toBe(54);
    expect(interestRules.pay(sumOver(100, "2027-11-01", 30), 0)).toEqual({ paidCents: 0, carryOutMicros: 1_620 });
  });

  it("February 2028, a leap year: divides by 366 for 29 days", () => {
    expect(calendarDate.daysInYear("2028-02-15")).toBe(366);
    expect(interestRules.accrualOn(10_000_00, "2028-02-15")).toEqual({ rateBps: 200, daysInYear: 366, accruedMicros: 546_448 });
    expect(sumOver(10_000_00, "2028-02-01", calendarDate.daysInMonth("2028-02"))).toBe(15_846_992);
  });

  it("knows the length of every kind of month and year", () => {
    expect(["2027-02", "2028-02", "2027-04", "2027-11", "2027-12", "2027-01"].map((month) => calendarDate.daysInMonth(month))).toEqual([28, 29, 30, 30, 31, 31]);
    expect(["2027-12-31", "2028-01-01", "2100-06-01", "2000-06-01"].map((date) => calendarDate.daysInYear(date))).toEqual([365, 366, 365, 366]);
  });

  it("a zero or overdrawn balance earns nothing", () => {
    expect(interestRules.accrual(0, 200, 365)).toBe(0);
    expect(interestRules.accrual(-50_00, 200, 365)).toBe(0);
  });

  it("never loses a digit on the largest balance", () => {
    const largest = Number.MAX_SAFE_INTEGER;
    expect(interestRules.accrual(largest, 200, 365)).toBe(Number((BigInt(largest) * BigInt(200)) / BigInt(365)));
  });

  it("the APY shown is the rate compounded monthly, as Regulation DD works it out, in integers", () => {
    const { rateBps, apyBps } = interestRules.rateOn("2027-11-01");
    // (1 + r/12)^12 − 1, with r/12 = rateBps / 120,000.
    const n = BigInt(120_000 + rateBps) ** BigInt(12);
    const d = BigInt(120_000) ** BigInt(12);
    const hundredthsOfBps = Number(((n - d) * BigInt(1_000_000) + d / BigInt(2)) / d);
    expect(hundredthsOfBps).toBe(20_184); // 2.0184%
    expect(apyBps).toBe(Math.round(hundredthsOfBps / 100)); // 2.02%
    expect(rateBps).toBe(200);
  });

  it("each day takes the rate that started on or before it", () => {
    expect(config.interest.savingsRates.every(({ from }) => calendarDate.isValid(from))).toBe(true);
    expect(interestRules.rateOn("2020-01-01").rateBps).toBe(200);
  });
});

describe("the monthly fee, E14 field by field (D58)", () => {
  const days = 30;
  const decide = (balanceSumCents: number, extra: Partial<Parameters<typeof feeRules.decide>[0]> = {}) =>
    feeRules.decide({ isOpeningMonth: false, isOpen: true, balanceSumCents, days, availableCents: 400_00, ...extra });

  it("November 2027's line is 1,500,000 (30 days × $500.00)", () => {
    expect(config.fees.minimumAverageCents * days).toBe(1_500_000);
  });

  it("$400.00 every day (1,200,000) is charged; exactly $500.00 is not; 1,499,999 is", () => {
    expect(decide(1_200_000)).toBe(FeeResult.Charged);
    expect(decide(1_500_000)).toBe(FeeResult.BalanceMet);
    expect(decide(1_499_999)).toBe(FeeResult.Charged);
  });

  it("never in the opening month, never below $5.00 available, never on an account that isn't open", () => {
    expect(decide(0, { isOpeningMonth: true })).toBe(FeeResult.OpeningMonth);
    expect(decide(0, { availableCents: 499 })).toBe(FeeResult.NotEnoughAvailable);
    expect(decide(0, { availableCents: 500 })).toBe(FeeResult.Charged);
    expect(decide(0, { isOpen: false })).toBe(FeeResult.AccountNotOpen);
    // A met balance is said first, whatever else is true.
    expect(decide(1_500_000, { isOpen: false })).toBe(FeeResult.BalanceMet);
  });

  it("compares sums, not averages: 28, 29 and 31 day months", () => {
    for (const [month, n] of [["2027-02", 28], ["2028-02", 29], ["2027-12", 31]] as const) {
      expect(calendarDate.daysInMonth(month)).toBe(n);
      expect(feeRules.isBalanceMet(50_000 * n, n)).toBe(true);
      expect(feeRules.isBalanceMet(50_000 * n - 1, n)).toBe(false);
    }
  });
});

describe("the card PIN rules (D56)", () => {
  const LAST4 = "4821";
  const problem = (pin: string, again = pin) => cardRules.pinProblem(pin, again, LAST4);

  it("takes a good PIN", () => {
    for (const pin of ["2580", "1357", "0472", "9183", "1122"]) expect(problem(pin), pin).toBeNull();
  });

  it("needs exactly four digits", () => {
    for (const pin of ["", "123", "12345", "12a4", " 123", "１２３４", "12.4", "-123"]) expect(problem(pin), pin).toBe(PinProblem.NotFourDigits);
  });

  it("needs both the same", () => {
    expect(problem("2580", "2581")).toBe(PinProblem.Mismatch);
  });

  it("refuses all one digit", () => {
    for (let digit = 0; digit <= 9; digit += 1) expect(problem(String(digit).repeat(4))).toBe(PinProblem.AllSame);
  });

  it("refuses every straight run, up or down, also past 9 and 0", () => {
    for (let start = 0; start <= 9; start += 1) {
      const up = [0, 1, 2, 3].map((i) => (start + i) % 10).join("");
      const down = [0, 1, 2, 3].map((i) => (start - i + 10) % 10).join("");
      expect(problem(up), up).toBe(PinProblem.Straight);
      expect(problem(down), down).toBe(PinProblem.Straight);
    }
    expect(["1234", "9876", "8901", "2109"].map((pin) => problem(pin))).toEqual(Array(4).fill(PinProblem.Straight));
  });

  it("refuses the card's own last 4", () => {
    expect(problem(LAST4)).toBe(PinProblem.LastFour);
  });

  it("names the problem, never the PIN", () => {
    expect(Object.values(PinProblem).join(" ")).not.toMatch(/\d/);
  });

  it("shows the expiry as MM/YY", () => {
    expect(cardRules.expiry(3, 2031)).toBe("03/31");
  });
});
