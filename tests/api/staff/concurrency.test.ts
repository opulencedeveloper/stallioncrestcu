import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { POST as memberRefresh } from "@/app/api/v1/auth/refresh/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import Hold from "@/lib/server/hold/entity";
import { HoldReason, HoldStatus } from "@/lib/server/hold/enum";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Member from "@/lib/server/member/entity";
import { MemberStatus } from "@/lib/server/member/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { Schedule, ScheduleDate } from "@/lib/server/schedule/entity";
import Session from "@/lib/server/session/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { Transfer } from "@/lib/server/transfer/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { clock } from "@/lib/server/clock/service";
import { approveDeposit, submitDeposit } from "../../support/checks";
import { goTo, link, money, OUT, runJobs, submit } from "../../support/external";
import { call, CookieJar } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { addPayee, payBill } from "../../support/payees";
import { createSchedule, ownMonthly } from "../../support/schedules";
import { createSignedInStaff, requestReset, resetCodeFromLog, resetWith, signInWith } from "../../support/security";
import { lockMember, placeHold, publicIdOf, releaseHold, revokeSessions, unlockMember } from "../../support/staff-members";
import { createPayer, freshRateLimits, payMember, sendOwn, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

const TIMEOUT = 240_000;
const ROUNDS = 4;
const PASSWORD = "correct horse battery staple";
const verify = async () => expect((await ledgerVerifier.run()).problems).toEqual([]);
const liveSessions = (memberId: string) => Session.countDocuments({ subjectId: memberId, revokedAt: null });

// Each round a week later: the money clock only moves forward.
const monday = (round: number) => calendarDate.addDays("2027-03-08", 7 * round);
const at = (date: string, hour: number, minute = 0) => new Date(calendarDate.momentOf(date, hour).getTime() + minute * 60_000);

async function setUp(checking = 100000, round = 0) {
  await goTo(monday(round), 10);
  const member = await createPayer("Jordan", "Rivera", { checking, savings: 50000 });
  return { member, memberId: await publicIdOf(member.id) };
}

describe("staff holds at the same time (D69, D70)", () => {
  it("two holds against one available balance: exactly one", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(1000, round);
      const teller = await createSignedInStaff(StaffRole.Teller);
      const body = { accountId: member.checking.publicId, amountCents: 700, reason: "account_review" };
      const answers = await Promise.all([placeHold(teller, memberId, body), placeHold(teller, memberId, body)]);
      expect(answers.map(({ status }) => status).sort()).toEqual([201, 422]);
      expect(await money(member.checking.id)).toMatchObject({ holdsCents: 700, availableCents: 300 });
      await verify();
    }
  }, TIMEOUT);

  it.each([
    ["an own transfer", async (who: Payer) => (await sendOwn(who, 1000)).status],
    ["a bill payment", async (who: Payer) => (await payBill(who, (await addPayee(who)).payee.id, 1000)).status],
    ["a transfer to another bank", async (who: Payer) => (await submit(who, OUT, (await link(who)).linked.id, 1000)).status],
  ])("a hold against %s for the same money: one of them, never below zero", async (_, other) => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(1000, round);
      const teller = await createSignedInStaff(StaffRole.Teller);
      const [held, moved] = await Promise.all([placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 1000, reason: "suspected_fraud" }), other(member)]);
      expect([held.status === 201, moved === 201].filter(Boolean)).toHaveLength(1);
      expect((await money(member.checking.id)).availableCents).toBe(0);
      await verify();
    }
  }, TIMEOUT);

  it("release twice at once, and against the job on its until date: exactly one release", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      const teller = await createSignedInStaff(StaffRole.Teller);
      const until = calendarDate.addDays(monday(round), 1);
      const placed = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 1000, reason: "account_review", until });
      const id = placed.data!.hold.id!;
      if (round % 2) {
        const answers = await Promise.all([releaseHold(teller, memberId, id), releaseHold(teller, memberId, id)]);
        expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
      } else {
        await clock.moveTo(at(until, 0, 1));
        await JobLock.deleteMany({});
        await Promise.all([releaseHold(teller, memberId, id), runJobs([JobName.HoldRelease])]);
      }
      const hold = (await Hold.findOne({ publicId: id }).lean())!;
      expect(await AuditLog.countDocuments({ action: AuditAction.HoldReleased, "target.id": String(hold._id) })).toBe(1);
      expect(await Notification.countDocuments({ kind: NotificationKind.HoldReleased, subjectId: member.id })).toBe(1);
      expect((await money(member.checking.id)).holdsCents).toBe(0);
      await verify();
    }
  }, TIMEOUT);

  it("an early release against the check deposit hold's own date: exactly one", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await goTo(monday(round), 12);
      const member = await createPayer("Avery", "Sample", { checking: 500_00 });
      const teller = await createSignedInStaff(StaffRole.Teller);
      const { deposit } = await submitDeposit(member, 200_00);
      await goTo(calendarDate.addDays(monday(round), 1), 10);
      await approveDeposit(teller, deposit!.id, 200_00);
      const hold = (await Hold.findOne({ reason: HoldReason.CheckDeposit }).lean())!;
      await clock.moveTo(at(hold.releaseOn!, 0, 1));
      await JobLock.deleteMany({});
      await Promise.all([releaseHold(teller, await publicIdOf(member.id), hold.publicId!, { reason: "funds_verified" }), runJobs([JobName.HoldRelease])]);
      expect((await Hold.findById(hold._id).lean())!.status).toBe(HoldStatus.Released);
      expect(await AuditLog.countDocuments({ action: mongoose.trusted({ $in: [AuditAction.HoldReleased, AuditAction.HoldReleasedEarly] }), "target.id": String(hold._id) })).toBe(1);
      await verify();
    }
  }, TIMEOUT);
});

describe("locks and sign-outs at the same time (D71-D73)", () => {
  it("lock twice: one lock, one 'Nothing changed'; lock against unlock: each changes at most once and the state matches", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      const support = await createSignedInStaff(StaffRole.Support);
      const twice = await Promise.all([lockMember(support, memberId, { reason: "account_review" }), lockMember(support, memberId, { reason: "account_review" })]);
      expect(twice.map(({ data }) => data!.changed).sort()).toEqual([false, true]);
      expect(await AuditLog.countDocuments({ action: AuditAction.StaffMemberLocked, "target.id": member.id })).toBe(1);
      await Promise.all([unlockMember(support, memberId, { reason: "resolved" }), lockMember(support, memberId, { reason: "account_review" })]);
      const locks = await AuditLog.find({ action: mongoose.trusted({ $in: [AuditAction.StaffMemberLocked, AuditAction.StaffMemberUnlocked] }), "target.id": member.id }).sort({ seq: 1 }).lean();
      const last = locks.at(-1)!.action;
      expect((await Member.findById(member.id).lean())!.status).toBe(last === AuditAction.StaffMemberLocked ? MemberStatus.Locked : MemberStatus.Active);
      expect(locks.length).toBeLessThanOrEqual(3);
    }
  }, TIMEOUT);

  it.each([
    ["a member-to-member transfer", async (who: Payer, to: Payer) => (await payMember(who, to, 1000)).status],
    ["an own transfer", async (who: Payer) => (await sendOwn(who, 1000)).status],
  ])("lock against %s by the member: it stands, ordered before the lock, or is refused; never half way", async (_, send) => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      const other = await createPayer("Riley", "Example");
      const support = await createSignedInStaff(StaffRole.Support);
      const [sent] = await Promise.all([send(member, other), lockMember(support, memberId, { reason: "suspected_fraud" })]);
      const made = await Transfer.countDocuments({});
      expect(made).toBe(sent === 201 ? 1 : 0);
      expect((await Member.findById(member.id).lean())!.status).toBe(MemberStatus.Locked);
      expect(await liveSessions(member.id)).toBe(0);
      await verify();
    }
  }, TIMEOUT);

  it("lock against a schedule run: the date is made before the lock or skipped with member_locked, once", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      const support = await createSignedInStaff(StaffRole.Support);
      const date = calendarDate.addDays(monday(round), 2);
      const { schedule } = await createSchedule(member, ownMonthly(member, date, 100_00));
      const scheduleId = (await Schedule.findOne({ publicId: schedule.id }).lean())!._id;
      await clock.moveTo(at(date, 1));
      await JobLock.deleteMany({});
      await Promise.all([runJobs([JobName.Schedules]), lockMember(support, memberId, { reason: "account_review" })]);
      await JobLock.deleteMany({});
      await runJobs([JobName.Schedules]);
      const dates = await ScheduleDate.find({ scheduleId }).lean();
      expect(dates).toHaveLength(1);
      expect(dates[0].result === "made" ? await Transfer.countDocuments({ scheduleId }) : dates[0].reason).toBe(dates[0].result === "made" ? 1 : "member_locked");
      await verify();
    }
  }, TIMEOUT);

  it("lock against a refresh and a new sign-in: afterwards no session of the member is live", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      const support = await createSignedInStaff(StaffRole.Support);
      await Promise.all([
        call(memberRefresh, "/api/v1/auth/refresh", { method: "POST", jar: member.jar, ip: member.ip }),
        signInWith(member.email, PASSWORD, new CookieJar()),
        lockMember(support, memberId, { reason: "account_review" }),
      ]);
      expect(await liveSessions(member.id)).toBe(0);
      expect((await Member.findById(member.id).lean())!.status).toBe(MemberStatus.Locked);
    }
  }, TIMEOUT);

  it("lock against a password reset: still locked, no live session, the code ended or used before the lock", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      const support = await createSignedInStaff(StaffRole.Support);
      await requestReset(member.email);
      const code = (await resetCodeFromLog(member.email))!;
      await Promise.all([resetWith(member.email, code), lockMember(support, memberId, { reason: "account_review" })]);
      expect((await Member.findById(member.id).lean())!.status).toBe(MemberStatus.Locked);
      expect((await Member.findById(member.id).select("+passwordReset").lean())!.passwordReset ?? null).toBeNull();
      expect(await liveSessions(member.id)).toBe(0);
    }
  }, TIMEOUT);

  it("revoke twice at once: every session ended once, one email and notification", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId } = await setUp(100000, round);
      await signInWith(member.email, PASSWORD);
      const support = await createSignedInStaff(StaffRole.Support);
      const answers = await Promise.all([revokeSessions(support, memberId, { reason: "member_request" }), revokeSessions(support, memberId, { reason: "member_request" })]);
      expect(answers.map(({ data }) => data!.sessionsEnded).sort()).toEqual([0, 2]);
      expect(await Notification.countDocuments({ kind: NotificationKind.SignedOutByStaff, subjectId: member.id })).toBe(1);
      expect(await liveSessions(member.id)).toBe(0);
    }
  }, TIMEOUT);
});

describe("a failure after each write (D33)", () => {
  const everything = async () => ({
    ...(await moneyState()),
    holds: (await Hold.find().sort({ _id: 1 }).lean()).map((hold) => JSON.stringify(hold)),
    members: (await Member.find().sort({ _id: 1 }).select("+passwordReset").lean()).map(({ status, securityVersion, lockedByStaff, passwordReset }) => JSON.stringify({ status, securityVersion, lockedByStaff, passwordReset })),
    sessions: (await Session.find().sort({ _id: 1 }).lean()).map(({ revokedAt }) => String(revokedAt)),
    others: await Promise.all([IdempotencyKey, Notification, AuditLog].map((model) => (model as typeof Notification).countDocuments())),
  });

  async function stopEverywhere(work: () => Promise<boolean>) {
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await freshRateLimits();
      const { result, seen } = await withWrites(failAfter, work);
      if (result) return new Set(seen);
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
      await verify();
    }
  }

  it("place, release, until-date release, lock, unlock and revoke", async () => {
    const { member, memberId } = await setUp();
    await signInWith(member.email, PASSWORD);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const key = crypto.randomUUID();
    const body = { accountId: member.checking.publicId, amountCents: 1000, reason: "account_review", until: "2027-03-09" };
    // setUp(): Monday 2027-03-08.
    expect(await stopEverywhere(async () => (await placeHold(teller, memberId, body, { key })).status === 201)).toEqual(new Set(["accounts", "holds", "audit_logs", "notifications", "idempotency_keys"]));
    const second = await placeHold(teller, memberId, { ...body, until: null });
    await stopEverywhere(async () => (await releaseHold(teller, memberId, second.data!.hold.id!, { reason: "resolved" }, { key: crypto.randomUUID() })).status === 200);
    await clock.moveTo(at("2027-03-09", 0, 1));
    await stopEverywhere(async () => {
      await JobLock.deleteMany({});
      const [{ done, failed }] = await runJobs([JobName.HoldRelease]);
      return done === 1 && failed === 0;
    });
    // Sessions end with updateMany, which the counter doesn't stop after; the
    // writes after it (audit, notification, key) undo it with the rest.
    expect(await stopEverywhere(async () => (await revokeSessions(support, memberId, { reason: "member_request" })).status === 200)).toEqual(new Set(["audit_logs", "notifications", "idempotency_keys"]));
    expect(await stopEverywhere(async () => (await lockMember(support, memberId, { reason: "account_review" })).status === 200)).toEqual(new Set(["members", "audit_logs", "notifications", "idempotency_keys"]));
    await stopEverywhere(async () => (await unlockMember(support, memberId, { reason: "resolved" })).status === 200);
    expect((await Member.findById(member.id).lean())!.status).toBe(MemberStatus.Active);
  }, TIMEOUT);
});
