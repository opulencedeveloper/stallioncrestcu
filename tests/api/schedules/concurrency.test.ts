import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import Payee from "@/lib/server/payee/entity";
import { Schedule, ScheduleDate } from "@/lib/server/schedule/entity";
import { ScheduleStatus } from "@/lib/server/schedule/enum";
import { scheduleSteps } from "@/lib/server/schedule/steps";
import { Transfer } from "@/lib/server/transfer/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { goTo, money, plainMonday, runJobs } from "../../support/external";
import { moneyState } from "../../support/ledger";
import { emailsTo } from "../../support/members";
import { addPayee, removePayee } from "../../support/payees";
import { cancelSchedule, changeSchedule, createSchedule, skipSchedule } from "../../support/schedules";
import { createPayer, freshRateLimits, setBalance, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

// Schedules at the same time as each other, the job and the member (D54,
// LED-008).

const TIMEOUT = 180_000;
let who: Payer;
let monday: string;
const day = (count: number) => calendarDate.addDays(monday, count);

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 100_00 });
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
const idOf = async (publicId: string) => String((await Schedule.findOne({ publicId }).lean())!._id);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("at the same time (LED-008, D54)", () => {
  it("setting up with the same key 20 times: one schedule, and 20 answers that agree", async () => {
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 20 }, () => createSchedule(who, weekly(), { key })));
    expect(answers.map(({ status }) => status)).toEqual(Array(20).fill(201));
    expect(new Set(answers.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect(await Schedule.countDocuments()).toBe(1);
  }, TIMEOUT);

  it("three job runs at once, and the same schedule from all sides: each date once", async () => {
    const { schedule } = await createSchedule(who, weekly({ amountCents: 1_00 }));
    await goTo(day(22), 1);
    const results = await Promise.all([runJobs([JobName.Schedules]), runJobs([JobName.Schedules]), runJobs([JobName.Schedules])]);
    expect(results.flat().map(({ status }) => status).sort()).toEqual(["done", "skipped", "skipped"]);
    // As if the lock had expired under a slow run.
    await JobLock.deleteMany({});
    const id = await idOf(schedule.id);
    await goTo(day(29), 1);
    await Promise.all([scheduleSteps.run(id), scheduleSteps.run(id), scheduleSteps.run(id)]);
    expect((await ScheduleDate.find().sort({ date: 1 }).lean()).map(({ date, result }) => [date, result])).toEqual([1, 8, 15, 22, 29].map((n) => [day(n), "made"]));
    expect(await Transfer.countDocuments()).toBe(5);
    expect((await Schedule.findOne().lean())!.datesRun).toBe(5);
  }, TIMEOUT);

  it("20 schedules on one date, with money for one: one made, 19 skipped, never below zero", async () => {
    for (let i = 0; i < 20; i++) {
      await freshRateLimits();
      expect((await createSchedule(who, weekly({ amountCents: 100_00 }))).status).toBe(201);
    }
    await goTo(day(1), 1);
    const ids = (await Schedule.find().lean()).map(({ _id }) => String(_id));
    await Promise.all(ids.map((id) => scheduleSteps.run(id)));
    expect((await ScheduleDate.find().lean()).map(({ result }) => result).sort()).toEqual(["made", ...Array(19).fill("skipped")]);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 0, holdsCents: 0, availableCents: 0 });
    expect(await Notification.countDocuments({ kind: "schedule_skipped" as never })).toBe(19);
  }, TIMEOUT);

  it.each([
    ["skip", (id: string) => skipSchedule(who, id)],
    ["cancel", (id: string) => cancelSchedule(who, id)],
    ["change", (id: string) => changeSchedule(who, id, { amountCents: 20_00 })],
  ] as const)("%s against the job on the same date: the date has one result, made once at most", async (name, act) => {
    await setBalance(who.checking.id, 1_000_00);
    const outcomes = new Set<string>();
    for (let round = 0; round < 6; round++) {
      await freshRateLimits();
      const date = day(1 + 7 * round);
      const { schedule } = await createSchedule(who, weekly({ startDate: date, end: { type: "count", count: 2 } }));
      await goTo(date, 1);
      const id = await idOf(schedule.id);
      const [member, ran] = await Promise.all([wait(round % 2 ? 0 : 40).then(() => act(schedule.id)), wait(round % 2 ? 40 : 0).then(() => scheduleSteps.run(id))]);
      const records = await ScheduleDate.find({ scheduleId: id, date }).lean();
      const transfers = await Transfer.find({ scheduleId: id, scheduledFor: date }).lean();
      // A cancel that came first leaves the date without any result: it
      // never comes. Otherwise the date has exactly one.
      const cancelledFirst = name === "cancel" && !ran;
      expect(records, `${name} round ${round}`).toHaveLength(cancelledFirst ? 0 : 1);
      expect(transfers).toHaveLength(records[0]?.result === "made" ? 1 : 0);
      if (name === "skip" && member.status === 200 && records[0].reason === "skipped_by_member") expect(ran).toBe(false);
      if (name === "change" && transfers.length) expect([10_00, 20_00]).toContain(transfers[0].amountCents);
      outcomes.add(records[0]?.result === "made" ? "job" : "member");
      const after = (await Schedule.findOne({ _id: id }).lean())!;
      if (name === "cancel") expect(after.status).toBe(member.status === 200 ? ScheduleStatus.Cancelled : ScheduleStatus.Active);
      if (after.status === ScheduleStatus.Active) await cancelSchedule(who, schedule.id);
    }
    expect(outcomes.size).toBeGreaterThan(0);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("removing a payee while a schedule is set up with it: one of the two", async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < 6; round++) {
      await freshRateLimits();
      const payee = (await addPayee(who, ["kestlemere-insurance", "8806"])).payee.id;
      const [created, removed] = await Promise.all([
        createSchedule(who, weekly({ kind: "billpay", fromAccountId: undefined, toAccountId: undefined, accountId: who.checking.publicId, payeeId: payee })),
        removePayee(who, payee),
      ]);
      if (created.status === 201) {
        expect(removed.status).toBe(409);
        expect(removed.body.data).toEqual({ reason: "in_use", scheduleId: created.schedule.id });
        await cancelSchedule(who, created.schedule.id);
        expect((await removePayee(who, payee)).status).toBe(200);
        outcomes.add("created");
      } else {
        expect([created.status, removed.status]).toEqual([404, 200]);
        outcomes.add("removed");
      }
      expect(await Payee.countDocuments()).toBe(0);
    }
    expect(outcomes.size).toBeGreaterThan(0);
  }, TIMEOUT);

  it("two job runs at once write one alert and send one email for a skipped date", async () => {
    await createSchedule(who, weekly({ amountCents: 500_00 }));
    await goTo(day(1), 1);
    await Promise.all([runJobs(), runJobs(), runJobs()]);
    expect(await Notification.countDocuments({ kind: "schedule_skipped" as never })).toBe(1);
    expect((await emailsTo(who.email)).filter(({ subject }) => /skipped/.test(subject ?? ""))).toHaveLength(1);
  }, TIMEOUT);
});

describe("a failure after each write (D33, D49)", () => {
  const everything = async () => ({
    ...(await moneyState()),
    transfers: await Transfer.countDocuments(),
    schedules: (await Schedule.find().sort({ _id: 1 }).lean()).map((schedule) => JSON.stringify(schedule)),
    dates: await ScheduleDate.countDocuments(),
    others: await Promise.all([IdempotencyKey, Notification].map((model) => (model as typeof Notification).countDocuments())),
  });

  async function stopEverywhere(work: () => Promise<boolean>) {
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await freshRateLimits();
      const { result, seen } = await withWrites(failAfter, work);
      if (result) return new Set(seen);
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
      expect((await ledgerVerifier.run()).problems).toEqual([]);
    }
  }
  const job = async () => {
    await JobLock.deleteMany({});
    const [{ done, failed }] = await runJobs([JobName.Schedules]);
    expect(done + failed).toBe(1);
    return failed === 0;
  };

  it("set up, change, skip, a date made, a date skipped, and cancel", async () => {
    const key = randomUUID();
    expect(await stopEverywhere(async () => (await createSchedule(who, weekly(), { key })).status === 201)).toEqual(new Set(["schedules", "audit_logs", "idempotency_keys"]));
    const { publicId } = (await Schedule.findOne().lean())!;
    const changeKey = randomUUID();
    await stopEverywhere(async () => (await changeSchedule(who, publicId, { amountCents: 60_00 }, { key: changeKey })).status === 200);
    const skipKey = randomUUID();
    await stopEverywhere(async () => (await skipSchedule(who, publicId, { key: skipKey })).status === 200);
    await goTo(day(8), 1);
    const made = await stopEverywhere(job);
    expect(made.has("transfers") && made.has("schedule_dates") && made.has("journals")).toBe(true);
    await goTo(day(15), 1);
    const skipped = await stopEverywhere(job);
    expect(skipped.has("notifications") && skipped.has("schedule_dates")).toBe(true);
    const cancelKey = randomUUID();
    await stopEverywhere(async () => (await cancelSchedule(who, publicId, { key: cancelKey })).status === 200);
    expect((await ScheduleDate.find().sort({ date: 1 }).lean()).map(({ date, result, reason }) => [date, result, reason ?? null])).toEqual([
      [day(1), "skipped", "skipped_by_member"],
      [day(8), "made", null],
      [day(15), "skipped", "insufficient_funds"],
    ]);
  }, TIMEOUT);
});
