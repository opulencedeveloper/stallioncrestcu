import { describe, expect, it } from "vitest";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";

// Source: Board of Governors of the Federal Reserve System, K.8 "Holidays
// Observed", https://www.federalreserve.gov/aboutthefed/k8.htm (2026 to
// 2030), and its earlier edition of February 4, 2025 (2025 to 2029) at
// https://web.archive.org/web/20250529182809/https://www.federalreserve.gov/aboutthefed/k8.htm
// Its notes: a holiday on a Sunday is observed on the Monday; on a Saturday
// the banks are open the Friday before.
const PUBLISHED: Record<string, string[]> = {
  2025: ["01-01", "01-20", "02-17", "05-26", "06-19", "07-04", "09-01", "10-13", "11-11", "11-27", "12-25"],
  2026: ["01-01", "01-19", "02-16", "05-25", "06-19", "07-04", "09-07", "10-12", "11-11", "11-26", "12-25"],
  2027: ["01-01", "01-18", "02-15", "05-31", "06-19", "07-05", "09-06", "10-11", "11-11", "11-25", "12-25"],
  2028: ["01-01", "01-17", "02-21", "05-29", "06-19", "07-04", "09-04", "10-09", "11-11", "11-23", "12-25"],
};

describe("business days (MOV-009)", () => {
  it.each(Object.entries(PUBLISHED))("%s: closed on weekends and on the Federal Reserve's holidays, and on no other day", (year, days) => {
    const holidays = new Set(days.map((day) => `${year}-${day}`));
    for (let date = `${year}-01-01`; date.startsWith(year); date = calendarDate.addDays(date, 1)) {
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      expect(businessCalendar.isBusinessDay(date), date).toBe(weekday !== 0 && weekday !== 6 && !holidays.has(date));
    }
  });

  it("a holiday on a Saturday isn't moved: the Friday before is a business day", () => {
    for (const friday of ["2026-07-03", "2027-12-24", "2027-12-31", "2028-11-10"]) expect(businessCalendar.isBusinessDay(friday), friday).toBe(true);
  });

  it("counts over weekends, holidays next to them and the end of a year", () => {
    const after = (date: string, count?: number) => businessCalendar.after(date, count);
    expect(after("2026-12-16")).toBe("2026-12-17");
    expect(after("2026-12-18")).toBe("2026-12-21");
    expect(after("2026-12-24")).toBe("2026-12-28"); // Friday the 25th, weekend
    expect(after("2027-01-15")).toBe("2027-01-19"); // weekend, then Martin Luther King Jr. Day
    expect(after("2026-12-31")).toBe("2027-01-04");
    expect(after("2027-07-02")).toBe("2027-07-06"); // July 4 on a Sunday
    expect(after("2026-12-30", 3)).toBe("2027-01-05");
    expect(after("2026-11-25", 2)).toBe("2026-11-30"); // Thanksgiving
  });
});

describe("the 4:00 PM cut-off in New York (MOV-009)", () => {
  const dayFor = (iso: string) => businessCalendar.dayFor(new Date(iso));

  it("3:59:59.999 PM is today, 4:00:00 PM the next business day, in winter and in summer", () => {
    expect(dayFor("2026-12-16T20:59:59Z")).toBe("2026-12-16");
    expect(dayFor("2026-12-16T20:59:59.999Z")).toBe("2026-12-16");
    expect(dayFor("2026-12-16T21:00:00Z")).toBe("2026-12-17");
    expect(dayFor("2026-07-15T19:59:59.999Z")).toBe("2026-07-15");
    expect(dayFor("2026-07-15T20:00:00Z")).toBe("2026-07-16");
  });

  it("around both changes of the clocks", () => {
    // Sunday March 8, 2026 and Sunday November 1, 2026.
    expect(businessCalendar.cutoff("2026-03-06").toISOString()).toBe("2026-03-06T21:00:00.000Z");
    expect(businessCalendar.cutoff("2026-03-08").toISOString()).toBe("2026-03-08T20:00:00.000Z");
    expect(businessCalendar.cutoff("2026-03-09").toISOString()).toBe("2026-03-09T20:00:00.000Z");
    expect(businessCalendar.cutoff("2026-10-30").toISOString()).toBe("2026-10-30T20:00:00.000Z");
    expect(businessCalendar.cutoff("2026-11-01").toISOString()).toBe("2026-11-01T21:00:00.000Z");
    expect(businessCalendar.cutoff("2026-11-02").toISOString()).toBe("2026-11-02T21:00:00.000Z");
    expect(dayFor("2026-03-08T06:59:00Z")).toBe("2026-03-09");
    expect(dayFor("2026-03-08T07:00:00Z")).toBe("2026-03-09");
    expect(dayFor("2026-03-09T20:00:00Z")).toBe("2026-03-10");
    expect(dayFor("2026-11-01T05:30:00Z")).toBe("2026-11-02");
    expect(dayFor("2026-11-01T06:30:00Z")).toBe("2026-11-02");
    expect(dayFor("2026-11-02T20:59:59Z")).toBe("2026-11-02");
  });

  it("weekends, holidays and the end of the year, at any hour", () => {
    expect(dayFor("2026-12-19T15:00:00Z")).toBe("2026-12-21"); // Saturday
    expect(dayFor("2026-12-18T21:00:00Z")).toBe("2026-12-21"); // Friday after the cut-off
    expect(dayFor("2027-01-15T21:00:00Z")).toBe("2027-01-19"); // before a Monday holiday
    expect(dayFor("2027-01-18T15:00:00Z")).toBe("2027-01-19"); // on it
    expect(dayFor("2026-12-31T20:59:59Z")).toBe("2026-12-31");
    expect(dayFor("2026-12-31T21:00:00Z")).toBe("2027-01-04");
    // Already the next date in UTC, still the same evening in New York.
    expect(dayFor("2027-01-01T02:00:00Z")).toBe("2027-01-04");
  });
});
