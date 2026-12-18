import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { clock } from "@/lib/server/clock/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { Schedule, ScheduleDate } from "@/lib/server/schedule/entity";
import { ScheduleStatus } from "@/lib/server/schedule/enum";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { TransferKind, TransferStatus } from "@/lib/server/transfer/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { cancel, goTo, link, money, OUT, plainMonday, runJobs } from "../../support/external";
import { addPayee, CLOSED_THERE, DELIVERED, NO_ACCOUNT_THERE, payBill } from "../../support/payees";
import { cancelSchedule, changeSchedule, createSchedule, skipSchedule } from "../../support/schedules";
import { createPayer, freshRateLimits, sendOwn } from "../../support/transfers";

// mulberry32: the same numbers every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The random sequence extended with payees, bill payments and schedules
// (Phase 4B): after every step the ledger verifies, nothing is below zero,
// every answer fits what is stored, and each schedule date has one result.
describe("random bill payments and schedules, over many weeks (fixed seed)", () => {
  it("every step keeps the ledger, the limits and the schedules right", async () => {
    const next = random(20261218);
    const pick = (max: number) => Math.floor(next() * max);
    const who = await createPayer("Jordan", "Sample", { checking: 3_000_00, savings: 2_000_00 });
    const monday = plainMonday();
    await goTo(monday);
    const payees = [(await addPayee(who, DELIVERED)).payee.id, (await addPayee(who, NO_ACCOUNT_THERE)).payee.id, (await addPayee(who, CLOSED_THERE)).payee.id];
    const linked = (await link(who)).linked.id;
    const tally: Record<string, number> = {};
    const count = (what: string) => (tally[what] = (tally[what] ?? 0) + 1);
    const pending: string[] = [];

    for (let step = 0; step < 160; step++) {
      await freshRateLimits();
      const today = calendarDate.of(clock.now());
      const action = pick(10);
      const before = await money(who.checking.id);
      if (action <= 2) {
        const cents = 1 + pick(1_500_00);
        const answer = await payBill(who, payees[pick(3)], cents);
        if (answer.status === 201) {
          pending.push(answer.transfer.reference);
          expect((await money(who.checking.id)).holdsCents).toBe(before.holdsCents + cents);
          count("paid");
        } else {
          expect(["insufficient_funds", "over_daily_limit"]).toContain(answer.refused.reason);
          expect(answer.refused.reason === "insufficient_funds").toBe(cents > before.availableCents);
          count(answer.refused.reason!);
        }
      } else if (action === 3 && pending.length) {
        const answer = await cancel(who, pending.splice(pick(pending.length), 1)[0]);
        count(`cancel ${answer.status}`);
      } else if (action === 4) {
        const kind = [TransferKind.Internal, TransferKind.BillPay, TransferKind.ExternalOut][pick(3)];
        const sides =
          kind === TransferKind.Internal
            ? { fromAccountId: who.checking.publicId, toAccountId: who.savings.publicId }
            : kind === TransferKind.BillPay
              ? { accountId: who.checking.publicId, payeeId: payees[pick(3)] }
              : { accountId: who.checking.publicId, linkedAccountId: linked };
        const frequency = ["once", "weekly", "biweekly"][pick(3)];
        const answer = await createSchedule(who, {
          kind,
          ...sides,
          amountCents: 1 + pick(800_00),
          frequency,
          startDate: calendarDate.addDays(today, 1 + pick(10)),
          ...(frequency !== "once" && { end: pick(2) ? { type: "count", count: 1 + pick(6) } : { type: "never" } }),
        });
        expect([201, 409]).toContain(answer.status);
        count(`schedule ${answer.status}`);
      } else if (action === 5) {
        const active = await Schedule.find({ memberId: who.id, status: ScheduleStatus.Active }).lean();
        if (active.length) {
          const chosen = active[pick(active.length)].publicId;
          const answer = await [() => skipSchedule(who, chosen), () => cancelSchedule(who, chosen), () => changeSchedule(who, chosen, { amountCents: 1 + pick(500_00) })][pick(3)]();
          expect(answer.status).toBe(200);
          count("schedule changed");
        }
      } else if (action === 6) {
        // Money moves around by hand too, so the dates meet every balance.
        const answer = await sendOwn(who, 1 + pick(300_00), pick(2) ? {} : { from: who.savings.publicId, to: who.checking.publicId });
        count(`own ${answer.status}`);
      } else {
        await clock.moveTo(new Date(clock.now().getTime() + (1 + pick(30)) * 3_600_000));
        const results = await runJobs();
        expect(results.every(({ failed }) => failed === 0)).toBe(true);
        count("jobs");
      }

      const after = await money(who.checking.id);
      expect(after.availableCents).toBeGreaterThanOrEqual(0);
      expect((await ledgerVerifier.run()).problems, `step ${step}`).toEqual([]);
    }

    // Every date that came has one result, and a made one has its transfer.
    const dates = await ScheduleDate.find().lean();
    expect(new Set(dates.map(({ scheduleId, date }) => `${scheduleId} ${date}`)).size).toBe(dates.length);
    expect(await Transfer.countDocuments({ scheduleId: mongoose.trusted({ $exists: true }) })).toBe(dates.filter(({ result }) => result === "made").length);
    // The bill-pay limit never went over $10,000.00 a day.
    for (const { sentCents } of await TransferUsage.find({ kind: TransferKind.BillPay }).lean()) expect(sentCents).toBeLessThanOrEqual(10_000_00);
    // Something of every kind happened.
    expect(tally.paid).toBeGreaterThan(5);
    expect(tally["schedule 201"]).toBeGreaterThan(3);
    expect(await Transfer.countDocuments({ kind: TransferKind.BillPay, status: TransferStatus.Returned })).toBeGreaterThan(0);
    expect(dates.length).toBeGreaterThan(3);
  }, 600_000);
});
