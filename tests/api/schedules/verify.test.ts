import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { goTo, plainMonday, runJobs } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { cancelSchedule, createSchedule, skipSchedule } from "../../support/schedules";
import { createPayer, setBalance, type Payer } from "../../support/transfers";

// ledger:verify for schedules (D54): one in every state, then every mistake
// planted on its own.
const raw = (name: string) => mongoose.connection.db!.collection(name);
const ids = {} as Record<"made" | "skipped" | "cancelled" | "finished", string>;
let who: Payer;
let monday: string;
const day = (count: number) => calendarDate.addDays(monday, count);

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample");
  monday = plainMonday();
  await goTo(monday);
  const weekly = (more: object = {}) => ({
    kind: "internal",
    fromAccountId: who.checking.publicId,
    toAccountId: who.savings.publicId,
    amountCents: 10_00,
    frequency: "weekly",
    startDate: day(1),
    end: { type: "never" },
    ...more,
  });
  ids.made = (await createSchedule(who, weekly())).schedule.id;
  ids.skipped = (await createSchedule(who, weekly({ amountCents: 900_00, startDate: day(2) }))).schedule.id;
  ids.cancelled = (await createSchedule(who, weekly())).schedule.id;
  ids.finished = (await createSchedule(who, weekly({ frequency: "once", end: undefined, startDate: day(3) }))).schedule.id;
  await skipSchedule(who, ids.cancelled);
  await cancelSchedule(who, ids.cancelled);
  await goTo(day(1), 1);
  await runJobs();
  await setBalance(who.checking.id, 500_00);
  await goTo(day(3), 1);
  await runJobs();
});

const scheduleNamed = async (name: keyof typeof ids) => (await raw("schedules").findOne({ publicId: ids[name] }))!;
const change = (name: keyof typeof ids, update: object) => raw("schedules").updateOne({ publicId: ids[name] }, update);
const dateOf = async (name: keyof typeof ids, result: string) => (await raw("schedule_dates").findOne({ scheduleId: (await scheduleNamed(name))._id, result }))!;
const changeDate = async (name: keyof typeof ids, result: string, $set: object) => raw("schedule_dates").updateOne({ _id: (await dateOf(name, result))._id }, { $set });
const on = (name: keyof typeof ids, text: string | (() => string)) => () => `Schedule ${ids[name]}: ${typeof text === "string" ? text : text()}`;

const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "a date counted that wasn't kept": { plant: () => change("made", { $inc: { datesRun: 1 } }), says: on("made", "2 dates counted, 1 kept") },
  "a date kept twice over": {
    plant: async () => {
      const { _id, ...record } = await dateOf("made", "made");
      void _id;
      await raw("schedule_dates").insertOne({ ...record, date: day(0), idempotencyKey: `schedule:${record.scheduleId}:${day(0)}` });
    },
    says: on("made", "1 dates counted, 2 kept"),
  },
  "a skip by the job that ran early": { plant: () => changeDate("skipped", "skipped", { ranAt: new Date(calendarDate.momentOf(day(1), 12)) }), says: on("skipped", () => `the date ${day(2)} ran early`) },
  "a date that ran early": { plant: () => changeDate("made", "made", { ranAt: new Date(calendarDate.momentOf(day(0), 12)) }), says: on("made", () => `the date ${day(1)} ran early`) },
  "a made date without its transfer": { plant: async () => raw("transfers").deleteOne({ _id: (await dateOf("made", "made")).transferId }), says: on("made", () => `the date ${day(1)} was made, and its transfer is missing`) },
  "a transfer for a date that has no record": {
    plant: async () => raw("schedule_dates").deleteOne({ _id: (await dateOf("made", "made"))._id }),
    says: () => `A transfer made for a schedule's date ${day(1)} has no record of that date`,
  },
  "a transfer for a date under another key": {
    plant: async () => raw("transfers").updateOne({ _id: (await dateOf("made", "made")).transferId }, { $set: { idempotencyKey: "other" } }),
    says: () => `A transfer made for a schedule's date ${day(1)} has another key`,
  },
  "a skip without a reason": { plant: () => changeDate("skipped", "skipped", { reason: null }), says: on("skipped", () => `the date ${day(2)} was skipped without a reason`) },
  "a skip with a transfer": { plant: async () => changeDate("skipped", "skipped", { transferId: (await dateOf("made", "made")).transferId }), says: on("skipped", () => `the date ${day(2)} was skipped, and has a transfer`) },
  "a date with another key": { plant: () => changeDate("skipped", "skipped", { idempotencyKey: "schedule:x:y" }), says: on("skipped", () => `the date ${day(2)} has another key`) },
  "a date before the first one": { plant: () => change("skipped", { $set: { startDate: day(5) } }), says: on("skipped", () => `the date ${day(2)} is before its first date`) },
  "a next date that isn't after the last one": { plant: () => change("made", { $set: { nextDate: day(1) } }), says: on("made", "its next date isn't after the last one that came") },
  "active without a next date": { plant: () => change("made", { $set: { nextDate: null } }), says: on("made", "is active with no next date") },
  "cancelled with a slot": { plant: () => change("cancelled", { $set: { slot: 9 } }), says: on("cancelled", "is cancelled with a slot") },
  "active without a slot": { plant: () => change("made", { $unset: { slot: 1 } }), says: on("made", "is active with no slot") },
  "a slot outside 1 to 25": { plant: () => change("made", { $set: { slot: 26 } }), says: on("made", "its slot 26 is outside 1 to 25") },
  "a one-time schedule with two dates": {
    plant: async () => {
      const { _id, ...record } = await dateOf("finished", "made");
      void _id;
      await raw("schedule_dates").insertOne({ ...record, date: day(0), result: "skipped", reason: "insufficient_funds", transferId: undefined, idempotencyKey: `schedule:${record.scheduleId}:${day(0)}` });
      await change("finished", { $inc: { datesRun: 1 } });
    },
    says: on("finished", "a one-time schedule with more than one date"),
  },
  "more dates than its count": { plant: () => change("finished", { $set: { "end.count": 0 } }), says: on("finished", "1 dates, its end allows 0") },
  "a date after its end": { plant: () => change("made", { $set: { end: { type: "date", date: day(0) } } }), says: on("made", () => `the date ${day(1)} is after its end`) },
  "dates without their schedule": { plant: () => raw("schedules").deleteOne({ publicId: ids.skipped }), says: () => "1 schedule date(s) without their schedule" },
  "no audit record of it": { plant: async () => raw("audit_logs").deleteOne({ action: "schedule.created", "target.id": String((await scheduleNamed("cancelled"))._id) }), says: on("cancelled", "no audit record of it being set up") },
};

describe("ledger:verify for schedules (D54)", () => {
  // The member's skip of the cancelled one was before its date: not early.
  it("finds nothing wrong in any state", async () => {
    const statuses = await Promise.all((["made", "skipped", "cancelled", "finished"] as const).map(async (name) => (await scheduleNamed(name)).status));
    expect(statuses).toEqual(["active", "active", "cancelled", "finished"]);
    expect((await raw("schedule_dates").find().toArray()).map(({ result, reason }) => [result, reason ?? null]).sort()).toEqual(
      [["made", null], ["made", null], ["skipped", "insufficient_funds"], ["skipped", "skipped_by_member"]].sort(),
    );
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    const { plant, says } = MISTAKES[name];
    await plant();
    const problems = (await ledgerVerifier.run()).problems;
    expect(problems.some((problem) => problem.includes(says())), `${says()}\n\n${problems.join("\n")}`).toBe(true);
    for (const secret of [who.email, who.id, who.number, "Jordan"]) expect(problems.join("\n")).not.toContain(secret);
  });
});
