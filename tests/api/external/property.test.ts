import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clock } from "@/lib/server/clock/service";
import config from "@/lib/server/config";
import { externalTransferService } from "@/lib/server/external-transfer/service";
import { JobName } from "@/lib/server/job/enum";
import { JobRun } from "@/lib/server/job/entity";
import { LedgerError } from "@/lib/server/ledger/error";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { Transfer } from "@/lib/server/transfer/entity";
import { TransferRefusal } from "@/lib/server/transfer/enum";
import { TransferRefused } from "@/lib/server/transfer/error";
import type { ITransfer, ITransferDto } from "@/lib/server/transfer/interface";
import { transferService } from "@/lib/server/transfer/service";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { at, clearing, CLOSED, goTo, IN, link, NO_ACCOUNT, NO_MONEY, OUT, plainMonday, runJobs, WORKS } from "../../support/external";
import { account } from "../../support/ledger";
import { createPayer, hold, release, type Payer } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

// mulberry32: the same numbers every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Side = "checking" | "savings";
interface Hand { balance: number; held: number }
interface Sent {
  reference: string;
  who: Person;
  isOut: boolean;
  cents: number;
  hand: Hand;
  comesBack: boolean;
  sentOn: string;
  day: string;
  state: "pending" | "processing" | "posted" | "returned" | "cancelled" | "finished";
}
interface Person extends Payer {
  hand: Record<Side, Hand>;
  links: { id: string; out: boolean; in: boolean }[];
  used: Map<string, number>;
  paid: Map<string, { since: number; cents: number }>;
}

// The rules once more, kept by hand, for several weeks: what each request
// and each run of the jobs should do, and what is left after every day.
// Only the business days come from the app; they have their own tests.
describe("several hundred random transfers with other banks, over many days (fixed seed)", () => {
  it("every answer, state and balance is what a ledger kept by hand says", async () => {
    const next = random(20261216);
    const pick = (max: number) => Math.floor(next() * max);
    const free = ({ balance, held }: Hand) => balance - held;
    const tally: Record<string, number> = {};
    const count = (what: string) => (tally[what] = (tally[what] ?? 0) + 1);
    const people: Person[] = [];
    let day = plainMonday();
    await goTo(day, 8);
    for (const name of ["Jordan", "Riley", "Casey"]) {
      const payer = await createPayer(name, "Sample", { checking: 300_000, savings: 900_000 });
      const links = [];
      for (const sample of [WORKS, NO_ACCOUNT, NO_MONEY, CLOSED]) {
        links.push({ id: (await link(payer, sample)).linked.id, out: sample === NO_ACCOUNT || sample === CLOSED, in: sample === NO_MONEY || sample === CLOSED });
      }
      people.push({ ...payer, hand: { checking: { balance: 300_000, held: 0 }, savings: { balance: 900_000, held: 0 } }, links, used: new Map(), paid: new Map() });
    }
    const sent: Sent[] = [];
    const { external, p2p } = config.transfers;
    const context = (who: Person) => ({ memberId: who.id, sessionId: "test", key: randomUUID() });
    const outcomeOf = (work: Promise<unknown>) =>
      work.then(() => "done", (error: unknown) => (error instanceof TransferRefused ? error.reason : Promise.reject(error)));

    // What one run of "due" does to every transfer, step by step.
    const jobsByHand = (now: Date) => {
      const today = calendarDate.of(now);
      const after = (from: string, days: number) => businessCalendar.after(from, days);
      for (const it of sent) {
        if (it.state === "pending" && now >= at(it.day, 16)) {
          it.state = "processing";
          if (it.isOut) it.hand.held -= it.cents;
          else it.hand.held += it.cents;
          it.hand.balance += it.isOut ? -it.cents : it.cents;
        }
        if (it.state === "processing" && today >= after(it.day, 1)) it.state = "posted";
        if (it.state !== "posted") continue;
        if (it.comesBack && today >= after(it.day, 2)) {
          it.state = "returned";
          it.hand.balance += it.isOut ? it.cents : -it.cents;
          if (!it.isOut) it.hand.held -= it.cents;
        } else if (!it.comesBack && today >= after(it.day, it.isOut ? 2 : 3)) {
          it.state = "finished";
          if (!it.isOut) it.hand.held -= it.cents;
        }
      }
    };

    const submit = async (who: Person, side: Side) => {
      const now = clock.now();
      const today = calendarDate.of(now);
      const isOut = next() < 0.55;
      const kind = isOut ? OUT : IN;
      const to = who.links[pick(who.links.length)];
      const cents = 1 + pick((isOut ? [2_000, 20_000, 60_000, 200_000, 490_000, 700_000] : [20_000, 200_000, 490_000, 490_000, 490_000, 700_000])[pick(6)]);
      const used = who.used.get(`${kind} ${today}`) ?? 0;
      let expected: string = "done";
      if (cents > external.perTransferCents) expected = TransferRefusal.OverTransferLimit;
      else if (used + cents > external.perDayCents) expected = TransferRefusal.OverDailyLimit;
      else if (isOut && cents > free(who.hand[side])) expected = TransferRefusal.InsufficientFunds;
      let made: ITransfer | undefined;
      const work = () =>
        externalTransferService.submit({ kind, accountId: who[side].publicId!, linkedAccountId: to.id, amountCents: cents }, context(who), (transfer) => {
          made = transfer;
          return { status: 201, body: {} };
        });
      expect(await outcomeOf(work())).toBe(expected);
      count(`${kind} ${expected}`);
      if (expected !== "done") return;
      who.used.set(`${kind} ${today}`, used + cents);
      if (isOut) who.hand[side].held += cents;
      // By hand: today before 4:00 PM on a business day, else the next one.
      const inTime = businessCalendar.isBusinessDay(today) && now < at(today, 16);
      sent.push({ reference: made!.reference, who, isOut, cents, hand: who.hand[side], comesBack: isOut ? to.out : to.in, sentOn: today, day: inTime ? today : businessCalendar.after(today, 1), state: "pending" });
    };

    const cancel = async () => {
      const it = sent.slice(-12)[pick(Math.min(12, sent.length))];
      if (!it) return;
      const allowed = it.state === "pending" && clock.now() < at(it.day, 16);
      const outcome = await outcomeOf(externalTransferService.cancel(it.reference, context(it.who), () => ({ status: 200, body: {} })));
      expect(outcome).toBe(allowed ? "done" : TransferRefusal.NotCancellable);
      count(allowed ? "cancelled" : "cancel refused");
      if (!allowed) return;
      it.state = "cancelled";
      if (it.isOut) it.hand.held -= it.cents;
      const usage = `${it.isOut ? OUT : IN} ${it.sentOn}`;
      it.who.used.set(usage, it.who.used.get(usage)! - it.cents);
    };

    const pay = async (who: Person, side: Side) => {
      const recipient = people.filter((person) => person !== who)[pick(2)];
      const cents = 1 + pick([30_000, 60_000, 200_000][pick(3)]);
      const now = clock.now().getTime();
      const usage = `p2p ${calendarDate.of(clock.now())}`;
      const used = who.used.get(usage) ?? 0;
      const before = who.paid.get(recipient.id);
      const isNew = !before || now < before.since + 24 * 3600_000;
      let expected: string = "done";
      if (isNew && (before?.cents ?? 0) + cents > p2p.newRecipientCents) expected = TransferRefusal.OverNewRecipientLimit;
      else if (used + cents > p2p.perDayCents) expected = TransferRefusal.OverDailyLimit;
      else if (cents > free(who.hand[side])) expected = TransferRefusal.InsufficientFunds;
      const { confirmation } = (await transferService.findRecipient(who.id, recipient.email)) as { confirmation: string };
      const body = { fromAccountId: who[side].publicId!, confirmation, amountCents: cents };
      expect(await outcomeOf(transferService.sendToMember(body, context(who), (transfer: ITransferDto) => ({ status: 201, body: transfer })))).toBe(expected);
      count(`member ${expected}`);
      if (expected !== "done") return;
      who.paid.set(recipient.id, before ? { since: before.since, cents: before.cents + cents } : { since: now, cents });
      who.used.set(usage, used + cents);
      who.hand[side].balance -= cents;
      recipient.hand.checking.balance += cents;
    };

    const holds: { id: string; hand: Hand; cents: number }[] = [];
    const otherHold = async (who: Person, side: Side) => {
      if (holds.length && next() < 0.6) {
        const [ended] = holds.splice(pick(holds.length), 1);
        await release(ended.id);
        ended.hand.held -= ended.cents;
        return count("hold ended");
      }
      const cents = 1 + pick(50_000);
      const placed = await hold(who[side].id, cents).catch((error: unknown) => (error instanceof LedgerError ? null : Promise.reject(error)));
      expect(placed !== null).toBe(free(who.hand[side]) >= cents);
      if (!placed) return;
      who.hand[side].held += cents;
      holds.push({ id: String(placed.id), hand: who.hand[side], cents });
      count("held");
    };

    const check = async (when: string) => {
      for (const { hand, ...who } of people) {
        for (const side of ["checking", "savings"] as const) {
          expect(await account(who[side].id), when).toMatchObject({ balanceCents: hand[side].balance, holdsCents: hand[side].held });
          expect(free(hand[side]), when).toBeGreaterThanOrEqual(0);
        }
      }
      const states = new Map((await Transfer.find({ kind: /^external/ }).lean()).map(({ reference, status }) => [reference, status as string]));
      expect(states.size).toBe(sent.length);
      for (const it of sent) expect(states.get(it.reference), when).toBe(it.state === "finished" ? "posted" : it.state);
      const sign = ({ isOut, cents }: Sent) => (isOut ? -cents : cents);
      const sum = (...wanted: Sent["state"][]) => sent.filter(({ state }) => wanted.includes(state)).reduce((total, it) => total + sign(it), 0);
      expect(await clearing(), when).toEqual({ ach: sum("processing"), outside: sum("posted", "finished") });
      expect((await ledgerVerifier.run()).problems, when).toEqual([]);
    };

    // Six weeks. The jobs run on some days only, once or twice, and once not
    // for nine days. Minutes differ from day to day, so the 24 hours of a new
    // recipient never end in the very minute of a request.
    let ran = 0;
    for (let i = 0; i < 42; i++) {
      for (const hour of [9, 15, 16, 20]) {
        await goTo(day, hour, 2 * pick(20) + (i % 2));
        for (let step = pick(7); step >= 0; step--) {
          // Mostly one person a day, so that the day's limits are reached.
          const who = people[next() < 0.75 ? i % 3 : pick(3)];
          const side: Side = next() < 0.7 ? "checking" : "savings";
          const what = next();
          if (what < 0.55) await submit(who, side);
          else if (what < 0.72) await cancel();
          else if (what < 0.9) await pay(who, side);
          else await otherHold(who, side);
        }
        if ((i >= 20 && i < 29) || next() < 0.6) continue;
        const twice = next() < 0.3;
        const results = (await Promise.all(twice ? [runJobs(), runJobs()] : [runJobs()])).flat();
        expect(results.every(({ failed }) => failed === 0)).toBe(true);
        // Two at once can pass each other by; a third finds the rest.
        if (twice) await runJobs();
        ran++;
        jobsByHand(clock.now());
      }
      await check(`day ${i + 1}, ${day}`);
      day = calendarDate.addDays(day, 1);
    }

    // Enough of everything for this to mean something.
    expect(sent.length).toBeGreaterThan(150);
    expect(ran).toBeGreaterThan(30);
    for (const state of ["returned", "cancelled", "finished"]) for (const isOut of [true, false]) expect(sent.filter((it) => it.state === state && it.isOut === isOut).length, `${state} ${isOut}`).toBeGreaterThan(5);
    for (const what of [`${OUT} insufficient_funds`, `${OUT} over_transfer_limit`, `${IN} over_transfer_limit`, `${IN} over_daily_limit`, "cancel refused", "member done", "held", "hold ended"]) {
      expect(tally[what] ?? 0, `${what} in ${JSON.stringify(tally)}`).toBeGreaterThan(2);
    }
    expect(await JobRun.countDocuments({ job: JobName.AchReturns })).toBeGreaterThanOrEqual(ran);
  }, 600_000);
});
