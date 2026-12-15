import { afterEach, describe, expect, it, vi } from "vitest";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { csv } from "@/lib/server/utils/csv";

afterEach(() => void vi.useRealTimers());

describe("calendar dates (D36)", () => {
  it.each([
    ["2026-12-16T04:59:59Z", "2026-12-15"],
    ["2026-12-16T05:00:00Z", "2026-12-16"],
    ["2027-07-01T03:59:59Z", "2027-06-30"],
    ["2027-07-01T04:00:00Z", "2027-07-01"],
    ["2027-01-01T04:30:00Z", "2026-12-31"],
    ["2028-03-01T04:30:00Z", "2028-02-29"],
  ])("%s is %s in New York", (moment, date) => {
    expect(calendarDate.of(new Date(moment))).toBe(date);
  });

  it("knows how long months are, leap years too", () => {
    expect(["2026-01", "2026-02", "2028-02", "2100-02", "2000-02", "2026-04", "2026-12"].map((m) => calendarDate.lastDay(m))).toEqual([
      "2026-01-31", "2026-02-28", "2028-02-29", "2100-02-28", "2000-02-29", "2026-04-30", "2026-12-31",
    ]);
    expect(calendarDate.nextMonth("2026-12")).toBe("2027-01");
    expect(calendarDate.nextMonth("2026-09")).toBe("2026-10");
  });

  it("accepts only dates that exist", () => {
    for (const ok of ["2028-02-29", "2026-12-31"]) expect(calendarDate.isValid(ok), ok).toBe(true);
    for (const bad of ["2027-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-4-01", "", "2026-04-01 ", "0000-01-01"]) expect(calendarDate.isValid(bad), bad).toBe(false);
  });

  it("lists the finished months and never the current one", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-01T04:59:00Z"));
    expect(calendarDate.finishedMonthsSince("2026-11-30")).toEqual(["2026-11", "2026-12"]);
    vi.setSystemTime(new Date("2027-02-01T05:00:00Z"));
    expect(calendarDate.finishedMonthsSince("2026-11-30")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(calendarDate.finishedMonthsSince("2027-02-01")).toEqual([]);
  });
});

describe("CSV cells", () => {
  it("amounts come from whole cents, never a float", () => {
    expect([0, 5, 50, 100, 123456, -5, -123456, 9007199254740991].map((cents) => csv.amount(cents))).toEqual(["0.00", "0.05", "0.50", "1.00", "1234.56", "-0.05", "-1234.56", "90071992547409.91"]);
    expect(() => csv.amount(1.5)).toThrow(RangeError);
  });
  it.each([
    ["plain text", "plain text"],
    ["a, b", '"a, b"'],
    ['say "hi"', '"say ""hi"""'],
    ["two\nlines", '"two\nlines"'],
    ["=1+1", "'=1+1"],
    ["+1", "'+1"],
    ["-1", "'-1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\tx", "'\tx"],
    ["\rx", "\"'\rx\""],
    ['=HYPERLINK("a","b")', '"\'=HYPERLINK(""a"",""b"")"'],
    ["Café – naïve", "Café – naïve"],
  ])("%j becomes %j", (value, cell) => {
    expect(csv.text(value)).toBe(cell);
  });
});
