import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditTargetType } from "@/lib/server/audit/enum";
import { clock } from "@/lib/server/clock/service";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { Schedule, ScheduleDate } from "@/lib/server/schedule/entity";
import { ScheduleStatus } from "@/lib/server/schedule/enum";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { TransferKind } from "@/lib/server/transfer/enum";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { formatDate } from "@/utils/date";
import { goTo, IN, link, money, OUT, plainMonday, runJobs, stored, transfersOf, unlink } from "../../support/external";
import { emailsTo } from "../../support/members";
import { addPayee, removePayee } from "../../support/payees";
import { cancelSchedule, changeSchedule, createSchedule, ownMonthly, scheduleDetails, schedulesOf, skipSchedule } from "../../support/schedules";
import { createPayer, find, freshRateLimits, rowsOf, sendOwn, setBalance, type Payer } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

// D54, MOV-011 and MOV-012: scheduled and recurring transfers, made by the
// `schedules` job through the same services as the member's own.

let who: Payer;
let monday: string;
const day = (count: number) => calendarDate.addDays(monday, count);
const job = { type: "job", id: "schedules" };

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample"); // checking $1,000.00, savings $2,000.00
  monday = plainMonday();
  await goTo(monday);
});

const weekly = (more: Record<string, unknown> = {}) => ({
  kind: "internal",
  fromAccountId: who.checking.publicId,
  toAccountId: who.savings.publicId,
  amountCents: 10_00,
  frequency: "weekly",
  startDate: day(1),
  end: { type: "never" },
  ...more,
});
const datesOf = async (id: string) => (await ScheduleDate.find({ scheduleId: (await Schedule.findOne({ publicId: id }).lean())!._id }).sort({ date: 1 }).lean()).map(({ date, result, reason }) => [date, result, reason ?? null]);
const auditOf = async (id: string) => {
  const { _id } = (await Schedule.findOne({ publicId: id }).lean())!;
  return (await AuditLog.find({ "target.type": AuditTargetType.Schedule, "target.id": String(_id) }).sort({ _id: 1 }).lean()).map(({ action, actor }) => [action, actor.type]);
};

describe("E12: a recurring transfer's run (MOV-012, D54)", () => {
  it("monthly on the last day, $250.00 checking → savings: the date's transfer, journal, record and next date", async () => {
    // The next month whose last day is a Sunday (2027-01-31 in the example).
    const sunday = monthEndOnSunday();
    const [second, third, fourth, fifth] = monthEndsAfter(sunday, 4);
    const created = await createSchedule(who, ownMonthly(who, sunday));
    expect(created.status).toBe(201);
    const { schedule } = created;
    expect(schedule).toEqual({
      id: expect.any(String),
      kind: "internal",
      status: "active",
      amountCents: 250_00,
      from: { id: who.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      to: { id: who.savings.publicId, type: "savings", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      otherName: null,
      note: null,
      frequency: "monthly",
      monthDay: "last",
      end: { type: "never" },
      startDate: sunday,
      nextDate: sunday,
      upcoming: [sunday, second, third, fourth, fifth],
      lastDate: null,
      datesRun: 0,
      createdAt: expect.any(String),
      // Between own accounts: no cut-off, no business days.
      timing: null,
    });
    // Nothing is held or counted when it is set up.
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await TransferUsage.countDocuments()).toBe(0);

    // Not a minute before 00:00 New York time on its date.
    await clock.moveTo(new Date(calendarDate.momentOf(sunday, 0).getTime() - 60_000));
    expect((await runJobs())[0]).toEqual({ job: "schedules", status: "done", done: 0, failed: 0 });
    await clock.moveTo(calendarDate.momentOf(sunday, 0));
    expect((await runJobs())[0]).toEqual({ job: "schedules", status: "done", done: 1, failed: 0 });

    const transfer = (await Transfer.findOne({ scheduleId: mongoose.trusted({ $exists: true }) }).lean())!;
    expect(transfer).toMatchObject({
      kind: "internal",
      status: "posted",
      amountCents: 250_00,
      effectiveDate: sunday,
      scheduledFor: sunday,
      idempotencyKey: `schedule:${transfer.scheduleId}:${sunday}`,
    });
    const [journal] = await Journal.find({ _id: mongoose.trusted({ $in: transfer.journalIds }) }).lean();
    expect(journal).toMatchObject({ type: "internal_transfer", effectiveDate: sunday, initiator: job, reference: transfer.reference });
    const entries = await LedgerEntry.find({ journalId: journal._id }).lean();
    expect(entries.map(({ accountId, side, amountCents }) => [String(accountId), side, amountCents]).sort()).toEqual(
      [[who.checking.id, "debit", 250_00], [who.savings.id, "credit", 250_00]].sort(),
    );
    expect(await money(who.checking.id)).toMatchObject({ balanceCents: 750_00 });
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ reference: transfer.reference, type: "internal_transfer", direction: "debit", amountCents: 250_00 });

    expect(await datesOf(schedule.id)).toEqual([[sunday, "made", null]]);
    const after = (await Schedule.findOne({ publicId: schedule.id }).lean())!;
    expect([after.datesRun, after.nextDate, after.revision, after.status]).toEqual([1, second, 1, "active"]);
    expect(await auditOf(schedule.id)).toEqual([["schedule.created", "member"], ["schedule.date.made", "job"]]);
    expect(await AuditLog.findOne({ action: AuditAction.TransferPosted, "target.id": String(transfer._id) }).lean()).toMatchObject({ actor: { type: "job", id: "schedules" } });

    // Once: a second run that day makes nothing.
    expect((await runJobs())[0]).toMatchObject({ done: 0 });
    const details = (await scheduleDetails(who, schedule.id)).schedule;
    expect(details.dates).toEqual([{ date: sunday, result: "made", reason: null, reference: transfer.reference }]);
    expect(details.transfers.map(({ reference, schedule: made }) => [reference, made])).toEqual([[transfer.reference, { id: schedule.id, date: sunday }]]);
    // The transfers page links back to the schedule.
    expect((await transfersOf(who)).transfers[0].schedule).toEqual({ id: schedule.id, date: sunday });
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("skipped when there isn't enough money: nothing moves, the alert and email say why, and the schedule goes on", async () => {
    await setBalance(who.checking.id, 100_00);
    const sunday = monthEndOnSunday();
    const [second] = monthEndsAfter(sunday, 1);
    const { schedule } = await createSchedule(who, ownMonthly(who, sunday));
    await clock.moveTo(calendarDate.momentOf(sunday, 1));
    expect((await runJobs())[0]).toMatchObject({ done: 1, failed: 0 });
    expect(await Transfer.countDocuments()).toBe(0);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 0, availableCents: 100_00 });
    expect(await datesOf(schedule.id)).toEqual([[sunday, "skipped", "insufficient_funds"]]);
    expect((await Schedule.findOne({ publicId: schedule.id }).lean())!).toMatchObject({ datesRun: 1, nextDate: second, status: "active" });
    const alert = (await Notification.findOne({ kind: NotificationKind.ScheduleSkipped }).lean())!;
    expect([alert.title, alert.body]).toEqual([
      "A scheduled transfer was skipped",
      `Your transfer between your accounts of $250.00 wasn't made on ${formatDate(sunday)}: there wasn't enough money available in the account. Nothing moved, and it won't be tried again for that date. The next one is on ${formatDate(second)}.`,
    ]);
    expect((await emailsTo(who.email)).filter(({ subject }) => subject?.includes("skipped"))).toHaveLength(1);
    // Not tried again that day, even with the money there now.
    await setBalance(who.checking.id, 1_000_00);
    await runJobs();
    expect(await Transfer.countDocuments()).toBe(0);
    expect(await auditOf(schedule.id)).toEqual([["schedule.created", "member"], ["schedule.date.skipped", "job"]]);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });
});

describe("each kind on its date (MOV-011)", () => {
  it("to another member: the recipient confirmed when it was set up, with the note, under the day's limits", async () => {
    const riley = await createPayer("Riley", "Example");
    const { confirmation } = (await find(who, riley.email)).found;
    const { schedule, status } = await createSchedule(who, { ...weekly({ kind: "p2p", toAccountId: undefined, confirmation, note: "Rent share" }) });
    expect([status, schedule.otherName, schedule.note]).toEqual([201, "Riley E.", "Rent share"]);
    await goTo(day(1), 0, 5);
    await runJobs();
    const transfer = (await Transfer.findOne({ kind: TransferKind.P2p }).lean())!;
    expect(transfer).toMatchObject({ status: "posted", amountCents: 10_00, note: "Rent share", recipientName: "Riley E.", scheduledFor: day(1) });
    expect(await money(riley.checking.id)).toMatchObject({ balanceCents: 1_010_00 });
    expect((await TransferUsage.findOne({ kind: TransferKind.P2p }).lean())!).toMatchObject({ sentCents: 10_00, date: day(1) });
  });

  it.each([OUT, IN])("with another bank, %s: on a Saturday it is made then and belongs to Monday's business day", async (kind) => {
    const linked = (await link(who)).linked.id;
    const saturday = day(5);
    const { schedule } = await createSchedule(who, weekly({ kind, fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, linkedAccountId: linked, startDate: saturday }));
    expect(schedule.otherName).toBe("Larkmoor Bank Checking ••••4021");
    await goTo(saturday, 0, 30);
    await runJobs();
    const transfer = (await Transfer.findOne({ kind }).lean())!;
    expect(transfer).toMatchObject({ status: "pending", scheduledFor: saturday, effectiveDate: saturday, businessDate: day(7), settlesOn: day(8) });
    expect(transfer.history![0].by).toEqual(job);
    if (kind === OUT) expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 10_00, availableCents: 990_00 });
  });

  it("a bill payment on a Federal holiday belongs to the next business day", async () => {
    const payee = (await addPayee(who, ["velmorra-electric", "4410"], { nickname: "Electric" })).payee.id;
    const holiday = firstHolidayAfter(monday);
    const startFrom = calendarDate.addDays(holiday, -1);
    await goTo(startFrom, 9);
    const { schedule } = await createSchedule(who, weekly({ kind: "billpay", fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, payeeId: payee, startDate: holiday }));
    expect(schedule.otherName).toBe("Electric");
    // The screens say so when it is set up and in the list: the next
    // business day, and delivered the one after.
    const business = businessCalendar.dayFor(calendarDate.momentOf(holiday, 0));
    const timing = { businessDate: business, settlesOn: businessCalendar.after(business), availableOn: businessCalendar.after(business, 3), delay: "not_business_day" };
    expect(schedule.timing).toEqual(timing);
    expect((await schedulesOf(who)).find(({ id }) => id === schedule.id)!.timing).toEqual(timing);
    expect((await scheduleDetails(who, schedule.id)).schedule.timing).toEqual(timing);
    await goTo(holiday, 7);
    await runJobs();
    const payment = (await Transfer.findOne({ kind: TransferKind.BillPay }).lean())!;
    expect(payment).toMatchObject({ status: "pending", scheduledFor: holiday, businessDate: businessCalendar.dayFor(calendarDate.momentOf(holiday, 7)) });
    expect(payment.businessDate! > holiday).toBe(true);
    expect((await stored(payment.reference)).payeeAccount).toEqual({ category: "electricity", maskedNumber: "••••4410", nickname: "Electric" });
  });

  it("once on a future date: it runs once and is finished, with its slot free again", async () => {
    const { schedule } = await createSchedule(who, weekly({ frequency: "once", end: undefined, startDate: day(3) }));
    expect([schedule.end, schedule.upcoming, schedule.lastDate]).toEqual([{ type: "count", count: 1 }, [day(3)], day(3)]);
    await goTo(day(3), 0, 1);
    await runJobs();
    const after = (await Schedule.findOne({ publicId: schedule.id }).lean())!;
    expect([after.status, after.nextDate, after.slot, after.datesRun]).toEqual(["finished", null, undefined, 1]);
    expect(await auditOf(schedule.id)).toEqual([["schedule.created", "member"], ["schedule.finished", "job"], ["schedule.date.made", "job"]]);
    expect((await schedulesOf(who))[0]).toMatchObject({ status: "finished", nextDate: null, upcoming: [] });
  });
});

describe("dates (D54)", () => {
  it("nothing ran for three weeks: each missed date once, in date order, each dated the day it really runs", async () => {
    const { schedule } = await createSchedule(who, weekly());
    const today = day(16);
    await goTo(today, 9);
    expect((await runJobs())[0]).toMatchObject({ done: 1, failed: 0 });
    const made = await Transfer.find().sort({ _id: 1 }).lean();
    expect(made.map(({ scheduledFor, effectiveDate }) => [scheduledFor, effectiveDate])).toEqual([[day(1), today], [day(8), today], [day(15), today]]);
    expect((await Schedule.findOne({ publicId: schedule.id }).lean())!).toMatchObject({ datesRun: 3, nextDate: day(22) });
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("ends after a count: the count includes skipped dates", async () => {
    await setBalance(who.checking.id, 15_00);
    const { schedule } = await createSchedule(who, weekly({ end: { type: "count", count: 2 } }));
    expect(schedule.lastDate).toBe(day(8));
    await goTo(day(1), 1);
    await runJobs();
    await goTo(day(8), 1);
    await runJobs();
    expect(await datesOf(schedule.id)).toEqual([[day(1), "made", null], [day(8), "skipped", "insufficient_funds"]]);
    expect((await Schedule.findOne({ publicId: schedule.id }).lean())!.status).toBe("finished");
    const alert = (await Notification.findOne({ kind: NotificationKind.ScheduleSkipped }).lean())!;
    expect(alert.body).toContain("That was its last date.");
  });

  it("ends on a date, that date included", async () => {
    const { schedule } = await createSchedule(who, weekly({ end: { type: "date", date: day(8) } }));
    await goTo(day(20), 1);
    await runJobs();
    expect((await datesOf(schedule.id)).map(([date]) => date)).toEqual([day(1), day(8)]);
    expect((await Schedule.findOne({ publicId: schedule.id }).lean())!.status).toBe("finished");
  });

  it("refuses a first date today, more than 365 days ahead, or off the month's day; an end before the start", async () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [weekly({ startDate: monday }), "startDate", "Choose a date from tomorrow on."],
      [weekly({ startDate: calendarDate.addDays(monday, 366) }), "startDate", "Choose a date within 365 days."],
      [weekly({ frequency: "monthly", monthDay: 5, startDate: firstOn(6) }), "startDate", "Choose a date on day 5 of a month."],
      [weekly({ end: { type: "date", date: monday } }), "end", "Choose an end date on or after the next date."],
    ];
    for (const [body, field, message] of cases) {
      const answer = await createSchedule(who, body);
      expect([answer.status, answer.refused?.field, answer.body.description], JSON.stringify(body)).toEqual([422, field, message]);
    }
    expect(await Schedule.countDocuments()).toBe(0);
  });
});

describe("set up: checked now, nothing held or counted", () => {
  it("the kind's per-transfer limit, to the cent", async () => {
    const payee = (await addPayee(who)).payee.id;
    const billpay = { kind: "billpay", fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, payeeId: payee };
    const over = await createSchedule(who, weekly({ ...billpay, amountCents: 5_000_01 }));
    expect([over.status, over.refused]).toEqual([422, { reason: "over_transfer_limit", field: "amountCents", limitCents: 5_000_00 }]);
    expect((await createSchedule(who, weekly({ ...billpay, amountCents: 5_000_00 }))).status).toBe(201);
    // More than the account has today is fine: money is checked on each date.
    expect((await createSchedule(who, weekly({ amountCents: 4_000_00 }))).status).toBe(201);
  });

  it("refused: savings for a bill, a closed account, someone else's account, payee or linked account, an old confirmation", async () => {
    const other = await createPayer("Riley", "Example");
    const payee = (await addPayee(who)).payee.id;
    const theirs = (await addPayee(other)).payee.id;
    const linked = (await link(other)).linked.id;
    const billpay = (more: object) => weekly({ kind: "billpay", fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, payeeId: payee, ...more });
    expect((await createSchedule(who, billpay({ accountId: who.savings.publicId }))).refused).toEqual({ reason: "not_checking", field: "accountId" });
    expect((await createSchedule(who, billpay({ payeeId: theirs }))).status).toBe(404);
    expect((await createSchedule(who, weekly({ toAccountId: other.savings.publicId }))).status).toBe(404);
    expect((await createSchedule(who, weekly({ kind: OUT, fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, linkedAccountId: linked }))).status).toBe(404);
    expect((await createSchedule(who, weekly({ kind: "p2p", toAccountId: undefined, confirmation: "old" }))).refused.reason).toBe("confirmation_invalid");
    await Account.collection.updateOne({ _id: who.savings._id }, { $set: { status: "closed" } });
    expect((await createSchedule(who, weekly())).refused).toEqual({ reason: "account_not_open", field: "toAccountId" });
    expect(await Schedule.countDocuments()).toBe(0);
  });

  it("each kind's fields only, and no other", async () => {
    for (const body of [
      weekly({ payeeId: "x" }),
      weekly({ kind: "billpay" }),
      weekly({ monthDay: 3 }),
      weekly({ frequency: "monthly", monthDay: 29, startDate: firstOn(29) }),
      weekly({ frequency: "once" }),
      weekly({ end: { type: "count", count: 121 } }),
      weekly({ end: { type: "count" } }),
      weekly({ end: { type: "never", date: day(9) } }),
      weekly({ balanceCents: 1 }),
      weekly({ amountCents: "100" }),
    ]) {
      await freshRateLimits();
      expect((await createSchedule(who, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("up to 25 active ones, also when 30 are sent at once; a finished one frees its slot", async () => {
    const answers = await Promise.all(Array.from({ length: 30 }, (_, i) => createSchedule(who, weekly({ amountCents: 100 + i }))));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(25);
    expect(answers.filter(({ refused }) => refused?.reason === "too_many")).toHaveLength(5);
    expect(new Set((await Schedule.find({ status: ScheduleStatus.Active }).lean()).map(({ slot }) => slot)).size).toBe(25);
    await freshRateLimits();
    const first = answers.find(({ status }) => status === 201)!.schedule.id;
    expect((await cancelSchedule(who, first)).status).toBe(200);
    expect((await createSchedule(who, weekly())).status).toBe(201);
  });
});

describe("change, skip and cancel", () => {
  it("change the amount, the next date and the end; skip the next date; cancel", async () => {
    const { schedule } = await createSchedule(who, weekly());
    const changed = await changeSchedule(who, schedule.id, { amountCents: 20_00, nextDate: day(3), end: { type: "count", count: 4 } });
    expect([changed.status, changed.body.description]).toEqual([200, "The schedule is changed."]);
    expect(changed.schedule).toMatchObject({ amountCents: 20_00, nextDate: day(3), end: { type: "count", count: 4 }, upcoming: [day(3), day(10), day(17), day(24)], lastDate: day(24) });
    const skipped = await skipSchedule(who, schedule.id);
    expect([skipped.status, skipped.body.description, skipped.schedule.nextDate, skipped.schedule.datesRun]).toEqual([200, "The next date is skipped.", day(10), 1]);
    expect(await datesOf(schedule.id)).toEqual([[day(3), "skipped", "skipped_by_member"]]);
    await goTo(day(3), 2);
    expect((await runJobs())[0]).toMatchObject({ done: 0 });
    const cancelled = await cancelSchedule(who, schedule.id);
    expect([cancelled.status, cancelled.schedule.status, cancelled.schedule.nextDate]).toEqual([200, "cancelled", null]);
    expect((await cancelSchedule(who, schedule.id)).body.description).toBe("This schedule is already cancelled.");
    expect((await changeSchedule(who, schedule.id, { amountCents: 1 })).status).toBe(409);
    await goTo(day(10), 2);
    await runJobs();
    expect(await Transfer.countDocuments()).toBe(0);
    expect(await auditOf(schedule.id)).toEqual([
      ["schedule.created", "member"],
      ["schedule.changed", "member"],
      ["schedule.skipped", "member"],
      ["schedule.cancelled", "member"],
    ]);
  });

  it("someone else's schedule is not found; the same key gives the same answer", async () => {
    const other = await createPayer("Riley", "Example");
    const { schedule } = await createSchedule(who, weekly());
    expect((await scheduleDetails(other, schedule.id)).status).toBe(404);
    expect((await cancelSchedule(other, schedule.id)).status).toBe(404);
    const key = crypto.randomUUID();
    const first = await changeSchedule(who, schedule.id, { amountCents: 30_00 }, { key });
    const again = await changeSchedule(who, schedule.id, { amountCents: 30_00 }, { key });
    expect(again.body).toEqual(first.body);
    expect((await changeSchedule(who, schedule.id, { amountCents: 31_00 }, { key })).refused.reason).toBe("idempotency_mismatch");
    expect((await Schedule.findOne({ publicId: schedule.id }).lean())!.revision).toBe(1);
    // Long after the stored answers are gone, the keys are still taken.
    await IdempotencyKey.collection.deleteMany({});
    expect((await sendOwn(who, 100, { key })).refused.reason).toBe("idempotency_mismatch");
    expect((await changeSchedule(who, schedule.id, { amountCents: 30_00 }, { key })).status).toBe(200);
  });
});

describe("what a schedule uses can't be removed while it is active", () => {
  it("a payee and a linked account: the refusal names the schedule; after cancelling it they can go", async () => {
    const payee = (await addPayee(who, ["velmorra-electric", "4410"], { nickname: "Electric" })).payee.id;
    const linked = (await link(who)).linked.id;
    const bill = await createSchedule(who, weekly({ kind: "billpay", fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, payeeId: payee, amountCents: 120_00 }));
    const out = await createSchedule(who, weekly({ kind: OUT, fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, linkedAccountId: linked }));
    const refused = await removePayee(who, payee);
    expect([refused.status, refused.body.description, refused.body.data]).toEqual([
      409,
      "Your payment to Electric of $120.00 every week uses this payee. Cancel that schedule first.",
      { reason: "in_use", scheduleId: bill.schedule.id },
    ]);
    const unlinked = await unlink(who, linked);
    expect([unlinked.status, unlinked.body.data]).toEqual([409, { reason: "in_use", scheduleId: out.schedule.id }]);
    expect(unlinked.body.description).toContain("uses this account. Cancel that schedule first.");
    await cancelSchedule(who, bill.schedule.id);
    await cancelSchedule(who, out.schedule.id);
    expect((await removePayee(who, payee)).status).toBe(200);
    expect((await unlink(who, linked)).status).toBe(200);
  });
});

// The first Federal holiday after a date that falls on a weekday.
function firstHolidayAfter(date: string) {
  for (let next = calendarDate.addDays(date, 2); ; next = calendarDate.addDays(next, 1)) {
    const weekday = calendarDate.weekday(next);
    if (weekday > 0 && weekday < 6 && !businessCalendar.isBusinessDay(next)) return next;
  }
}

// The next date after Monday's on that day of a month.
function firstOn(dayOfMonth: number) {
  for (let next = calendarDate.addDays(monday, 1); ; next = calendarDate.addDays(next, 1)) if (Number(next.slice(8)) === dayOfMonth) return next;
}

// The last day of the next month that ends on a Sunday.
function monthEndOnSunday() {
  for (let month = calendarDate.monthOf(calendarDate.addDays(monday, 1)); ; month = calendarDate.nextMonth(month)) {
    const last = calendarDate.lastDay(month);
    if (last > monday && calendarDate.weekday(last) === 0) return last;
  }
}

// The last days of the months after the one of `date`.
function monthEndsAfter(date: string, count: number) {
  const ends: string[] = [];
  for (let month = calendarDate.nextMonth(calendarDate.monthOf(date)); ends.length < count; month = calendarDate.nextMonth(month)) ends.push(calendarDate.lastDay(month));
  return ends;
}
