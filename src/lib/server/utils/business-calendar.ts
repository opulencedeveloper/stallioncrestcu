import config from "../config";
import { calendarDate } from "./calendar-date";

const [SUNDAY, MONDAY, THURSDAY, SATURDAY] = [0, 1, 4, 6];
const LAST = -1;

// Fixed days of the Federal Reserve: one on a Sunday is observed on the
// Monday after it, one on a Saturday isn't moved.
const FIXED = ["01-01", "06-19", "07-04", "11-11", "12-25"];
// Month, weekday, which one of the month.
const FLOATING: [number, number, number][] = [
  [1, MONDAY, 3], // Martin Luther King Jr. Day
  [2, MONDAY, 3], // Washington's Birthday
  [5, MONDAY, LAST], // Memorial Day
  [9, MONDAY, 1], // Labor Day
  [10, MONDAY, 2], // Columbus Day
  [11, THURSDAY, 4], // Thanksgiving Day
];

// The days on which money moves between banks (Q5, D49): Monday to Friday
// in New York without Federal Reserve holidays, up to 4:00 PM. Computed,
// with no list of years.
class BusinessCalendar {
  public isBusinessDay(date: string): boolean {
    const weekday = calendarDate.weekday(date);
    return weekday !== SUNDAY && weekday !== SATURDAY && !this.isHoliday(date);
  }

  // The first business day after `date`, or the one `count` days later.
  public after(date: string, count = 1): string {
    let found = date;
    for (let left = count; left > 0; ) {
      found = calendarDate.addDays(found, 1);
      if (this.isBusinessDay(found)) left -= 1;
    }
    return found;
  }

  // The business day something sent at this moment belongs to: today before
  // the cut-off, otherwise the next one.
  public dayFor(moment: Date): string {
    const today = calendarDate.of(moment);
    return this.isBusinessDay(today) && moment < this.cutoff(today) ? today : this.after(today);
  }

  // 4:00 PM on that day in New York, summer or winter time.
  public cutoff(date: string): Date {
    return calendarDate.momentOf(date, config.calendar.cutoffHour);
  }

  private isHoliday(date: string): boolean {
    const monthDay = date.slice(5);
    if (FIXED.includes(monthDay)) return true;
    if (calendarDate.weekday(date) === MONDAY && FIXED.includes(calendarDate.addDays(date, -1).slice(5))) return true;
    return FLOATING.some(([month, weekday, which]) => Number(date.slice(5, 7)) === month && calendarDate.weekday(date) === weekday && this.isNth(date, which));
  }

  private isNth(date: string, which: number) {
    if (which === LAST) return calendarDate.monthOf(calendarDate.addDays(date, 7)) !== calendarDate.monthOf(date);
    return Math.ceil(Number(date.slice(8)) / 7) === which;
  }
}

export const businessCalendar = new BusinessCalendar();
