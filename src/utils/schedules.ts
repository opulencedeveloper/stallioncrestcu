import { LAST_DAY, SCHEDULE_MAX_COUNT, SCHEDULE_MAX_DAYS_AHEAD } from "@/constants/transfers";
import { scheduleContent as t } from "@/resources/schedules";
import { ScheduleChangeErrors, ScheduleChangeForm, ScheduleEnd, ScheduleRule, MonthDay, Schedule } from "@/types/schedule";
import { SteppedKind, TransferErrors, TransferForm } from "@/types/transfer";
import { MoveKind, MoveWhen, ScheduleEndType, ScheduleFrequency, TransferKind } from "./enum";

// A schedule's dates (D54), as the server works them out in
// src/lib/server/schedule/dates.ts (a test compares them). Calendar dates
// are text, "YYYY-MM-DD", counted in UTC so no time zone moves them. The
// server decides; these are for the form and the review.

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
type Rule = Pick<ScheduleRule, "frequency" | "monthDay" | "end">;

const parts = (date: string) => date.split("-").map(Number);

export function addDays(date: string, count: number): string {
  const [year, month, day] = parts(date);
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10);
}

export function isValidDate(text: string): boolean {
  const match = DATE.exec(text);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  return year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// "2027-02" → "2027-02-28"
const lastDay = (month: string) => {
  const [year, number] = parts(month);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};
const nextMonth = (month: string) => {
  const [year, number] = parts(month);
  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
};

export const onDay = (month: string, monthDay: MonthDay) => (monthDay === LAST_DAY ? lastDay(month) : `${month}-${String(monthDay).padStart(2, "0")}`);

// The date after `date`, by the rule alone.
function following({ frequency, monthDay }: Pick<Rule, "frequency" | "monthDay">, date: string): string | null {
  if (frequency === ScheduleFrequency.Once) return null;
  if (frequency === ScheduleFrequency.Weekly) return addDays(date, 7);
  if (frequency === ScheduleFrequency.Biweekly) return addDays(date, 14);
  return onDay(nextMonth(date.slice(0, 7)), monthDay!);
}

// The count counts every date that came, made or skipped.
export function isWithinEnd({ end }: Pick<Rule, "end">, date: string, datesRun: number) {
  if (end.type === ScheduleEndType.Count) return datesRun < end.count!;
  if (end.type === ScheduleEndType.Date) return date <= end.date!;
  return true;
}

function next(rule: Rule, date: string, datesRun: number): string | null {
  const after = following(rule, date);
  return after && isWithinEnd(rule, after, datesRun) ? after : null;
}

// Up to `count` dates from `from` on.
export function upcoming(rule: Rule, from: string | null, datesRun: number, count: number): string[] {
  const dates: string[] = [];
  for (let date = from, run = datesRun; date && dates.length < count; run += 1) {
    dates.push(date);
    date = next(rule, date, run + 1);
  }
  return dates;
}

// The last date, when a count or a date says when.
export function lastDate(rule: Rule, from: string, datesRun: number): string | null {
  if (rule.frequency !== ScheduleFrequency.Once && rule.end.type === ScheduleEndType.Never) return null;
  let date = from;
  for (let run = datesRun; ; run += 1) {
    const after = next(rule, date, run + 1);
    if (!after) return date;
    date = after;
  }
}

// A first or next date: from tomorrow up to 365 days ahead, and for a
// monthly schedule on its day. The server's words.
export function problemWith(rule: Pick<Rule, "frequency" | "monthDay">, date: string, today: string): string | null {
  if (!isValidDate(date)) return t.errors.date;
  if (date <= today) return t.errors.fromTomorrow;
  if (date > addDays(today, SCHEDULE_MAX_DAYS_AHEAD)) return t.errors.withinDays;
  if (rule.frequency === ScheduleFrequency.Monthly && rule.monthDay !== undefined && onDay(date.slice(0, 7), rule.monthDay) !== date) return t.errors.monthDay(rule.monthDay);
  return null;
}

// The earliest and latest date a date field offers.
export const dateRange = (today: string) => ({ min: addDays(today, 1), max: addDays(today, SCHEDULE_MAX_DAYS_AHEAD) });

const monthDayOf = (text: string): MonthDay | undefined => (text === LAST_DAY ? LAST_DAY : /^\d{1,2}$/.test(text) && Number(text) >= 1 && Number(text) <= 28 ? Number(text) : undefined);
const countOf = (text: string) => (/^\d{1,3}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= SCHEDULE_MAX_COUNT ? Number(text) : null);

function endOf(type: ScheduleEndType, count: string, date: string): ScheduleEnd {
  if (type === ScheduleEndType.Count) return { type, count: countOf(count) ?? 0 };
  if (type === ScheduleEndType.Date) return { type, date };
  return { type: ScheduleEndType.Never };
}

// The rule the form describes. Only for "On a date" and "Repeating".
export function ruleOf(form: TransferForm): ScheduleRule {
  if (form.when === MoveWhen.Date) return { frequency: ScheduleFrequency.Once, end: { type: ScheduleEndType.Count, count: 1 }, startDate: form.date };
  return {
    frequency: form.frequency,
    ...(form.frequency === ScheduleFrequency.Monthly && { monthDay: monthDayOf(form.monthDay) }),
    end: endOf(form.endType, form.endCount, form.endDate),
    startDate: form.startDate,
  };
}

// What "When" can say before anything is sent.
export function checkWhen(form: TransferForm, today: string | null): TransferErrors {
  if (form.when === MoveWhen.Now || !today) return {};
  if (form.when === MoveWhen.Date) {
    const problem = problemWith({ frequency: ScheduleFrequency.Once }, form.date, today);
    return problem ? { date: problem } : {};
  }
  const errors: TransferErrors = {};
  const isMonthly = form.frequency === ScheduleFrequency.Monthly;
  const monthDay = monthDayOf(form.monthDay);
  if (isMonthly && monthDay === undefined) errors.monthDay = t.errors.chooseMonthDay;
  const problem = problemWith({ frequency: form.frequency, monthDay: isMonthly ? monthDay : undefined }, form.startDate, today);
  if (problem) errors.startDate = problem;
  if (form.endType === ScheduleEndType.Count && countOf(form.endCount) === null) errors.endCount = t.errors.count;
  if (form.endType === ScheduleEndType.Date) {
    if (!isValidDate(form.endDate)) errors.endDate = t.errors.endDate;
    else if (!problem && form.endDate < form.startDate) errors.endDate = t.errors.endBeforeStart;
  }
  return errors;
}

// The schedule body's kind, for each choice on Move money.
export const transferKindOf = (kind: MoveKind, direction: TransferKind): TransferKind =>
  ({ [MoveKind.Internal]: TransferKind.Internal, [MoveKind.P2p]: TransferKind.P2p, [MoveKind.External]: direction, [MoveKind.BillPay]: TransferKind.BillPay })[kind];

export const isStepped = (kind: TransferKind): kind is SteppedKind => kind === TransferKind.ExternalOut || kind === TransferKind.ExternalIn || kind === TransferKind.BillPay;

// The schedule's own fields, for the request.
export function ruleBody(rule: ScheduleRule) {
  return {
    frequency: rule.frequency,
    ...(rule.monthDay !== undefined && { monthDay: rule.monthDay }),
    startDate: rule.startDate,
    ...(rule.frequency !== ScheduleFrequency.Once && { end: rule.end }),
  };
}

// The change form, filled from the schedule.
export function changeFormOf(schedule: Schedule): ScheduleChangeForm {
  return {
    // Integer math only (design.md §10).
    amount: `${Math.floor(schedule.amountCents / 100)}.${String(schedule.amountCents % 100).padStart(2, "0")}`,
    nextDate: schedule.nextDate ?? "",
    monthDay: schedule.monthDay === undefined ? "" : String(schedule.monthDay),
    endType: schedule.frequency === ScheduleFrequency.Once ? ScheduleEndType.Never : schedule.end.type,
    endCount: schedule.end.count ? String(schedule.end.count) : "",
    endDate: schedule.end.date ?? "",
  };
}

// Only what changed: a date that is already due keeps its place.
export function changesOf(schedule: Schedule, form: ScheduleChangeForm, amountCents: number | null) {
  const isOnce = schedule.frequency === ScheduleFrequency.Once;
  const monthDay = monthDayOf(form.monthDay);
  const end = endOf(form.endType, form.endCount, form.endDate);
  const isNewEnd = !isOnce && (end.type !== schedule.end.type || end.count !== schedule.end.count || end.date !== schedule.end.date);
  return {
    ...(amountCents !== null && amountCents !== schedule.amountCents && { amountCents }),
    ...(form.nextDate !== schedule.nextDate && { nextDate: form.nextDate }),
    ...(schedule.frequency === ScheduleFrequency.Monthly && monthDay !== undefined && monthDay !== schedule.monthDay && { monthDay }),
    ...(isNewEnd && { end: end.type === ScheduleEndType.Count ? { type: end.type, count: end.count } : end }),
  };
}

// What the change form can say before anything is sent.
export function checkChange(schedule: Schedule, form: ScheduleChangeForm, today: string | null): ScheduleChangeErrors {
  const errors: ScheduleChangeErrors = {};
  const isMonthly = schedule.frequency === ScheduleFrequency.Monthly;
  const monthDay = monthDayOf(form.monthDay);
  if (isMonthly && monthDay === undefined) errors.monthDay = t.errors.chooseMonthDay;
  const isNewDate = form.nextDate !== schedule.nextDate || (isMonthly && monthDay !== schedule.monthDay);
  const problem = today && isNewDate ? problemWith({ frequency: schedule.frequency, monthDay }, form.nextDate, today) : null;
  if (problem) errors.nextDate = problem;
  if (schedule.frequency === ScheduleFrequency.Once) return errors;
  if (form.endType === ScheduleEndType.Count) {
    const count = countOf(form.endCount);
    if (count === null) errors.endCount = t.errors.count;
    else if (count <= schedule.datesRun) errors.endCount = t.errors.countAbove(schedule.datesRun);
  }
  if (form.endType === ScheduleEndType.Date) {
    if (!isValidDate(form.endDate)) errors.endDate = t.errors.endDate;
    else if (!problem && form.endDate < form.nextDate) errors.endDate = t.errors.endBeforeNext;
  }
  return errors;
}
