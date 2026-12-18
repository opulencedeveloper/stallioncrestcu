import config from "../config";
import { calendarDate } from "../utils/calendar-date";
import { LAST_DAY, ScheduleEndType, ScheduleFrequency } from "./enum";
import { IScheduleRule } from "./interface";

// The dates of a schedule (D54): New York calendar dates as "YYYY-MM-DD",
// never times, so a year end or a daylight saving day changes nothing. No
// database.
class ScheduleDates {
  // The date after `date`, by the rule alone.
  public following({ frequency, monthDay }: Pick<IScheduleRule, "frequency" | "monthDay">, date: string): string | null {
    if (frequency === ScheduleFrequency.Once) return null;
    if (frequency === ScheduleFrequency.Weekly) return calendarDate.addDays(date, 7);
    if (frequency === ScheduleFrequency.Biweekly) return calendarDate.addDays(date, 14);
    return this.onDay(calendarDate.nextMonth(calendarDate.monthOf(date)), monthDay!);
  }

  // The next date once `datesRun` dates came, or null when the end is
  // reached (D54: the count counts every date, made or skipped).
  public next(rule: Pick<IScheduleRule, "frequency" | "monthDay" | "end">, date: string, datesRun: number): string | null {
    const following = this.following(rule, date);
    return following && this.isWithinEnd(rule, following, datesRun) ? following : null;
  }

  // Whether the date with this many before it is still one of the
  // schedule's.
  public isWithinEnd({ end }: Pick<IScheduleRule, "end">, date: string, datesRun: number) {
    if (end.type === ScheduleEndType.Count) return datesRun < end.count!;
    if (end.type === ScheduleEndType.Date) return date <= end.date!;
    return true;
  }

  // Up to `count` dates from `from` on, for the screens.
  public upcoming(rule: Pick<IScheduleRule, "frequency" | "monthDay" | "end">, from: string | null, datesRun: number, count: number): string[] {
    const dates: string[] = [];
    for (let date = from, run = datesRun; date && dates.length < count; run += 1) {
      dates.push(date);
      date = this.next(rule, date, run + 1);
    }
    return dates;
  }

  // The last date, when there is one: a count or a date says when.
  public last(rule: Pick<IScheduleRule, "frequency" | "monthDay" | "end">, from: string, datesRun: number): string | null {
    if (rule.frequency !== ScheduleFrequency.Once && rule.end.type === ScheduleEndType.Never) return null;
    let date = from;
    for (let run = datesRun; ; run += 1) {
      const next = this.next(rule, date, run + 1);
      if (!next) return date;
      date = next;
    }
  }

  // A first or next date: from tomorrow up to 365 days ahead, and for a
  // monthly schedule on its day of the month.
  public problemWith(rule: Pick<IScheduleRule, "frequency" | "monthDay">, date: string, today: string): string | null {
    if (!calendarDate.isValid(date)) return "Choose a date";
    if (date <= today) return "Choose a date from tomorrow on";
    if (date > calendarDate.addDays(today, config.schedules.maxDaysAhead)) return `Choose a date within ${config.schedules.maxDaysAhead} days`;
    if (rule.frequency === ScheduleFrequency.Monthly && this.onDay(calendarDate.monthOf(date), rule.monthDay!) !== date) {
      return rule.monthDay === LAST_DAY ? "Choose the last day of a month" : `Choose a date on day ${rule.monthDay} of a month`;
    }
    return null;
  }

  // Day 1 to 28 of a month, or its last day.
  public onDay(month: string, monthDay: number | typeof LAST_DAY) {
    return monthDay === LAST_DAY ? calendarDate.lastDay(month) : `${month}-${String(monthDay).padStart(2, "0")}`;
  }
}

export const scheduleDates = new ScheduleDates();
