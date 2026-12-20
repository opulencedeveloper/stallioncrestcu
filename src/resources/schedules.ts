import { SCHEDULE_MAX_COUNT, SCHEDULE_MAX_DAYS_AHEAD } from "@/constants/transfers";
import { MonthDay, ScheduleRule, ScheduleTiming } from "@/types/schedule";
import { formatWeekday } from "@/utils/date";
import { MoveWhen, ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleSkipReason, ScheduleStatus, TransferDelay, TransferKind } from "@/utils/enum";

const weekdayName = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
const dayName = (date: string) => weekdayName.format(new Date(`${date}T00:00:00Z`));
const noun = (kind: TransferKind, count = 1) => `${kind === TransferKind.BillPay ? "payment" : "transfer"}${count === 1 ? "" : "s"}`;

// When a schedule moves money, in plain words (D54).
export const scheduleContent = {
  when: "When",
  whens: { [MoveWhen.Now]: "Now", [MoveWhen.Date]: "On a date", [MoveWhen.Repeating]: "Repeating" },
  date: "Date",
  dateHint: `From tomorrow up to ${SCHEDULE_MAX_DAYS_AHEAD} days ahead.`,
  frequency: "How often",
  frequencies: { [ScheduleFrequency.Weekly]: "Every week", [ScheduleFrequency.Biweekly]: "Every 2 weeks", [ScheduleFrequency.Monthly]: "Every month" } as Record<Exclude<ScheduleFrequency, ScheduleFrequency.Once>, string>,
  monthDay: "Day of the month",
  lastDayOption: "Last day of the month",
  dayOption: (day: number) => `Day ${day}`,
  startDate: "First date",
  startHint: `From tomorrow up to ${SCHEDULE_MAX_DAYS_AHEAD} days ahead. For every month: on the day you chose.`,
  end: "Ends",
  ends: { [ScheduleEndType.Never]: "When I cancel it", [ScheduleEndType.Count]: "After a number of payments", [ScheduleEndType.Date]: "On a date" },
  endCount: "Number of payments",
  endCountHint: `1 to ${SCHEDULE_MAX_COUNT}, skipped ones included.`,
  endDate: "Last date",

  // "Every month on the last day, starting Thursday, December 31. The next
  // one: Thursday, December 31."
  words: ({ frequency, monthDay, startDate }: Pick<ScheduleRule, "frequency" | "monthDay" | "startDate">, nextDate?: string | null) => {
    const how =
      frequency === ScheduleFrequency.Once
        ? `Once, on ${formatWeekday(startDate)}.`
        : `${
            frequency === ScheduleFrequency.Monthly
              ? `Every month on ${monthDay === "last" ? "the last day" : `day ${monthDay}`}`
              : `${frequency === ScheduleFrequency.Weekly ? "Every week" : "Every 2 weeks"} on ${dayName(startDate)}`
          }, starting ${formatWeekday(startDate)}.`;
    return nextDate && frequency !== ScheduleFrequency.Once ? `${how} The next one: ${formatWeekday(nextDate)}.` : how;
  },
  endWords: (kind: TransferKind, { frequency, end }: Pick<ScheduleRule, "frequency" | "end">, last: string | null) => {
    if (frequency === ScheduleFrequency.Once) return null;
    if (end.type === ScheduleEndType.Never) return "It goes on until you cancel it.";
    const lastOne = last ? ` The last one: ${formatWeekday(last)}.` : "";
    if (end.type === ScheduleEndType.Count) return `It ends after ${end.count} ${noun(kind, end.count)}.${lastOne}`;
    return `It ends by ${formatWeekday(end.date!)}.${lastOne}`;
  },
  // With another bank or a payee: when one date's money leaves and arrives.
  timing: (kind: TransferKind, { businessDate, settlesOn, availableOn }: ScheduleTiming, which = "The first one") => {
    if (kind === TransferKind.BillPay) return `${which} leaves your account on ${formatWeekday(businessDate)} and is delivered by ${formatWeekday(settlesOn)}.`;
    if (kind === TransferKind.ExternalOut) return `${which} leaves your account on ${formatWeekday(businessDate)} and reaches the other bank on ${formatWeekday(settlesOn)}.`;
    return `${which} is added to your account, on hold, on ${formatWeekday(businessDate)}. You can use it from ${formatWeekday(availableOn)}.`;
  },
  notBusinessDay: "Saturdays, Sundays and holidays aren't business days: on those dates it is sent on the next business day.",
  onItsDate: "Each one moves on its date, also on a weekend or a holiday.",
  checkedThen: "Nothing is held or counted until its date. Each date is checked then: if it can't be made (not enough money, a limit, an account), that date is skipped, nothing moves, and you get an alert and an email.",
  // On the list: the next date, and when it really goes.
  next: (date: string) => `Next: ${formatWeekday(date)}`,
  sentOn: (timing: ScheduleTiming) => (timing.delay === TransferDelay.NotBusinessDay ? `sent ${formatWeekday(timing.businessDate)}, the next business day` : null),

  errors: {
    // The server's words (schedule/dates.ts and schedule/service.ts).
    date: "Choose a date",
    fromTomorrow: "Choose a date from tomorrow on",
    withinDays: `Choose a date within ${SCHEDULE_MAX_DAYS_AHEAD} days`,
    monthDay: (monthDay: MonthDay) => (monthDay === "last" ? "Choose the last day of a month" : `Choose a date on day ${monthDay} of a month`),
    chooseMonthDay: "Choose a day of the month",
    count: `Enter a number from 1 to ${SCHEDULE_MAX_COUNT}`,
    countAbove: (datesRun: number) => `This schedule has had ${datesRun} ${datesRun === 1 ? "date" : "dates"} already: choose more than that.`,
    endDate: "Choose the end date",
    endBeforeStart: "Choose an end date on or after the first date",
    endBeforeNext: "Choose an end date on or after the next date.",
  },
};

export const scheduleStatusNames: Record<ScheduleStatus, string> = {
  [ScheduleStatus.Active]: "Active",
  [ScheduleStatus.Finished]: "Finished",
  [ScheduleStatus.Cancelled]: "Cancelled",
};

export const scheduleDateNames: Record<ScheduleDateResult | "next", string> = {
  [ScheduleDateResult.Made]: "Made",
  [ScheduleDateResult.Skipped]: "Skipped",
  next: "Next",
};

// The server's words (schedule/rules.ts; a test compares them).
export const skipReasons: Record<ScheduleSkipReason, string> = {
  [ScheduleSkipReason.InsufficientFunds]: "there wasn't enough money available in the account",
  [ScheduleSkipReason.OverLimit]: "it was over a limit that day",
  [ScheduleSkipReason.AccountNotOpen]: "an account couldn't be used for transfers",
  [ScheduleSkipReason.RecipientUnavailable]: "the member couldn't receive money",
  [ScheduleSkipReason.LinkedAccountGone]: "the account at the other bank was no longer linked",
  [ScheduleSkipReason.PayeeGone]: "the payee was removed",
  [ScheduleSkipReason.MemberNotActive]: "your membership couldn't move money",
  [ScheduleSkipReason.MemberLocked]: "your online banking access was locked",
  [ScheduleSkipReason.SkippedByMember]: "you skipped it",
};

// The list, one schedule, and changing it.
export const schedulesContent = {
  title: "Schedules",
  intro: "Transfers and payments set up for a later date, once or repeating.",
  loading: "Loading your schedules",
  empty: "You have no schedules. Choose “On a date” or “Repeating” when you move money.",
  moveMoney: "Move money",
  active: "Active",
  finished: "Finished and cancelled",
  noneActive: "No active schedules.",
  noneFinished: "None yet.",
  // What it moves, in a few words.
  what: (kind: TransferKind, from: string | null, to: string | null, other: string | null) => {
    if (kind === TransferKind.Internal) return `${from} to ${to}`;
    if (kind === TransferKind.ExternalIn) return `From ${other} to ${to}`;
    return `${from} to ${other}`;
  },
  kindNames: {
    [TransferKind.Internal]: "Between my accounts",
    [TransferKind.P2p]: "To another member",
    [TransferKind.ExternalOut]: "To another bank",
    [TransferKind.ExternalIn]: "From another bank",
    [TransferKind.BillPay]: "Bill payment",
  } as Record<TransferKind, string>,

  detailTitle: "Schedule",
  all: "All schedules",
  loadingOne: "Loading the schedule",
  rows: { kind: "Kind", from: "From", to: "To", amount: "Amount", note: "Note", when: "When", ends: "Ends", created: "Set up" },
  datesTitle: "Dates so far",
  noDates: "No date has come yet.",
  nextTitle: "What happens next",
  upcoming: "Coming dates",
  noNext: { [ScheduleStatus.Finished]: "Its last date came. Nothing more will be made.", [ScheduleStatus.Cancelled]: "You cancelled it. Nothing more will be made." } as Record<Exclude<ScheduleStatus, ScheduleStatus.Active>, string>,
  skippedBecause: (reason: string) => `Skipped: ${reason}.`,
  viewTransfer: (reference: string) => `Transfer ${reference}`,
  change: "Change",
  skip: "Skip next",
  cancel: "Cancel schedule",
  keep: "Keep it",
  skipTitle: "Skip the next date?",
  skipBody: (date: string) => `Nothing is made on ${formatWeekday(date)}. The schedule goes on after that.`,
  skipConfirm: "Skip it",
  skipping: "Skipping…",
  cancelTitle: "Cancel this schedule?",
  cancelBody: "Nothing more will be made. Transfers it already made stay as they are.",
  cancelConfirm: "Cancel schedule",
  cancelling: "Cancelling…",
  unknown: "The connection was lost before we got an answer. Choose “Try again” to see the result: it can't happen twice.",
  tryAgain: "Try again",
  madeBy: "Made by a schedule",

  changeTitle: "Change the schedule",
  changeIntro: "Changes apply to the dates still to come. What it already made stays as it is.",
  amount: "Amount in dollars",
  nextDate: "Next date",
  save: "Save changes",
  saveTitle: "Save these changes?",
  saveBody: "They apply from the next date on.",
  saveConfirm: "Save changes",
  saving: "Saving…",
  nothingChanged: "Change the amount, the next date or the end first.",
  back: "Back to the schedule",
  notActive: "This schedule isn't active any more, so it can't be changed.",
};
