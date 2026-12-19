import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { GlCode } from "@/lib/server/account/enum";
import Card from "@/lib/server/card/entity";
import { CardStatus } from "@/lib/server/card/enum";
import { cardService } from "@/lib/server/card/service";
import config from "@/lib/server/config";
import FeeDecision from "@/lib/server/fee/entity";
import { FeeResult } from "@/lib/server/fee/enum";
import { InterestAccrual, InterestPosting } from "@/lib/server/interest/entity";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { goTo, runJobs } from "../../support/external";
import { account, openAccounts, recordTransfer } from "../../support/ledger";

// mulberry32: the same numbers every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Member {
  memberId: string;
  checking: { id: string };
  savings: { id: string };
  openedOn: string;
  // End-of-day balances kept by hand, by date.
  days: Record<"checking" | "savings", Map<string, number>>;
  now: Record<"checking" | "savings", number>;
  accrued: Map<string, number>;
  carry: number;
  postedThrough: string | null;
  decidedThrough: string | null;
  accruedThrough: string | null;
}

// The rules of D57 to D59 once more, kept by hand, for 14 months of random
// own-account transfers, card changes and job runs with gaps of up to 40
// days: every accrual, posting, decision and balance is what the hand
// ledger says.
describe("14 months of random transfers, card changes and month jobs (fixed seed, D57 to D59)", () => {
  it("every balance, accrual, posting, fee decision and notification is what a ledger kept by hand says", async () => {
    const next = random(20261219);
    const pick = (max: number) => Math.floor(next() * max);
    const START = "2027-01-15";
    const END = "2028-03-20";
    await goTo(START, 8);
    const members: Member[] = [];
    for (const deposits of [{ checking: 600_00, savings: 3_000_00 }, { checking: 450_00, savings: 50_00 }, { checking: 5_000_00, savings: 1_00 }]) {
      const { memberId, checking, savings } = await openAccounts(deposits);
      members.push({
        memberId,
        checking: { id: checking.id },
        savings: { id: savings.id },
        openedOn: START,
        days: { checking: new Map(), savings: new Map() },
        now: { ...deposits },
        accrued: new Map(),
        carry: 0,
        postedThrough: null,
        decidedThrough: null,
        accruedThrough: null,
      });
    }
    const balanceOn = (m: Member, side: "checking" | "savings", date: string) => {
      for (let d = date; d >= m.openedOn; d = calendarDate.addDays(d, -1)) if (m.days[side].has(d)) return m.days[side].get(d)!;
      return 0;
    };
    const tally = { transfers: 0, runs: 0, paid: 0, fees: 0, interestNotes: 0, feeNotes: 0, cardChanges: 0 };

    // What one run of the month jobs does on `today`, by hand, in the job order.
    const runByHand = (today: string) => {
      for (const m of members) {
        for (let d = m.accruedThrough ? calendarDate.addDays(m.accruedThrough, 1) : m.openedOn; d < today; d = calendarDate.addDays(d, 1)) {
          const balance = balanceOn(m, "savings", d);
          const micros = balance > 0 ? Number((BigInt(balance) * BigInt(200)) / BigInt(calendarDate.daysInYear(d))) : 0;
          const month = calendarDate.monthOf(d);
          m.accrued.set(month, (m.accrued.get(month) ?? 0) + micros);
          m.accruedThrough = d;
        }
      }
      const thisMonth = calendarDate.monthOf(today);
      for (const m of members) {
        for (let month = m.postedThrough ? calendarDate.nextMonth(m.postedThrough) : calendarDate.monthOf(m.openedOn); month < thisMonth; month = calendarDate.nextMonth(month)) {
          const total = (m.accrued.get(month) ?? 0) + m.carry;
          const paid = Math.floor(total / 10_000);
          m.carry = total % 10_000;
          m.postedThrough = month;
          if (paid) {
            m.now.savings += paid;
            m.days.savings.set(today, m.now.savings);
            tally.paid += paid;
            tally.interestNotes += 1;
          }
        }
      }
      for (const m of members) {
        for (let month = m.decidedThrough ? calendarDate.nextMonth(m.decidedThrough) : calendarDate.monthOf(m.openedOn); month < thisMonth; month = calendarDate.nextMonth(month)) {
          m.decidedThrough = month;
          if (month === calendarDate.monthOf(m.openedOn)) continue;
          let sum = 0;
          for (let d = calendarDate.firstDay(month); d <= calendarDate.lastDay(month); d = calendarDate.addDays(d, 1)) sum += balanceOn(m, "checking", d);
          if (sum >= 50_000 * calendarDate.daysInMonth(month) || m.now.checking < config.fees.monthlyCents) continue;
          m.now.checking -= config.fees.monthlyCents;
          m.days.checking.set(today, m.now.checking);
          tally.fees += config.fees.monthlyCents;
          tally.feeNotes += 1;
        }
      }
    };

    let sinceRun = 0;
    for (let day = START; day <= END; day = calendarDate.addDays(day, 1)) {
      // Transfers in the morning.
      await goTo(day, 9);
      for (const m of members) {
        for (const side of ["checking", "savings"] as const) m.days[side].set(day, m.now[side]);
        if (next() < 0.25) {
          const fromSide = next() < 0.5 ? "checking" : "savings";
          const toSide = fromSide === "checking" ? "savings" : "checking";
          const amount = Math.min(m.now[fromSide], 1 + pick(80_000));
          if (amount > 0) {
            await recordTransfer({ memberId: m.memberId, fromId: m[fromSide].id, toId: m[toSide].id, amountCents: amount });
            m.now[fromSide] -= amount;
            m.now[toSide] += amount;
            m.days.checking.set(day, m.now.checking);
            m.days.savings.set(day, m.now.savings);
            tally.transfers += 1;
          }
        }
        // A card change now and then: never any money.
        if (next() < 0.03) {
          const card = (await Card.findOne({ accountId: m.checking.id, current: true }).lean())!;
          const actor = { memberId: m.memberId, sessionId: "property" };
          const roll = pick(3);
          if (roll === 0) await cardService.reportLost(actor, card.publicId);
          else await cardService.setFrozen(actor, card.publicId, card.status === CardStatus.Active);
          tally.cardChanges += 1;
        }
      }
      // The jobs at ten, on random days, never more than 40 days apart.
      sinceRun += 1;
      if (next() < 0.12 || sinceRun >= 40 || day === END) {
        sinceRun = 0;
        await goTo(day, 10);
        await JobLock.deleteMany({});
        const results = await runJobs([JobName.InterestAccrual, JobName.InterestPosting, JobName.MonthlyFee]);
        expect(results.every(({ failed }) => failed === 0), day).toBe(true);
        runByHand(day);
        tally.runs += 1;
        for (const m of members) {
          expect((await account(m.checking.id)).balanceCents, `${day} checking`).toBe(m.now.checking);
          expect((await account(m.savings.id)).balanceCents, `${day} savings`).toBe(m.now.savings);
          expect((await account(m.savings.id)).closedThrough, `${day} day close`).toBe(m.accruedThrough);
        }
      }
    }

    for (const m of members) {
      const postings = await InterestPosting.find({ accountId: m.savings.id }).sort({ month: 1 }).lean();
      expect(postings.at(-1)!.month).toBe(m.postedThrough);
      expect(postings.at(-1)!.carryOutMicros).toBe(m.carry);
      for (const { month, accruedMicros } of postings) expect(accruedMicros, month).toBe(m.accrued.get(month) ?? 0);
      // Every day from the opening to the day before the last run, once.
      let days = 0;
      for (let d = START; d <= m.accruedThrough!; d = calendarDate.addDays(d, 1)) days += 1;
      expect(await InterestAccrual.countDocuments({ accountId: m.savings.id })).toBe(days);
      const decisions = await FeeDecision.find({ accountId: m.checking.id }).sort({ month: 1 }).lean();
      expect(decisions[0].result).toBe(FeeResult.OpeningMonth);
      expect(decisions.at(-1)!.month).toBe(m.decidedThrough);
    }
    expect((await Account.findOne({ glCode: GlCode.InterestExpense }).lean())!.balanceCents).toBe(tally.paid);
    expect(-(await Account.findOne({ glCode: GlCode.FeeIncome }).lean())!.balanceCents).toBe(tally.fees);
    expect(await Notification.countDocuments({ kind: NotificationKind.InterestPaid })).toBe(tally.interestNotes);
    expect(await Notification.countDocuments({ kind: NotificationKind.FeeCharged })).toBe(tally.feeNotes);
    const { problems, notes } = await ledgerVerifier.run();
    expect(problems).toEqual([]);
    expect(notes).toEqual([]);
    // The sequence did what it is for.
    expect(tally.runs).toBeGreaterThan(15);
    expect(tally.fees).toBeGreaterThan(0);
    expect(tally.paid).toBeGreaterThan(0);
    expect(tally.cardChanges).toBeGreaterThan(3);
    expect(tally.transfers).toBeGreaterThan(100);
  }, 600_000);
});
