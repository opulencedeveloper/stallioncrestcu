import fs from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ScheduleRows from "@/components/schedules/ScheduleRows";
import ScheduleTimingText from "@/components/transfers/ScheduleTimingText";
import TransferDone from "@/components/transfers/TransferDone";
import TransferReview from "@/components/transfers/TransferReview";
import TransferRows from "@/components/transfers/TransferRows";
import { LAST_DAY, MAX_PAYEE_NICKNAME_LENGTH, SCHEDULE_MAX_COUNT, SCHEDULE_MAX_DAYS_AHEAD } from "@/constants/transfers";
import config from "@/lib/server/config";
import * as payeeEnums from "@/lib/server/payee/enum";
import { scheduleDates } from "@/lib/server/schedule/dates";
import * as scheduleEnums from "@/lib/server/schedule/enum";
import type { IScheduleRule } from "@/lib/server/schedule/interface";
import { scheduleRules } from "@/lib/server/schedule/rules";
import { billPayContent } from "@/resources/payees";
import { scheduleContent, schedulesContent, skipReasons } from "@/resources/schedules";
import type { Account } from "@/types/account";
import type { Payee } from "@/types/payee";
import type { Schedule, ScheduleRule } from "@/types/schedule";
import type { ExternalDetails, ExternalTransfer, TransferForm, TransferRequest } from "@/types/transfer";
import {
  AccountStatus, AccountType, BillerCategory, MoveKind, MoveWhen, ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleSkipReason, ScheduleStatus, TransferDelay, TransferKind, TransferStatus,
} from "@/utils/enum";
import { endsOf, externalDates, nextOf, payeeName, stepsOf } from "@/utils/external-transfers";
import { addDays, changeFormOf, changesOf, checkChange, checkWhen, lastDate, problemWith, ruleBody, ruleOf, transferKindOf, upcoming } from "@/utils/schedules";
import { checkForm, checkPaymentDayLeft, coverFor, EMPTY_FORM, fromAccounts, withDefaults } from "@/utils/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

// Phase 4B screens: bill pay (D53) and schedules (D54) on the client.

const text = (element: ReactElement) => renderToStaticMarkup(element).replace(/<style[^>]*>[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const account = (type: AccountType, availableCents: number, more: Partial<Account> = {}): Account => ({
  id: type, type, maskedNumber: "••••1234", status: AccountStatus.Open, balanceCents: availableCents, holdsCents: 0, availableCents,
  interestRateBps: null, overdraftProtection: type === AccountType.Checking ? false : null, openedOn: "2026-01-01", certificate: null, ...more,
});
const PAYEE: Payee = { id: "p1", billerName: "Velmorra Electric", category: BillerCategory.Electricity, maskedNumber: "••••4410", nickname: "Electric" };
const never = { type: ScheduleEndType.Never };

describe("the client's copies match the server's (D52, D54)", () => {
  it("limits of a schedule, the nickname length and every enum", () => {
    expect(SCHEDULE_MAX_DAYS_AHEAD).toBe(config.schedules.maxDaysAhead);
    expect(SCHEDULE_MAX_COUNT).toBe(config.schedules.maxCount);
    expect(LAST_DAY).toBe(scheduleEnums.LAST_DAY);
    expect(MAX_PAYEE_NICKNAME_LENGTH).toBe(config.payees.maxNicknameLength);
    expect(Object.values(BillerCategory)).toEqual(Object.values(payeeEnums.BillerCategory));
    expect(Object.values(ScheduleFrequency)).toEqual(Object.values(scheduleEnums.ScheduleFrequency));
    expect(Object.values(ScheduleEndType)).toEqual(Object.values(scheduleEnums.ScheduleEndType));
    expect(Object.values(ScheduleStatus)).toEqual(Object.values(scheduleEnums.ScheduleStatus));
    expect(Object.values(ScheduleDateResult)).toEqual(Object.values(scheduleEnums.ScheduleDateResult));
    expect(Object.values(ScheduleSkipReason)).toEqual(Object.values(scheduleEnums.ScheduleSkipReason));
  });

  it("a skipped date has the same reason on the page as in the alert and the email", () => {
    for (const reason of Object.values(ScheduleSkipReason)) expect(skipReasons[reason]).toBe(scheduleRules.reasonText(reason as unknown as scheduleEnums.ScheduleSkipReason));
  });

  // Every rule × first date × end, over a year end, both daylight saving
  // days and February in 2027 and 2028.
  it("the same dates as the server's, and the same refusal of a date", () => {
    const rules: Omit<ScheduleRule, "startDate">[] = [];
    for (const end of [never, { type: ScheduleEndType.Count, count: 3 }, { type: ScheduleEndType.Count, count: 1 }, { type: ScheduleEndType.Date, date: "2028-03-15" }]) {
      rules.push({ frequency: ScheduleFrequency.Weekly, end }, { frequency: ScheduleFrequency.Biweekly, end });
      for (const monthDay of [1, 15, 28, LAST_DAY] as const) rules.push({ frequency: ScheduleFrequency.Monthly, monthDay, end });
    }
    rules.push({ frequency: ScheduleFrequency.Once, end: { type: ScheduleEndType.Count, count: 1 } });
    let compared = 0;
    for (const start of ["2026-12-24", "2027-01-31", "2027-03-14", "2027-10-31", "2027-11-07", "2027-12-31", "2028-01-31", "2028-02-28", "2028-02-29"]) {
      for (const rule of rules) {
        const server = rule as unknown as IScheduleRule;
        expect(upcoming(rule, start, 0, 30)).toEqual(scheduleDates.upcoming(server, start, 0, 30));
        expect(lastDate(rule, start, 0)).toEqual(scheduleDates.last(server, start, 0));
        expect(problemWith(rule, start, "2026-12-18")).toEqual(scheduleDates.problemWith(server, start, "2026-12-18"));
        compared += 1;
      }
    }
    expect(compared).toBe(9 * 25);
    for (const date of ["2026-12-18", "2026-12-19", "2027-12-18", "2027-12-19", "2027-02-29", "nope"]) {
      expect(problemWith({ frequency: ScheduleFrequency.Once }, date, "2026-12-18")).toEqual(scheduleDates.problemWith({ frequency: scheduleEnums.ScheduleFrequency.Once }, date, "2026-12-18"));
    }
  });
});

describe("When on Move money (D54)", () => {
  const today = "2026-12-18";
  const form = (more: Partial<TransferForm>): TransferForm => ({ ...EMPTY_FORM, ...more });

  it("Now needs nothing more; On a date needs a date from tomorrow up to 365 days ahead", () => {
    expect(checkWhen(form({}), today)).toEqual({});
    expect(checkWhen(form({ when: MoveWhen.Date, date: "" }), today)).toEqual({ date: "Choose a date" });
    expect(checkWhen(form({ when: MoveWhen.Date, date: today }), today)).toEqual({ date: "Choose a date from tomorrow on" });
    expect(checkWhen(form({ when: MoveWhen.Date, date: "2026-12-19" }), today)).toEqual({});
    expect(checkWhen(form({ when: MoveWhen.Date, date: addDays(today, 365) }), today)).toEqual({});
    expect(checkWhen(form({ when: MoveWhen.Date, date: addDays(today, 366) }), today)).toEqual({ date: "Choose a date within 365 days" });
  });

  it("Repeating: a first date on the month's day, and an end that makes sense", () => {
    const monthly = { when: MoveWhen.Repeating, frequency: ScheduleFrequency.Monthly };
    expect(checkWhen(form({ ...monthly, monthDay: LAST_DAY, startDate: "2026-12-31" }), today)).toEqual({});
    expect(checkWhen(form({ ...monthly, monthDay: LAST_DAY, startDate: "2026-12-30" }), today)).toEqual({ startDate: "Choose the last day of a month" });
    expect(checkWhen(form({ ...monthly, monthDay: "5", startDate: "2027-01-06" }), today)).toEqual({ startDate: "Choose a date on day 5 of a month" });
    expect(checkWhen(form({ ...monthly, monthDay: "29", startDate: "2027-01-29" }), today)).toMatchObject({ monthDay: "Choose a day of the month" });
    const weekly = { when: MoveWhen.Repeating, frequency: ScheduleFrequency.Weekly, startDate: "2026-12-21" };
    expect(checkWhen(form({ ...weekly, endType: ScheduleEndType.Count, endCount: "0" }), today)).toEqual({ endCount: "Enter a number from 1 to 120" });
    expect(checkWhen(form({ ...weekly, endType: ScheduleEndType.Count, endCount: "121" }), today)).toEqual({ endCount: "Enter a number from 1 to 120" });
    expect(checkWhen(form({ ...weekly, endType: ScheduleEndType.Count, endCount: "120" }), today)).toEqual({});
    expect(checkWhen(form({ ...weekly, endType: ScheduleEndType.Date, endDate: "2026-12-20" }), today)).toEqual({ endDate: "Choose an end date on or after the first date" });
    expect(checkWhen(form({ ...weekly, endType: ScheduleEndType.Date, endDate: "2026-12-21" }), today)).toEqual({});
  });

  it("the request: the kind's own fields, the rule, and no end for a one-time date", () => {
    expect(ruleBody(ruleOf(form({ when: MoveWhen.Date, date: "2027-01-04" })))).toEqual({ frequency: "once", startDate: "2027-01-04" });
    expect(ruleBody(ruleOf(form({ when: MoveWhen.Repeating, frequency: ScheduleFrequency.Monthly, monthDay: LAST_DAY, startDate: "2026-12-31", endType: ScheduleEndType.Count, endCount: "3" })))).toEqual({
      frequency: "monthly", monthDay: "last", startDate: "2026-12-31", end: { type: "count", count: 3 },
    });
    expect(ruleBody(ruleOf(form({ when: MoveWhen.Repeating, frequency: ScheduleFrequency.Weekly, startDate: "2026-12-21" })))).toEqual({ frequency: "weekly", startDate: "2026-12-21", end: { type: "never" } });
    expect([MoveKind.Internal, MoveKind.P2p, MoveKind.BillPay].map((kind) => transferKindOf(kind, TransferKind.ExternalOut))).toEqual(["internal", "p2p", "billpay"]);
    expect(transferKindOf(MoveKind.External, TransferKind.ExternalIn)).toBe("external_in");
  });

  it("in plain words, as the owner's example says", () => {
    const rule: ScheduleRule = { frequency: ScheduleFrequency.Monthly, monthDay: LAST_DAY, startDate: "2026-12-31", end: never };
    expect(scheduleContent.words(rule, "2026-12-31")).toBe("Every month on the last day, starting Thursday, December 31. The next one: Thursday, December 31.");
    expect(scheduleContent.words({ ...rule, frequency: ScheduleFrequency.Weekly, monthDay: undefined, startDate: "2026-12-21" })).toBe("Every week on Monday, starting Monday, December 21.");
    expect(scheduleContent.words({ ...rule, frequency: ScheduleFrequency.Once, startDate: "2027-01-04" }, "2027-01-04")).toBe("Once, on Monday, January 4.");
    expect(scheduleContent.endWords(TransferKind.BillPay, { frequency: ScheduleFrequency.Monthly, end: { type: ScheduleEndType.Count, count: 3 } }, "2027-02-28")).toBe("It ends after 3 payments. The last one: Sunday, February 28.");
    expect(scheduleContent.endWords(TransferKind.Internal, { frequency: ScheduleFrequency.Weekly, end: never }, null)).toBe("It goes on until you cancel it.");
  });
});

describe("Pay a bill (D53)", () => {
  const accounts = [account(AccountType.Checking, 100_00), account(AccountType.Savings, 900_00)];
  const pay = (more: Partial<TransferForm>) => checkForm(MoveKind.BillPay, { ...EMPTY_FORM, fromId: "checking", payeeId: "p1", amount: "5", ...more });

  it("from checking only, to the first payee, never one that is gone", () => {
    expect(fromAccounts(MoveKind.BillPay, accounts).map(({ type }) => type)).toEqual(["checking"]);
    expect(withDefaults({ ...EMPTY_FORM, fromId: "savings" }, accounts, null, [PAYEE], MoveKind.BillPay)).toMatchObject({ fromId: "checking", payeeId: "p1" });
    expect(withDefaults({ ...EMPTY_FORM, payeeId: "gone" }, accounts, null, [PAYEE], MoveKind.BillPay).payeeId).toBe("p1");
    expect(withDefaults({ ...EMPTY_FORM, fromId: "savings" }, accounts, null, null, MoveKind.Internal).fromId).toBe("savings");
  });

  it("a payee and an amount up to $5,000.00, to the cent; the day's limit; no overdraft protection", () => {
    expect(pay({})).toEqual({});
    expect(pay({ payeeId: "" })).toEqual({ payeeId: billPayContent.errors.payee });
    expect(pay({ amount: "5000.00" })).toEqual({});
    expect(pay({ amount: "5000.01" })).toEqual({ amount: billPayContent.errors.limit });
    const dates = { leftTodayCents: { external_out: 0, external_in: 0, billpay: 2_000_00 } } as never;
    expect(checkPaymentDayLeft(2_000_00, dates)).toBeNull();
    expect(checkPaymentDayLeft(2_000_01, dates)).toBe("That amount is too large.");
    const protectedChecking = account(AccountType.Checking, 100_00, { overdraftProtection: true });
    expect(coverFor(MoveKind.BillPay, protectedChecking, 150_00, [protectedChecking, accounts[1]])).toEqual({ overdraftCents: 0, error: "You have $100.00 available in this account. Nothing moved." });
  });

  const DETAILS: ExternalDetails = {
    bankName: "Velmorra Electric", accountName: "Electric", maskedNumber: "••••4410", businessDate: "2027-01-04", settlesOn: "2027-01-05", returnsOn: "2027-01-06", availableOn: null,
    delay: null, cutoffAt: "2027-01-04T21:00:00.000Z", canCancel: true, onHoldCents: 120_00, returnCode: null, failure: null, steps: [{ status: TransferStatus.Pending, date: "2027-01-04" }], finishedOn: null,
  };
  const payment = (status: TransferStatus, more: Partial<ExternalDetails> = {}): ExternalTransfer => ({
    reference: "PAY1", kind: TransferKind.BillPay, status, amountCents: 120_00, overdraftCents: 0, effectiveDate: "2027-01-04", from: { id: "c", type: AccountType.Checking, maskedNumber: "••••1234" }, to: null,
    recipientName: null, note: null, external: { ...DETAILS, ...more }, payee: { billerName: "Velmorra Electric", category: "electricity", maskedNumber: "••••4410", nickname: "Electric" }, schedule: { id: "s1", date: "2027-01-02" },
  });

  it("names the payee, the dates it leaves and is delivered by, and each step", () => {
    expect(payeeName(PAYEE)).toBe("Electric: Velmorra Electric ••••4410");
    expect(payeeName({ ...PAYEE, nickname: null })).toBe("Velmorra Electric ••••4410");
    expect(endsOf(payment(TransferStatus.Pending))).toEqual({ from: "Checking ••••1234", to: "Electric: Velmorra Electric ••••4410" });
    expect(externalDates(TransferKind.BillPay, DETAILS)).toEqual([["Leaves your account", "Jan 4, 2027"], ["Delivered by", "Jan 5, 2027"]]);
    expect(nextOf(payment(TransferStatus.Processing), "2027-01-04")).toEqual(["It is delivered to the biller on Tuesday, January 5."]);
    expect(nextOf(payment(TransferStatus.Posted), "2027-01-05")).toEqual(["If the biller can't take the money, it comes back on Wednesday, January 6."]);
    expect(stepsOf(payment(TransferStatus.Posted, { steps: [{ status: TransferStatus.Pending, date: "2027-01-04" }, { status: TransferStatus.Posted, date: "2027-01-05" }], finishedOn: "2027-01-07" })).map(({ text }) => text)).toEqual([
      "Submitted. The amount went on hold.", "Delivered to the biller.", "Finished. It can't come back any more.",
    ]);
  });

  it("the done page says Delivered by; a row says it was made by a schedule", () => {
    const done = text(createElement(TransferDone, { heading: null, transfer: payment(TransferStatus.Pending), reviewedOverdraftCents: 0, reviewedBusinessDate: "2027-01-04" }));
    for (const words of [billPayContent.doneBody, "Delivered by", "Jan 5, 2027", "Electric: Velmorra Electric ••••4410", "delivered by Tuesday, January 5"]) expect(done).toContain(words);
    expect(text(createElement(TransferRows, { transfers: [payment(TransferStatus.Pending)], label: "x" }))).toContain("Bill payment · Made by a schedule");
  });
});

describe("a schedule on review, done and the list (D54)", () => {
  const request: TransferRequest = {
    kind: MoveKind.BillPay, details: "", key: "the-key", body: {}, from: account(AccountType.Checking, 5), to: null, recipient: null, external: null, isUnknown: false,
    payment: { payee: PAYEE, schedule: null }, amountCents: 120_00, overdraftCents: 0, note: null,
    repeat: {
      rule: { frequency: ScheduleFrequency.Monthly, monthDay: LAST_DAY, startDate: "2027-01-31", end: { type: ScheduleEndType.Count, count: 3 } },
      timing: { businessDate: "2027-02-01", settlesOn: "2027-02-02", availableOn: "2027-02-04", delay: TransferDelay.NotBusinessDay },
    },
  };

  it("review says when, the end and the last date, when the first one leaves and is delivered, and that weekends move it", () => {
    const html = text(createElement(TransferReview, { heading: null, today: "2026-12-18", request, isLoading: false, onSend: () => undefined, onChangeDetails: () => undefined }));
    for (const words of [
      "Every month on the last day, starting Sunday, January 31. The next one: Sunday, January 31.",
      "It ends after 3 payments. The last one: Wednesday, March 31.",
      "The first one leaves your account on Monday, February 1 and is delivered by Tuesday, February 2.",
      scheduleContent.notBusinessDay, scheduleContent.checkedThen, "Set up schedule",
    ]) expect(html).toContain(words);
    expect(html).not.toContain("the-key");
  });

  it("between own accounts: on its date, also on a weekend", () => {
    expect(text(createElement(ScheduleTimingText, { kind: TransferKind.Internal, timing: null }))).toContain(scheduleContent.onItsDate);
  });

  it("the list: the next date, and the business day it is really sent", () => {
    const schedule: Schedule = {
      id: "s1", kind: TransferKind.ExternalOut, status: ScheduleStatus.Active, amountCents: 50_00, from: { id: "c", type: AccountType.Checking, maskedNumber: "••••1234" }, to: null,
      otherName: "Larkmoor Bank Checking ••••4021", note: null, frequency: ScheduleFrequency.Weekly, end: never, startDate: "2027-01-02", nextDate: "2027-01-02",
      upcoming: ["2027-01-02"], lastDate: null, datesRun: 0, createdAt: "2026-12-18T15:00:00.000Z",
      timing: { businessDate: "2027-01-04", settlesOn: "2027-01-05", availableOn: "2027-01-07", delay: TransferDelay.NotBusinessDay },
    };
    const html = text(createElement(ScheduleRows, { schedules: [schedule], label: "x" }));
    for (const words of ["Checking ••••1234 to Larkmoor Bank Checking ••••4021", "Next: Saturday, January 2, sent Monday, January 4, the next business day", "$50.00", "Active"]) expect(html).toContain(words);
    expect(schedulesContent.what(TransferKind.ExternalIn, null, "Savings ••••5678", "Larkmoor")).toBe("From Larkmoor to Savings ••••5678");
  });
});

describe("changing a schedule", () => {
  const schedule: Schedule = {
    id: "s1", kind: TransferKind.Internal, status: ScheduleStatus.Active, amountCents: 250_05, from: null, to: null, otherName: null, note: null,
    frequency: ScheduleFrequency.Monthly, monthDay: LAST_DAY, end: { type: ScheduleEndType.Count, count: 3 }, startDate: "2026-12-31", nextDate: "2027-01-31",
    upcoming: [], lastDate: null, datesRun: 1, createdAt: "2026-12-18T15:00:00.000Z", timing: null,
  };

  it("starts from the schedule, in integer cents, and sends only what changed", () => {
    const form = changeFormOf(schedule);
    expect(form).toEqual({ amount: "250.05", nextDate: "2027-01-31", monthDay: "last", endType: "count", endCount: "3", endDate: "" });
    expect(changesOf(schedule, form, 250_05)).toEqual({});
    expect(changesOf(schedule, { ...form, endCount: "5" }, 300_00)).toEqual({ amountCents: 300_00, end: { type: "count", count: 5 } });
    expect(changesOf(schedule, { ...form, monthDay: "15", nextDate: "2027-02-15" }, 250_05)).toEqual({ nextDate: "2027-02-15", monthDay: 15 });
  });

  it("an end at or below the dates that came, and a next date off the month's day, are refused before anything is sent", () => {
    const form = changeFormOf(schedule);
    expect(checkChange(schedule, form, "2027-01-30")).toEqual({});
    expect(checkChange(schedule, { ...form, endCount: "1" }, "2027-01-30")).toEqual({ endCount: "This schedule has had 1 date already: choose more than that." });
    expect(checkChange(schedule, { ...form, nextDate: "2027-02-27" }, "2027-01-30")).toEqual({ nextDate: "Choose the last day of a month" });
    // A due date keeps its place: unchanged, it isn't checked.
    expect(checkChange(schedule, form, "2027-01-31")).toEqual({});
  });
});

it("neither a key nor anything typed goes to browser storage, on the new pages too", () => {
  const files = ["src/hooks/useScheduleAction.ts", "src/utils/schedules.ts", ...["payees", "schedules"].flatMap((dir) => fs.readdirSync(`src/components/${dir}`).map((name) => `src/components/${dir}/${name}`))];
  for (const file of files) expect(fs.readFileSync(file, "utf8"), file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
});
