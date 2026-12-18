import { describe, expect, it } from "vitest";
import { scheduleDates } from "@/lib/server/schedule/dates";
import { ScheduleEndType, ScheduleFrequency } from "@/lib/server/schedule/enum";
import type { IScheduleRule } from "@/lib/server/schedule/interface";

// D54: New York calendar dates only, so a year end or a daylight saving day
// changes nothing.
const never = { type: ScheduleEndType.Never };
const rule = (frequency: ScheduleFrequency, more: Partial<IScheduleRule> = {}): IScheduleRule => ({ frequency, end: never, ...more });
const dates = (r: IScheduleRule, from: string, count = 6) => scheduleDates.upcoming(r, from, 0, count);

describe("the dates of a schedule (D54)", () => {
  it("weekly and every 2 weeks, over a year end and both daylight saving days", () => {
    expect(dates(rule(ScheduleFrequency.Weekly), "2026-12-24", 3)).toEqual(["2026-12-24", "2026-12-31", "2027-01-07"]);
    expect(dates(rule(ScheduleFrequency.Weekly), "2027-03-07", 2)).toEqual(["2027-03-07", "2027-03-14"]);
    expect(dates(rule(ScheduleFrequency.Biweekly), "2027-10-31", 3)).toEqual(["2027-10-31", "2027-11-14", "2027-11-28"]);
  });

  it("monthly on the last day: February 2027 has 28 days, 2028 has 29", () => {
    const last = rule(ScheduleFrequency.Monthly, { monthDay: "last" });
    expect(dates(last, "2027-01-31", 4)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(dates(last, "2028-01-31", 3)).toEqual(["2028-01-31", "2028-02-29", "2028-03-31"]);
    expect(dates(last, "2027-12-31", 2)).toEqual(["2027-12-31", "2028-01-31"]);
  });

  it("monthly on day 28 and day 1, over a year end", () => {
    expect(dates(rule(ScheduleFrequency.Monthly, { monthDay: 28 }), "2027-11-28", 4)).toEqual(["2027-11-28", "2027-12-28", "2028-01-28", "2028-02-28"]);
    expect(dates(rule(ScheduleFrequency.Monthly, { monthDay: 1 }), "2027-12-01", 2)).toEqual(["2027-12-01", "2028-01-01"]);
  });

  it("once: one date", () => {
    expect(dates(rule(ScheduleFrequency.Once, { end: { type: ScheduleEndType.Count, count: 1 } }), "2027-02-14")).toEqual(["2027-02-14"]);
    expect(scheduleDates.next(rule(ScheduleFrequency.Once), "2027-02-14", 1)).toBeNull();
  });

  it("ends after a count, which counts every date that came", () => {
    const three = rule(ScheduleFrequency.Weekly, { end: { type: ScheduleEndType.Count, count: 3 } });
    expect(dates(three, "2027-01-04")).toEqual(["2027-01-04", "2027-01-11", "2027-01-18"]);
    expect(scheduleDates.upcoming(three, "2027-01-11", 1, 6)).toEqual(["2027-01-11", "2027-01-18"]);
    expect(scheduleDates.next(three, "2027-01-18", 3)).toBeNull();
    expect(scheduleDates.last(three, "2027-01-04", 0)).toBe("2027-01-18");
  });

  it("ends on a date, that date included", () => {
    const until = rule(ScheduleFrequency.Biweekly, { end: { type: ScheduleEndType.Date, date: "2027-02-01" } });
    expect(dates(until, "2027-01-04")).toEqual(["2027-01-04", "2027-01-18", "2027-02-01"]);
    expect(scheduleDates.last(until, "2027-01-04", 0)).toBe("2027-02-01");
    expect(scheduleDates.last(rule(ScheduleFrequency.Weekly), "2027-01-04", 0)).toBeNull();
  });

  it("a first or next date: from tomorrow up to 365 days ahead, on the month's day", () => {
    const today = "2027-01-15";
    const weekly = rule(ScheduleFrequency.Weekly);
    expect(scheduleDates.problemWith(weekly, "2027-01-15", today)).toBe("Choose a date from tomorrow on");
    expect(scheduleDates.problemWith(weekly, "2027-01-16", today)).toBeNull();
    expect(scheduleDates.problemWith(weekly, "2028-01-15", today)).toBeNull();
    expect(scheduleDates.problemWith(weekly, "2028-01-16", today)).toBe("Choose a date within 365 days");
    expect(scheduleDates.problemWith(weekly, "2027-02-30", today)).toBe("Choose a date");
    expect(scheduleDates.problemWith(rule(ScheduleFrequency.Monthly, { monthDay: 5 }), "2027-02-06", today)).toBe("Choose a date on day 5 of a month");
    expect(scheduleDates.problemWith(rule(ScheduleFrequency.Monthly, { monthDay: "last" }), "2027-02-27", today)).toBe("Choose the last day of a month");
    expect(scheduleDates.problemWith(rule(ScheduleFrequency.Monthly, { monthDay: "last" }), "2027-02-28", today)).toBeNull();
  });
});
