import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountStatus, CertificateAction, GlCode } from "@/lib/server/account/enum";
import { certificateService } from "@/lib/server/certificate/service";
import { CheckDeposit, CheckImage } from "@/lib/server/check-deposit/entity";
import { CheckDepositStatus, CheckImageSide, CheckRejectReason } from "@/lib/server/check-deposit/enum";
import { checkDepositService } from "@/lib/server/check-deposit/service";
import Hold from "@/lib/server/hold/entity";
import { HoldReason, HoldReleaseReason, HoldStatus, StaffHoldReason } from "@/lib/server/hold/enum";
import { staffHoldService } from "@/lib/server/hold/staff";
import { MemberLockReason, MemberUnlockReason } from "@/lib/server/member/enum";
import { staffMemberService } from "@/lib/server/staff-member/service";
import { StaffRole } from "@/lib/server/staff/enum";
import { TransferRefusal } from "@/lib/server/transfer/enum";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import Card from "@/lib/server/card/entity";
import { CardStatus } from "@/lib/server/card/enum";
import { cardService } from "@/lib/server/card/service";
import config from "@/lib/server/config";
import FeeDecision from "@/lib/server/fee/entity";
import { FeeResult } from "@/lib/server/fee/enum";
import { InterestAccrual, InterestPosting } from "@/lib/server/interest/entity";
import { InterestPostingKind } from "@/lib/server/interest/enum";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { photo } from "../../support/checks";
import { glBalance, goTo, runJobs } from "../../support/external";
import { account, openAccounts, recordTransfer } from "../../support/ledger";
import { createStaff } from "../../support/security";
import { publicIdOf } from "../../support/staff-members";
import { createPayer, type Payer } from "../../support/transfers";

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

// ----- Phase 5B: certificates and check deposits added (D60 to D66) -----

type Side = "checking" | "savings";

interface HandAccount {
  id: string;
  publicId: string;
  kind: Side | "certificate";
  openedOn: string;
  // End-of-day balances kept by hand, by date.
  days: Map<string, number>;
  now: number;
  holds: number;
  accrued: Map<string, number>;
  accruedDays: number;
  carry: number;
  postedThrough: string | null;
  accruedThrough: string | null;
}

interface HandTerm {
  term: number;
  startedOn: string;
  maturesOn: string;
  rateBps: number;
  startingCents: number;
}

interface HandCertificate extends HandAccount {
  terms: HandTerm[];
  graceEndsOn: string | null;
  choice: { action: CertificateAction; to: HandAccount | null };
  open: boolean;
  noticedTerm: number;
}

interface Holder {
  payer: Payer;
  checking: HandAccount;
  savings: HandAccount;
  certificates: HandCertificate[];
  decidedThrough: string | null;
  // Deposits counted per New York day of the submit.
  usage: Map<string, number>;
  // Never moves money: only the jobs touch it (the fee).
  quiet: boolean;
  // Phase 6A: locked by staff, so the member does nothing (D71, D72).
  locked?: boolean;
}

interface HandDeposit {
  id: string;
  owner: Holder;
  to: HandAccount;
  amountCents: number;
  submittedOn: string;
  status: "submitted" | "approved" | "rejected";
  secondReleaseOn: string | null;
  collected: boolean;
}

interface HandHold {
  on: HandAccount;
  amountCents: number;
  releaseOn: string;
  released: boolean;
  // Phase 6A: a staff hold (its public id), released on its until date or
  // by staff; "9999-12-31" when it has no until date.
  staffHoldId?: string;
}

const SAVINGS_BPS = 200;
const CERTIFICATE_BPS = 350;
const ANSWER = (data: object) => ({ status: 201, body: { data } });

const handAccount = (id: string, publicId: string, kind: HandAccount["kind"], openedOn: string, cents: number): HandAccount => ({
  id,
  publicId,
  kind,
  openedOn,
  days: new Map([[openedOn, cents]]),
  now: cents,
  holds: 0,
  accrued: new Map(),
  accruedDays: 0,
  carry: 0,
  postedThrough: null,
  accruedThrough: null,
});
const add = (a: HandAccount, day: string, cents: number) => {
  a.now += cents;
  a.days.set(day, a.now);
};
const endOfDay = (a: HandAccount, date: string) => {
  for (let d = date; d >= a.openedOn; d = calendarDate.addDays(d, -1)) if (a.days.has(d)) return a.days.get(d)!;
  return 0;
};
const availableOf = (a: HandAccount) => a.now - a.holds;
const termOn = (c: HandCertificate, date: string) => [...c.terms].filter(({ startedOn }) => startedOn <= date).pop()!;
const termOf = (c: HandCertificate) => c.terms.at(-1)!;
// The same day number 12 months later, or that month's last day (D60).
const maturityOf = (start: string) => {
  const month = `${Number(start.slice(0, 4)) + 1}-${start.slice(5, 7)}`;
  return `${month}-${String(Math.min(Number(start.slice(8)), calendarDate.daysInMonth(month))).padStart(2, "0")}`;
};
const penaltyOf = (startingCents: number, rateBps: number) => Number((BigInt(startingCents) * BigInt(rateBps) * BigInt(90)) / BigInt(10_000 * 365));
const inGrace = (c: HandCertificate, today: string) => c.graceEndsOn !== null && today <= c.graceEndsOn;

// Every day from the next one not accrued up to the day before `before`,
// from its own end-of-day balance, at the rate of the term the day belongs
// to (D57, D60).
function accrueByHand(a: HandAccount, before: string) {
  for (let d = a.accruedThrough ? calendarDate.addDays(a.accruedThrough, 1) : a.openedOn; d < before; d = calendarDate.addDays(d, 1)) {
    const balance = endOfDay(a, d);
    const rate = a.kind === "certificate" ? termOn(a as HandCertificate, d).rateBps : SAVINGS_BPS;
    const micros = balance > 0 ? Number((BigInt(balance) * BigInt(rate)) / BigInt(calendarDate.daysInYear(d))) : 0;
    const month = calendarDate.monthOf(d);
    a.accrued.set(month, (a.accrued.get(month) ?? 0) + micros);
    a.accruedThrough = d;
    a.accruedDays += 1;
  }
}

// What a certificate's final posting pays: every accrual no monthly posting
// paid, plus the carry, rounded down; the rest is not paid (D62).
function finalByHand(c: HandCertificate) {
  let total = c.carry;
  for (const [month, micros] of c.accrued) if (!c.postedThrough || month > c.postedThrough) total += micros;
  return { paidCents: Math.floor(total / 10_000), notPaidMicros: total % 10_000 };
}

// The 5A sequence again, with share certificates and check deposits: 14
// months of random own transfers, certificates opened, changed, closed
// early (in and out of a grace period), renewed and paid out, deposits
// submitted, refused over the day's limit, approved before and after 5:00
// PM, rejected and collected, with every job of `due` at random gaps of up
// to 40 days (check-images every day, as the host's cron would). After
// every day ledger:verify finds nothing and every balance and hold is what
// a ledger kept by hand says.
describe("14 months of random transfers, certificates, check deposits and every job (fixed seed, D57 to D66)", () => {
  it("every balance, hold, accrual, posting, penalty, payout, deposit and collection is what a ledger kept by hand says, and ledger:verify passes after each day", async () => {
    const next = random(20261220);
    const pick = (max: number) => Math.floor(next() * max);
    const START = "2027-01-15";
    const END = "2028-03-20";
    await goTo(START, 8);
    const holders: Holder[] = [];
    for (const [first, money] of [
      ["Avery", { checking: 2_000_00, savings: 30_000_00 }],
      ["Jordan", { checking: 450_00, savings: 8_000_00 }],
      ["Riley", { checking: 12_000_00, savings: 1_00 }],
      ["Quinn", { checking: 100_00, savings: 100_00 }],
    ] as const) {
      const payer = await createPayer(first, "Sample", money);
      holders.push({
        payer,
        checking: handAccount(payer.checking.id, payer.checking.publicId!, "checking", START, money.checking),
        savings: handAccount(payer.savings.id, payer.savings.publicId!, "savings", START, money.savings),
        certificates: [],
        decidedThrough: null,
        usage: new Map(),
        quiet: first === "Quinn",
      });
    }
    const teller = await createStaff(StaffRole.Teller);
    const staff = { staffId: teller.id, sessionId: "property", role: StaffRole.Teller, name: "Casey Placeholder" };
    // Phase 6A: staff holds, early releases and locks, from their own seed
    // so the sequence above stays what it was.
    const support = await createStaff(StaffRole.Support);
    const supportSession = { staffId: support.id, sessionId: "property", role: StaffRole.Support, name: "Casey Placeholder" };
    const staffNext = random(20261221);
    const staffPick = (max: number) => Math.floor(staffNext() * max);
    const memberIds = new Map<Holder, string>();
    for (const h of holders) memberIds.set(h, await publicIdOf(h.payer.id));
    const NO_DATE = "9999-12-31";
    const deposits: HandDeposit[] = [];
    const holds: HandHold[] = [];
    const tally = {
      transfers: 0,
      runs: 0,
      paid: 0,
      fees: 0,
      penalties: 0,
      interestNotes: 0,
      feeNotes: 0,
      opened: 0,
      sixthRefused: 0,
      choiceChanges: 0,
      closedEarly: 0,
      closedInGrace: 0,
      closedAfterMaturity: 0,
      renewals: 0,
      payouts: 0,
      notices: 0,
      submitted: 0,
      overLimitRefused: 0,
      approved: 0,
      approvedCents: 0,
      afterFive: 0,
      rejected: 0,
      collectedCents: 0,
      staffHolds: 0,
      staffReleased: 0,
      untilReleased: 0,
      earlyReleased: 0,
      locks: 0,
      unlocks: 0,
      lockedRefused: 0,
    };
    const context = (h: Holder) => ({ memberId: h.payer.id, sessionId: "property", key: randomUUID() });
    const sideOf = (h: Holder, side: Side) => (side === "checking" ? h.checking : h.savings);
    const coin = (h: Holder) => sideOf(h, next() < 0.5 ? "checking" : "savings");
    const everyAccount = () => holders.flatMap((h) => [h.checking, h.savings, ...h.certificates]);

    // One run of every job of `due` on `today`, by hand, in its order.
    const runByHand = (today: string) => {
      // check-collection, then hold-release (D64, D65).
      for (const d of deposits) {
        if (d.status === "approved" && !d.collected && d.secondReleaseOn! <= today) {
          d.collected = true;
          tally.collectedCents += d.amountCents;
        }
      }
      for (const hold of holds) {
        if (!hold.released && hold.releaseOn <= today) {
          hold.released = true;
          hold.on.holds -= hold.amountCents;
          if (hold.staffHoldId) tally.untilReleased += 1;
        }
      }
      // interest-accrual: a certificate's days from its maturity date wait
      // for the maturity job (D61).
      for (const h of holders) {
        accrueByHand(h.savings, today);
        for (const c of h.certificates) if (c.open) accrueByHand(c, today < termOf(c).maturesOn ? today : termOf(c).maturesOn);
      }
      // certificate-maturity.
      for (const h of holders) {
        for (const c of h.certificates) {
          const term = termOf(c);
          if (!c.open || term.maturesOn > today) continue;
          if (c.choice.action === CertificateAction.Move) {
            const { paidCents } = finalByHand(c);
            add(c, today, paidCents);
            tally.paid += paidCents;
            const payout = c.now;
            add(c, today, -payout);
            add(c.choice.to!, today, payout);
            c.open = false;
            tally.payouts += 1;
          } else {
            c.terms.push({
              term: term.term + 1,
              startedOn: term.maturesOn,
              maturesOn: maturityOf(term.maturesOn),
              rateBps: CERTIFICATE_BPS,
              startingCents: endOfDay(c, calendarDate.addDays(term.maturesOn, -1)),
            });
            c.graceEndsOn = calendarDate.addDays(term.maturesOn, 9);
            tally.renewals += 1;
          }
        }
      }
      // certificate-notice: 30 days before, never once the date has come.
      for (const h of holders) {
        for (const c of h.certificates) {
          const term = termOf(c);
          if (c.open && c.noticedTerm < term.term && term.maturesOn > today && calendarDate.addDays(term.maturesOn, -30) <= today) {
            c.noticedTerm = term.term;
            tally.notices += 1;
          }
        }
      }
      // interest-posting: each finished month whose days are all accrued.
      const thisMonth = calendarDate.monthOf(today);
      for (const h of holders) {
        for (const a of [h.savings, ...h.certificates.filter(({ open }) => open)]) {
          for (
            let month = a.postedThrough ? calendarDate.nextMonth(a.postedThrough) : calendarDate.monthOf(a.openedOn);
            month < thisMonth && a.accruedThrough !== null && a.accruedThrough >= calendarDate.lastDay(month);
            month = calendarDate.nextMonth(month)
          ) {
            const total = (a.accrued.get(month) ?? 0) + a.carry;
            const paid = Math.floor(total / 10_000);
            a.carry = total % 10_000;
            a.postedThrough = month;
            if (paid) {
              add(a, today, paid);
              tally.paid += paid;
              tally.interestNotes += 1;
            }
          }
        }
      }
      // monthly-fee: never more than is available (D58).
      for (const h of holders) {
        for (let month = h.decidedThrough ? calendarDate.nextMonth(h.decidedThrough) : calendarDate.monthOf(START); month < thisMonth; month = calendarDate.nextMonth(month)) {
          h.decidedThrough = month;
          if (month === calendarDate.monthOf(START)) continue;
          let sum = 0;
          for (let d = calendarDate.firstDay(month); d <= calendarDate.lastDay(month); d = calendarDate.addDays(d, 1)) sum += endOfDay(h.checking, d);
          if (sum >= 50_000 * calendarDate.daysInMonth(month) || availableOf(h.checking) < config.fees.monthlyCents) continue;
          add(h.checking, today, -config.fees.monthlyCents);
          tally.fees += config.fees.monthlyCents;
          tally.feeNotes += 1;
        }
      }
    };

    const ALL_JOBS = [
      JobName.CheckCollection,
      JobName.HoldRelease,
      JobName.InterestAccrual,
      JobName.CertificateMaturity,
      JobName.CertificateNotice,
      JobName.InterestPosting,
      JobName.MonthlyFee,
      JobName.CheckImages,
    ];
    let sinceRun = 0;
    for (let day = START; day <= END; day = calendarDate.addDays(day, 1)) {
      await goTo(day, 9);
      for (const a of everyAccount()) if (a.kind !== "certificate" || (a as HandCertificate).open) a.days.set(day, a.now);

      for (const h of holders) {
        if (h.quiet) continue;
        // Locked: the member can't sign in; their own services refuse too.
        if (h.locked) {
          if (staffNext() < 0.2) {
            const from = h.checking;
            await expect(
              certificateService.open({ fromAccountId: from.publicId, amountCents: config.certificates.minOpenCents, maturity: { action: CertificateAction.Renew }, termsAccepted: true }, context(h), (certificate) => ANSWER({ certificate })),
            ).rejects.toMatchObject({ reason: TransferRefusal.MemberLocked });
            tally.lockedRefused += 1;
          }
          continue;
        }
        // An own transfer, from what is available.
        if (next() < 0.25) {
          const from = coin(h);
          const to = from === h.checking ? h.savings : h.checking;
          const amount = Math.min(availableOf(from), 1 + pick(80_000));
          if (amount > 0) {
            await recordTransfer({ memberId: h.payer.id, fromId: from.id, toId: to.id, amountCents: amount });
            add(from, day, -amount);
            add(to, day, amount);
            tally.transfers += 1;
          }
        }

        // Open a certificate: more often in the first two months, so some
        // reach their maturity inside the 14 months.
        if (next() < (day < "2027-03-15" ? 0.25 : 0.02)) {
          const from = coin(h);
          const room = Math.min(availableOf(from), config.certificates.maxOpenCents);
          const action = next() < 0.5 ? CertificateAction.Renew : CertificateAction.Move;
          const to = action === CertificateAction.Move ? coin(h) : null;
          if (room >= config.certificates.minOpenCents) {
            const amount = config.certificates.minOpenCents + pick(room - config.certificates.minOpenCents + 1);
            const body = { fromAccountId: from.publicId, amountCents: amount, maturity: { action, ...(to && { toAccountId: to.publicId }) }, termsAccepted: true };
            if (h.certificates.filter(({ open }) => open).length >= config.certificates.maxOpen) {
              await expect(certificateService.open(body, context(h), (certificate) => ANSWER({ certificate }))).rejects.toMatchObject({ reason: TransferRefusal.TooManyCertificates });
              tally.sixthRefused += 1;
            } else {
              const answer = await certificateService.open(body, context(h), (certificate) => ANSWER({ certificate }));
              const publicId = (answer.body as { data: { certificate: { id: string } } }).data.certificate.id;
              const stored = (await Account.findOne({ publicId }).lean())!;
              add(from, day, -amount);
              h.certificates.push({
                ...handAccount(String(stored._id), publicId, "certificate", day, amount),
                terms: [{ term: 1, startedOn: day, maturesOn: maturityOf(day), rateBps: CERTIFICATE_BPS, startingCents: amount }],
                graceEndsOn: null,
                choice: { action, to },
                open: true,
                noticedTerm: 0,
              });
              expect(stored.certificate!.maturesOn).toBe(maturityOf(day));
              tally.opened += 1;
            }
          }
        }

        for (const c of h.certificates) {
          if (!c.open) continue;
          // Change the choice, until the day before maturity.
          if (next() < 0.01 && day < termOf(c).maturesOn) {
            const action = next() < 0.5 ? CertificateAction.Renew : CertificateAction.Move;
            const to = action === CertificateAction.Move ? coin(h) : null;
            await certificateService.changeChoice(h.payer.id, c.publicId, { action, ...(to && { toAccountId: to.publicId }) }, "property");
            c.choice = { action, to };
            tally.choiceChanges += 1;
          }
          // Close it: often in a grace period, now and then otherwise.
          if (next() < (inGrace(c, day) ? 0.3 : 0.0015)) {
            const to = coin(h);
            const term = termOf(c);
            const quote = (await certificateService.closeQuote(h.payer.id, c.publicId))!;
            const hasMatured = day >= term.maturesOn;
            accrueByHand(c, hasMatured ? term.maturesOn : day);
            const { paidCents } = finalByHand(c);
            const balance = c.now + paidCents;
            const penalty = hasMatured || inGrace(c, day) ? 0 : Math.min(balance, penaltyOf(term.startingCents, term.rateBps));
            // The confirm dialog's figures are exactly what moves (D62).
            expect(quote, `${day} close quote`).toMatchObject({ interestCents: paidCents, penaltyCents: penalty, payoutCents: balance - penalty });
            await certificateService.close(c.publicId, { toAccountId: to.publicId }, context(h), (certificate) => ANSWER({ certificate }));
            add(c, day, paidCents);
            tally.paid += paidCents;
            add(c, day, -penalty);
            tally.penalties += penalty;
            add(c, day, -(balance - penalty));
            add(to, day, balance - penalty);
            c.open = false;
            if (hasMatured) tally.closedAfterMaturity += 1;
            else if (inGrace(c, day)) tally.closedInGrace += 1;
            else tally.closedEarly += 1;
          }
        }

        // Submit a check deposit; now and then one over a limit (the
        // check's, or the day's when less than a check is left), refused
        // with nothing submitted (its images go after 24 hours).
        if (next() < 0.07) {
          const to = coin(h);
          const { perCheckCents } = config.checkDeposits;
          const left = config.checkDeposits.perDayCents - (h.usage.get(day) ?? 0);
          const tryOver = next() < 0.15;
          const overDay = left < perCheckCents;
          const amount = tryOver ? (overDay ? left + 1 : perCheckCents + 1) : 1 + pick(Math.min(perCheckCents, left));
          if (tryOver || left > 0) {
            const front = await checkDepositService.upload(h.payer.id, "property", CheckImageSide.Front, await photo());
            const back = await checkDepositService.upload(h.payer.id, "property", CheckImageSide.Back, await photo());
            const body = { accountId: to.publicId, amountCents: amount, frontImageId: front.id, backImageId: back.id };
            if (tryOver) {
              await expect(checkDepositService.submit(body, context(h), (deposit) => ANSWER({ deposit }))).rejects.toMatchObject({
                reason: overDay ? TransferRefusal.OverDailyLimit : TransferRefusal.OverTransferLimit,
              });
              tally.overLimitRefused += 1;
            } else {
              const answer = await checkDepositService.submit(body, context(h), (deposit) => ANSWER({ deposit }));
              const id = (answer.body as { data: { deposit: { id: string } } }).data.deposit.id;
              deposits.push({ id, owner: h, to, amountCents: amount, submittedOn: day, status: "submitted", secondReleaseOn: null, collected: false });
              h.usage.set(day, (h.usage.get(day) ?? 0) + amount);
              tally.submitted += 1;
            }
          }
        }
      }

      // Phase 6A, at 9:30: staff holds placed (with or without an until
      // date) and released, check-deposit holds released early, members
      // locked and unlocked (D69-D72).
      await goTo(day, 9, 30);
      for (const h of holders) {
        const memberId = memberIds.get(h)!;
        if (staffNext() < 0.04) {
          const on = staffNext() < 0.5 ? h.checking : h.savings;
          const room = availableOf(on);
          if (room > 0) {
            const amount = 1 + staffPick(Math.min(room, 300_00));
            const until = staffNext() < 0.6 ? calendarDate.addDays(day, 1 + staffPick(config.staff.holds.maxUntilDays)) : null;
            const body = { accountId: on.publicId, amountCents: amount, reason: StaffHoldReason.AccountReview, until };
            const { answer } = await staffHoldService.place(staff, memberId, body, randomUUID(), (data) => ANSWER(data as object));
            const id = (answer.body as { data: { hold: { id: string } } }).data.hold.id;
            holds.push({ on, amountCents: amount, releaseOn: until ?? NO_DATE, released: false, staffHoldId: id });
            on.holds += amount;
            tally.staffHolds += 1;
          }
        }
        // A hold over what is available is refused, and changes nothing.
        if (staffNext() < 0.01) {
          const body = { accountId: h.checking.publicId, amountCents: availableOf(h.checking) + 1, reason: StaffHoldReason.SuspectedFraud };
          await expect(staffHoldService.place(staff, memberId, body, randomUUID(), (data) => ANSWER(data as object))).rejects.toMatchObject({ reason: "insufficient_funds" });
        }
        if (staffNext() < (h.locked ? 0.1 : 0.008) && !h.quiet) {
          if (h.locked) {
            await staffMemberService.unlock(supportSession, memberId, { reason: MemberUnlockReason.Resolved }, randomUUID(), (data) => ANSWER(data as object));
            h.locked = false;
            tally.unlocks += 1;
          } else {
            await staffMemberService.lock(supportSession, memberId, { reason: MemberLockReason.AccountReview }, randomUUID(), (data) => ANSWER(data as object));
            h.locked = true;
            tally.locks += 1;
          }
        }
      }
      for (const hold of holds) {
        if (hold.released || staffNext() >= 0.03) continue;
        const owner = holders.find((h) => h.checking === hold.on || h.savings === hold.on)!;
        // A staff hold released by staff, or a check deposit's released early.
        const id =
          hold.staffHoldId ??
          (await Hold.findOne({ reason: HoldReason.CheckDeposit, status: HoldStatus.Active, accountId: hold.on.id, amountCents: hold.amountCents, releaseOn: hold.releaseOn }).lean())!.publicId!;
        await staffHoldService.release(staff, memberIds.get(owner)!, id, { reason: HoldReleaseReason.FundsVerified }, randomUUID(), (data) => ANSWER(data as object));
        hold.released = true;
        hold.on.holds -= hold.amountCents;
        if (hold.staffHoldId) tally.staffReleased += 1;
        else tally.earlyReleased += 1;
      }

      // The jobs at ten: every one on random days, never more than 40 days
      // apart; check-images every day.
      sinceRun += 1;
      await goTo(day, 10);
      await JobLock.deleteMany({});
      // Most maturity days get a run, so some renewals start their grace
      // period on time.
      const maturesToday = holders.some(({ certificates }) => certificates.some((c) => c.open && termOf(c).maturesOn === day));
      if (next() < 0.12 || (maturesToday && next() < 0.7) || sinceRun >= 40 || day === END) {
        sinceRun = 0;
        const results = await runJobs(ALL_JOBS);
        expect(results.every(({ failed }) => failed === 0), day).toBe(true);
        runByHand(day);
        tally.runs += 1;
      } else {
        const results = await runJobs([JobName.CheckImages]);
        expect(results.every(({ failed }) => failed === 0), day).toBe(true);
      }

      // A teller decides some waiting deposits at a random time from 10:30
      // AM to 7:59 PM: before 5:00 PM on a business day it counts that day.
      const waiting = deposits.filter(({ status }) => status === "submitted");
      if (waiting.length) {
        const hour = 10 + pick(10);
        const minute = hour === 10 ? 30 + pick(30) : pick(60);
        await goTo(day, hour, minute);
        for (const d of waiting) {
          if (next() >= 0.5) continue;
          // A locked member's deposit can't be approved (D72): it waits.
          if (d.owner.locked) continue;
          await checkDepositService.claim(staff, d.id);
          if (next() < 0.8) {
            await checkDepositService.approve(staff, d.id, { amountCents: d.amountCents }, randomUUID(), (deposit) => ANSWER({ deposit }));
            const bankingDay = businessCalendar.isBusinessDay(day) && hour < 17 ? day : businessCalendar.after(day);
            const first = Math.min(d.amountCents, 275_00);
            holds.push({ on: d.to, amountCents: first, releaseOn: businessCalendar.after(bankingDay, 1), released: false });
            if (d.amountCents > first) holds.push({ on: d.to, amountCents: d.amountCents - first, releaseOn: businessCalendar.after(bankingDay, 2), released: false });
            d.to.holds += d.amountCents;
            add(d.to, day, d.amountCents);
            d.status = "approved";
            d.secondReleaseOn = businessCalendar.after(bankingDay, 2);
            expect((await CheckDeposit.findOne({ publicId: d.id }).lean())!.bankingDay, `${day} ${hour}:${minute}`).toBe(bankingDay);
            tally.approved += 1;
            tally.approvedCents += d.amountCents;
            if (hour >= 17) tally.afterFive += 1;
          } else {
            await checkDepositService.reject(staff, d.id, { reason: CheckRejectReason.ImageUnreadable, note: "Blurry" });
            d.status = "rejected";
            d.owner.usage.set(d.submittedOn, d.owner.usage.get(d.submittedOn)! - d.amountCents);
            tally.rejected += 1;
          }
        }
      }

      // After each day: ledger:verify finds nothing, and every balance and
      // hold is the hand's, never below zero.
      const { problems } = await ledgerVerifier.run();
      expect(problems, day).toEqual([]);
      for (const a of everyAccount()) {
        const stored = await account(a.id);
        expect(stored.balanceCents, `${day} ${a.kind} ${a.publicId}`).toBe(a.now);
        expect(stored.holdsCents, `${day} ${a.kind} holds`).toBe(a.holds);
        expect(availableOf(a), `${day} ${a.kind} available`).toBeGreaterThanOrEqual(0);
      }
    }

    for (const a of everyAccount()) {
      if (a.kind === "checking") continue;
      expect(await InterestAccrual.countDocuments({ accountId: a.id }), `${a.kind} accruals`).toBe(a.accruedDays);
      const monthly = await InterestPosting.find({ accountId: a.id, kind: InterestPostingKind.Monthly }).sort({ month: 1 }).lean();
      for (const { month, accruedMicros } of monthly) expect(accruedMicros, `${a.kind} ${month}`).toBe(a.accrued.get(month) ?? 0);
      if (monthly.length) expect(monthly.at(-1)!.carryOutMicros, `${a.kind} carry`).toBe(a.carry);
    }
    for (const c of holders.flatMap(({ certificates }) => certificates)) {
      const stored = (await Account.findById(c.id).lean())!;
      expect(stored.status, c.publicId).toBe(c.open ? AccountStatus.Open : AccountStatus.Closed);
      expect(stored.certificate!.terms.map(({ startedOn, maturesOn, startingBalanceCents }) => [startedOn, maturesOn, startingBalanceCents])).toEqual(
        c.terms.map(({ startedOn, maturesOn, startingCents }) => [startedOn, maturesOn, startingCents]),
      );
    }
    expect(await glBalance(GlCode.InterestExpense)).toBe(tally.paid);
    expect(-(await glBalance(GlCode.FeeIncome))).toBe(tally.fees + tally.penalties);
    expect(await glBalance(GlCode.CheckClearing)).toBe(tally.approvedCents - tally.collectedCents);
    expect(await glBalance(GlCode.ExternalSettlement)).toBe(tally.collectedCents);
    expect(await Notification.countDocuments({ kind: NotificationKind.InterestPaid })).toBe(tally.interestNotes);
    expect(await Notification.countDocuments({ kind: NotificationKind.FeeCharged })).toBe(tally.feeNotes);
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificateMaturing })).toBe(tally.notices);
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificateRenewed })).toBe(tally.renewals);
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificatePaidOut })).toBe(tally.payouts);
    expect(await CheckDeposit.countDocuments({ status: CheckDepositStatus.Approved })).toBe(tally.approved);
    expect(await CheckDeposit.countDocuments({ status: CheckDepositStatus.Rejected })).toBe(tally.rejected);
    expect(await CheckImage.countDocuments({ deletedAt: mongoose.trusted({ $ne: null }) })).toBeGreaterThan(0);
    // The sequence did what it is for.
    console.info(`property 5B and 6A: ${JSON.stringify(tally)}`);
    expect(await Hold.countDocuments({ reason: HoldReason.Staff })).toBe(tally.staffHolds);
    for (const key of ["staffHolds", "staffReleased", "untilReleased", "earlyReleased", "locks", "unlocks", "lockedRefused"] as const) expect(tally[key], key).toBeGreaterThan(0);
    for (const key of ["opened", "choiceChanges", "closedEarly", "closedInGrace", "renewals", "payouts", "notices", "penalties", "approved", "afterFive", "rejected", "collectedCents", "overLimitRefused", "fees"] as const) {
      expect(tally[key], key).toBeGreaterThan(0);
    }
    expect(tally.runs).toBeGreaterThan(15);
  }, 1_800_000);
});
