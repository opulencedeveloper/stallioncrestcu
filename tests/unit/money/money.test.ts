import { describe, expect, it } from "vitest";
import { formatCents, parseDollarsToCents } from "@/utils/money";

describe("formatCents (integer math only)", () => {
  it.each([
    [0, "$0.00"],
    [1, "$0.01"],
    [99, "$0.99"],
    [100, "$1.00"],
    [123456, "$1,234.56"],
    [9999999999, "$99,999,999.99"],
    [Number.MAX_SAFE_INTEGER, "$90,071,992,547,409.91"],
  ])("%i cents → %s", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });

  it("uses the real minus sign for negatives", () => {
    expect(formatCents(-1234)).toBe("−$12.34");
  });

  it("adds + for credits when asked, never for zero", () => {
    expect(formatCents(4000, { sign: "always" })).toBe("+$40.00");
    expect(formatCents(0, { sign: "always" })).toBe("$0.00");
    expect(formatCents(-4000, { sign: "never" })).toBe("$40.00");
  });

  it("refuses non-integers and unsafe numbers instead of rounding", () => {
    expect(() => formatCents(12.5)).toThrow(RangeError);
    expect(() => formatCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => formatCents(Number.NaN)).toThrow(RangeError);
  });
});

describe("parseDollarsToCents (string parsing, no floats)", () => {
  it.each([
    ["0", 0],
    ["12", 1200],
    ["12.3", 1230],
    ["12.34", 1234],
    ["$12.34", 1234],
    [" 1,234.5 ", 123450],
    ["1,234,567.89", 123456789],
    [".05", 5],
    ["0.10", 10],
    ["007.01", 701],
    // Values that go wrong with parseFloat(x) * 100 (e.g. 1.15 * 100 = 114.99999999999999).
    ["0.29", 29],
    ["1.15", 115],
    ["4.35", 435],
  ])("%s → %i", (text, cents) => {
    expect(parseDollarsToCents(text)).toBe(cents);
  });

  it.each(["", ".", "-1", "1.234", "abc", "1,23", "12,34.00", "1e3", "$", "1.2.3", "99999999999999999999"])(
    "rejects %s",
    (text) => {
      expect(parseDollarsToCents(text)).toBeNull();
    },
  );
});
