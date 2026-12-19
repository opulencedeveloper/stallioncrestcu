import { clock } from "../clock/service";
import config from "../config";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Calendar dates as "YYYY-MM-DD" and months as "YYYY-MM", in the ledger's
// time zone (D36). Text compares and sorts like dates and never shifts.
class CalendarDate {
  private readonly format = new Intl.DateTimeFormat("en-US", {
    timeZone: config.ledger.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  private readonly hour = new Intl.DateTimeFormat("en-US", { timeZone: config.ledger.timeZone, hour: "numeric", hourCycle: "h23" });

  // The date in New York at this moment.
  public of(moment: Date): string {
    const parts = new Map(this.format.formatToParts(moment).map(({ type, value }) => [type, value]));
    return `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
  }

  public today(): string {
    return this.of(clock.now());
  }

  // That hour of that day in New York, which is 4 or 5 hours behind UTC.
  // Not for the hours around 2 AM, which can be missing or come twice.
  public momentOf(date: string, hour: number): Date {
    const [year, month, day] = date.split("-").map(Number);
    const summer = new Date(Date.UTC(year, month - 1, day, hour + 4));
    return Number(this.hour.format(summer)) === hour ? summer : new Date(Date.UTC(year, month - 1, day, hour + 5));
  }

  public addDays(date: string, count: number): string {
    const [year, month, day] = date.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10);
  }

  // 0 is Sunday.
  public weekday(date: string): number {
    const [year, month, day] = date.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  }

  public isValid(text: string): boolean {
    const match = DATE.exec(text);
    if (!match) return false;
    const [year, month, day] = match.slice(1).map(Number);
    return year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= this.daysIn(year, month);
  }

  public monthOf(date: string): string {
    return date.slice(0, 7);
  }

  public nextMonth(month: string): string {
    const [year, number] = month.split("-").map(Number);
    return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
  }

  public firstDay(month: string): string {
    return `${month}-01`;
  }

  public lastDay(month: string): string {
    const [year, number] = month.split("-").map(Number);
    return `${month}-${String(this.daysIn(year, number)).padStart(2, "0")}`;
  }

  // From the month of `date` up to the last one that is over in New York.
  public finishedMonthsSince(date: string): string[] {
    const current = this.monthOf(this.today());
    const months: string[] = [];
    for (let month = this.monthOf(date); month < current; month = this.nextMonth(month)) months.push(month);
    return months;
  }

  // 366 in a leap year (D57).
  public daysInYear(date: string): number {
    const year = Number(date.slice(0, 4));
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  }

  public daysInMonth(month: string): number {
    const [year, number] = month.split("-").map(Number);
    return this.daysIn(year, number);
  }

  // "November"
  public monthName(month: string): string {
    return new Date(`${month}-15T12:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  }

  private daysIn(year: number, month: number) {
    // Day 0 of the next month; UTC, so no time zone is involved.
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }
}

export const calendarDate = new CalendarDate();
