import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { CashDay, CashRequest } from "@/lib/server/cash/entity";
import { CashStatus } from "@/lib/server/cash/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { StaffRole } from "@/lib/server/staff/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { approveCash, cancelCash, deposit, postCash, rejectCash, withdrawal } from "../../support/cash";
import { goTo } from "../../support/external";
import { account } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { publicIdOf } from "../../support/staff-members";
import { createPayer, sendOwn } from "../../support/transfers";

// Cash at the counter at the same time (D106, D107): every race ends with
// exactly one winner, the day record equal to the postings, and nothing
// below zero.

const TIMEOUT = 240_000;
const ROUNDS = 3;
const verify = async () => expect((await ledgerVerifier.run()).problems).toEqual([]);
const monday = (round: number) => calendarDate.addDays("2027-03-08", 7 * round);

async function setUp(round: number, checking: number) {
  await goTo(monday(round), 10);
  const member = await createPayer("Jordan", "Rivera", { checking, savings: 0 });
  return { member, memberId: await publicIdOf(member.id), checking: member.checking.publicId! };
}

describe("cash at the same time (D106, D107)", () => {
  it("two withdrawals that together exceed the balance: exactly one", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId, checking } = await setUp(round, 100000);
      const [t1, t2] = [await createSignedInStaff(StaffRole.Teller), await createSignedInStaff(StaffRole.Teller)];
      const answers = await Promise.all([postCash(t1, withdrawal(memberId, checking, 70000)), postCash(t2, withdrawal(memberId, checking, 70000))]);
      expect(answers.map(({ status }) => status).sort()).toEqual([201, 422]);
      expect(await account(member.checking.id)).toMatchObject({ balanceCents: 30000 });
      expect(await CashDay.findOne({ date: monday(round) }).lean()).toMatchObject({ withdrawnCents: 70000, postings: 1 });
      await verify();
    }
  }, TIMEOUT);

  it("a withdrawal against the member's own transfer: exactly one", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId, checking } = await setUp(round, 100000);
      const teller = await createSignedInStaff(StaffRole.Teller);
      const [cash, own] = await Promise.all([postCash(teller, withdrawal(memberId, checking, 70000)), sendOwn(member, 70000)]);
      expect([cash.status, own.status].sort()).toEqual([201, 422]);
      expect(await account(member.checking.id)).toMatchObject({ balanceCents: 30000 });
      await verify();
    }
  }, TIMEOUT);

  // Deposits post at once (owner, 2026-12-25); withdrawals still wait from $1,000.00 in the day.
  it("two withdrawals that cross $1,000.00 together: one posts, the other waits for a Manager", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId, checking } = await setUp(round, 200000);
      const [t1, t2] = [await createSignedInStaff(StaffRole.Teller), await createSignedInStaff(StaffRole.Teller)];
      const answers = await Promise.all([postCash(t1, withdrawal(memberId, checking, 60000)), postCash(t2, withdrawal(memberId, checking, 60000))]);
      expect(answers.map(({ status }) => status).sort()).toEqual([201, 202]);
      expect(await account(member.checking.id)).toMatchObject({ balanceCents: 140000 });
      expect(await CashRequest.findOne({ status: CashStatus.Pending, memberId: new mongoose.Types.ObjectId(member.id) }).lean()).toMatchObject({ postedBeforeCents: 60000, requiresSecondApprover: true });
      expect(await CashDay.findOne({ date: monday(round) }).lean()).toMatchObject({ withdrawnCents: 60000, postings: 1 });
      await verify();
    }
  }, TIMEOUT);

  it("two large deposits at once both post at once", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId, checking } = await setUp(round, 0);
      const [t1, t2] = [await createSignedInStaff(StaffRole.Teller), await createSignedInStaff(StaffRole.Teller)];
      const answers = await Promise.all([postCash(t1, deposit(memberId, checking, 600000)), postCash(t2, deposit(memberId, checking, 600000))]);
      expect(answers.map(({ status }) => status)).toEqual([201, 201]);
      expect(await account(member.checking.id)).toMatchObject({ balanceCents: 1200000 });
      expect(await CashDay.findOne({ date: monday(round) }).lean()).toMatchObject({ depositedCents: 1200000, postings: 2 });
      await verify();
    }
  }, TIMEOUT);

  it("approve twice, approve against reject, approve against the requester's cancel: exactly one", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId, checking } = await setUp(round, 500000);
      const teller = await createSignedInStaff(StaffRole.Teller);
      const [a1, a2] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];
      const ask = async () => (await postCash(teller, withdrawal(memberId, checking, 120000))).data.request.id as string;

      const twice = await ask();
      expect((await Promise.all([approveCash(a1, twice), approveCash(a2, twice)])).map(({ status }) => status).sort()).toEqual([200, 409]);

      const againstReject = await ask();
      expect((await Promise.all([approveCash(a1, againstReject), rejectCash(a2, againstReject)])).map(({ status }) => status).sort()).toEqual([200, 409]);

      const againstCancel = await ask();
      expect((await Promise.all([approveCash(a1, againstCancel), cancelCash(teller, againstCancel)])).map(({ status }) => status).sort()).toEqual([200, 409]);

      const posted = await CashRequest.countDocuments({ memberId: new mongoose.Types.ObjectId(member.id), status: CashStatus.Posted });
      expect(await Journal.countDocuments({ type: JournalType.CashWithdrawal, effectiveDate: monday(round) })).toBe(posted);
      expect(await account(member.checking.id)).toMatchObject({ balanceCents: 500000 - posted * 120000 });
      await verify();
    }
  }, TIMEOUT);

  it("an approval against the member spending the money at the same time: never below zero", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { member, memberId, checking } = await setUp(round, 150000);
      const teller = await createSignedInStaff(StaffRole.Teller);
      const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
      const id = (await postCash(teller, withdrawal(memberId, checking, 120000))).data.request.id;
      const [approved, own] = await Promise.all([approveCash(admin, id), sendOwn(member, 100000)]);
      // Whichever comes first wins; the other is refused, nothing half done.
      expect([[200, 422], [201, 422]]).toContainEqual([approved.status, own.status].sort());
      expect([approved.status === 200, own.status === 201].filter(Boolean)).toHaveLength(1);
      expect((await account(member.checking.id)).balanceCents).toBeGreaterThanOrEqual(0);
      await verify();
    }
  }, TIMEOUT);
});
