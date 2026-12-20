import { describe, expect, it } from "vitest";
import { GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { CheckDeposit } from "@/lib/server/check-deposit/entity";
import { CheckDepositStatus } from "@/lib/server/check-deposit/enum";
import Hold from "@/lib/server/hold/entity";
import { HoldStatus } from "@/lib/server/hold/enum";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { StaffRole } from "@/lib/server/staff/enum";
import { approveDeposit, runCheckJobs, submitDeposit } from "../../support/checks";
import { glBalance, goTo } from "../../support/external";
import { account } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { publicIdOf, releaseHold } from "../../support/staff-members";
import { createPayer } from "../../support/transfers";

const TIMEOUT = 120_000;
const available = async (id: string) => {
  const { balanceCents, holdsCents } = await account(id);
  return balanceCents - holdsCents;
};

// Submitted the day before, approved at `hour:minute` on `date` (New York).
async function approvedAt(date: string, hour: number, minute: number, amountCents = 1_200_00) {
  const before = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8)) - 1)).toISOString().slice(0, 10);
  await goTo(before, 12);
  const payer = await createPayer("Avery", "Sample", { checking: 500_00 });
  const teller = await createSignedInStaff(StaffRole.Teller);
  const { deposit } = await submitDeposit(payer, amountCents);
  await goTo(date, hour, minute);
  const approved = await approveDeposit(teller, deposit!.id, amountCents);
  expect(approved.status).toBe(200);
  return { payer, teller, id: deposit!.id, stored: (await CheckDeposit.findOne({ publicId: deposit!.id }).lean())! };
}

describe("E5: a $1,200.00 check approved by staff (MOV-013, STAFF-005, D64, D65)", () => {
  it("approved Tuesday 2027-03-09 at 4:59 PM: banking day that day, $275.00 on 03-10, $925.00 on 03-11, collected 03-11, field by field", async () => {
    const { payer, stored } = await approvedAt("2027-03-09", 16, 59);
    expect(stored).toMatchObject({ status: CheckDepositStatus.Approved, bankingDay: "2027-03-09", firstReleaseOn: "2027-03-10", secondReleaseOn: "2027-03-11", reviewedAmountCents: 1_200_00 });
    const journal = (await Journal.findOne({ idempotencyKey: `check-deposit:${stored._id}` }).lean())!;
    expect(journal).toMatchObject({ type: JournalType.CheckDeposit, effectiveDate: "2027-03-09", memo: "Mobile check deposit" });
    const entries = await LedgerEntry.find({ journalId: journal._id }).lean();
    const clearing = (await Journal.db.model("Account").findOne({ glCode: GlCode.CheckClearing }).lean()) as { _id: unknown };
    expect(entries.map(({ accountId, side, amountCents, description }) => [String(accountId), side, amountCents, description ?? null]).sort()).toEqual(
      [[String(clearing._id), "debit", 1_200_00, null], [payer.checking.id, "credit", 1_200_00, "Mobile check deposit"]].sort(),
    );
    const holds = await Hold.find({ relatedId: stored._id }).sort({ releaseOn: 1 }).lean();
    expect(holds.map(({ amountCents, releaseOn, status }) => [amountCents, releaseOn, status])).toEqual([
      [275_00, "2027-03-10", HoldStatus.Active],
      [925_00, "2027-03-11", HoldStatus.Active],
    ]);
    // Ledger +$1,200.00, available unchanged.
    expect((await account(payer.checking.id)).balanceCents).toBe(1_700_00);
    expect(await available(payer.checking.id)).toBe(500_00);
    expect(await glBalance(GlCode.CheckClearing)).toBe(1_200_00);
    const notice = (await Notification.findOne({ kind: NotificationKind.CheckDepositApproved }).lean())!;
    expect(notice.body).toBe("Your check deposit of $1,200.00 to your checking ••••" + payer.checking.accountNumber!.slice(-4) + " was approved. $275.00 is available on Wednesday, March 10, 2027 and the other $925.00 on Thursday, March 11, 2027.");
    expect(notice.email).toBeTruthy();
    expect(String(notice.journalId)).toBe(String(journal._id));
    expect(await AuditLog.countDocuments({ action: AuditAction.CheckDepositApproved })).toBe(1);

    // 2027-03-10: the first $275.00 is free; nothing collected yet.
    await goTo("2027-03-10", 0, 5);
    await runCheckJobs();
    expect(await available(payer.checking.id)).toBe(775_00);
    expect(await Journal.countDocuments({ type: JournalType.CheckCollection })).toBe(0);
    // 2027-03-11: the rest, and the collection: CHECK_CLEARING back to 0.
    await goTo("2027-03-11", 0, 5);
    await runCheckJobs();
    expect(await available(payer.checking.id)).toBe(1_700_00);
    const collection = (await Journal.findOne({ idempotencyKey: `check-collection:${stored._id}` }).lean())!;
    expect(collection).toMatchObject({ type: JournalType.CheckCollection, effectiveDate: "2027-03-11", memo: "Check collected" });
    expect(await glBalance(GlCode.CheckClearing)).toBe(0);
    // Again: nothing more.
    expect((await runCheckJobs()).map(({ done }) => done)).toEqual([0, 0, 0]);
    expect((await account(payer.checking.id)).balanceCents).toBe(1_700_00);
  }, TIMEOUT);

  it.each([
    ["Tuesday at 5:00 PM", "2027-03-09", 17, 0, "2027-03-10", "2027-03-11", "2027-03-12"],
    ["Friday 2027-03-12 at 10:00 AM", "2027-03-12", 10, 0, "2027-03-12", "2027-03-15", "2027-03-16"],
    ["Friday 2027-03-12 at 5:30 PM", "2027-03-12", 17, 30, "2027-03-15", "2027-03-16", "2027-03-17"],
    ["Saturday 2027-03-13", "2027-03-13", 10, 0, "2027-03-15", "2027-03-16", "2027-03-17"],
    ["Sunday 2027-03-14, the day clocks go forward", "2027-03-14", 10, 0, "2027-03-15", "2027-03-16", "2027-03-17"],
    ["Monday 2027-03-15 at 4:59 PM, after the clocks went forward", "2027-03-15", 16, 59, "2027-03-15", "2027-03-16", "2027-03-17"],
    ["Monday 2027-03-15 at 5:00 PM, after the clocks went forward", "2027-03-15", 17, 0, "2027-03-16", "2027-03-17", "2027-03-18"],
    ["Friday 2027-01-15, before Martin Luther King Jr. Day", "2027-01-15", 11, 0, "2027-01-15", "2027-01-19", "2027-01-20"],
    ["Friday 2027-01-15 at 5:00 PM, before the holiday", "2027-01-15", 17, 0, "2027-01-19", "2027-01-20", "2027-01-21"],
    ["Sunday 2027-11-07, the day clocks go back", "2027-11-07", 10, 0, "2027-11-08", "2027-11-09", "2027-11-10"],
    ["Monday 2027-11-08 at 4:59 PM, after the clocks went back", "2027-11-08", 16, 59, "2027-11-08", "2027-11-09", "2027-11-10"],
    ["Monday 2027-11-08 at 5:00 PM, after the clocks went back", "2027-11-08", 17, 0, "2027-11-09", "2027-11-10", "2027-11-12"],
  ])("approved %s: banking day %s… releases and collection follow", async (_, date, hour, minute, bankingDay, first, second) => {
    const { stored } = await approvedAt(date, hour, minute);
    expect([stored.bankingDay, stored.firstReleaseOn, stored.secondReleaseOn]).toEqual([bankingDay, first, second]);
    const journal = (await Journal.findById(stored.journalId).lean())!;
    // Dated the day it really posts (D59), whatever the banking day.
    expect(journal.effectiveDate).toBe(date);
  }, TIMEOUT);

  it("a check of $275.00 or less has one hold, all released the next business day", async () => {
    const { payer, stored } = await approvedAt("2027-03-09", 10, 0, 200_00);
    const holds = await Hold.find({ relatedId: stored._id }).lean();
    expect(holds.map(({ amountCents, releaseOn }) => [amountCents, releaseOn])).toEqual([[200_00, "2027-03-10"]]);
    await goTo("2027-03-10", 0, 5);
    await runCheckJobs();
    expect(await available(payer.checking.id)).toBe(700_00);
  }, TIMEOUT);
  it("released early by staff (Phase 6A, D70): approved 2:00 PM, both holds released at 3:00 PM; hold-release finds nothing; collection still on 03-11", async () => {
    const { payer, teller, stored } = await approvedAt("2027-03-09", 14, 0);
    const memberId = await publicIdOf(payer.id);
    const holds = await Hold.find({ relatedId: stored._id }).sort({ releaseOn: 1 }).lean();
    expect(holds.map(({ amountCents, releaseOn }) => [amountCents, releaseOn])).toEqual([[275_00, "2027-03-10"], [925_00, "2027-03-11"]]);
    await goTo("2027-03-09", 15, 0);
    const balance = (await account(payer.checking.id)).balanceCents;
    for (const [n, hold] of holds.entries()) {
      const released = await releaseHold(teller, memberId, hold.publicId!, { reason: "funds_verified" });
      expect(released.status).toBe(200);
      expect((await Hold.findById(hold._id).lean())!).toMatchObject({ status: HoldStatus.Released, endedBy: { type: "staff", id: teller.id }, releaseReason: "funds_verified" });
      expect(await available(payer.checking.id)).toBe(n === 0 ? 500_00 + 275_00 : 1_700_00);
    }
    expect((await account(payer.checking.id)).balanceCents).toBe(balance);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldReleasedEarly })).toBe(2);
    const early = await Notification.find({ kind: NotificationKind.FundsAvailableEarly }).sort({ _id: 1 }).lean();
    expect(early.map(({ title }) => title)).toEqual(["Funds available early", "Funds available early"]);
    expect(early.every(({ email }) => !email)).toBe(true);

    await goTo("2027-03-10", 0, 5);
    expect((await runCheckJobs()).map(({ done }) => done)).toEqual([0, 0, 0]);
    await goTo("2027-03-11", 0, 5);
    const run = await runCheckJobs();
    // check-collection posts; hold-release has nothing; images wait.
    expect(run.map(({ done }) => done)).toEqual([1, 0, 0]);
    expect((await Journal.findOne({ idempotencyKey: `check-collection:${stored._id}` }).lean())!).toMatchObject({ type: JournalType.CheckCollection, effectiveDate: "2027-03-11" });
    expect(await glBalance(GlCode.CheckClearing)).toBe(0);
    expect(await available(payer.checking.id)).toBe(1_700_00);
  }, TIMEOUT);
});
