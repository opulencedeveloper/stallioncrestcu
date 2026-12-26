import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { NO_LIMIT_CENTS } from "@/constants/limits";
import Account from "@/lib/server/account/entity";
import { GlCode } from "@/lib/server/account/enum";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { StaffRole } from "@/lib/server/staff/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { glBalance, goTo, plainMonday, runJobs } from "../../support/external";
import { addPastActivity, finishPastActivity, pastActivityForm } from "../../support/past-activity";
import { createSignedInStaff } from "../../support/security";
import { publicIdOf } from "../../support/staff-members";
import { createPayer, rowsOf, type Payer } from "../../support/transfers";

// Past activity a Manager adds to a member's history (owner, 2026-12-25):
// real, balanced entries on dates the Manager picks, oldest first.
type Manager = Awaited<ReturnType<typeof createSignedInStaff>>;
let manager: Manager;
let who: Payer;
let publicId: string;
let today: string;
const ago = (days: number) => calendarDate.addDays(today, -days);
const entry = (more: object = {}) => ({ accountId: who.checking.publicId, direction: "credit", amountCents: 250000, date: ago(90), description: "Payroll – Acme Corp", ...more });
const accountOf = async (payer: Payer = who) => (await Account.findById(payer.checking.id).lean())!;

beforeEach(async () => {
  await goTo(plainMonday());
  today = calendarDate.today();
  manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
  // A new member: no entry yet, so any date up to two years back.
  who = await createPayer("Jordan", "Sample", { checking: 0, savings: 0 });
  publicId = await publicIdOf(who.id);
});

describe("adding past activity", () => {
  it("offers the open checking and savings, each from two years back to today", async () => {
    const { status, data } = await pastActivityForm(manager, publicId);
    expect(status).toBe(200);
    expect(data).toMatchObject({ today, maxAmountCents: NO_LIMIT_CENTS, member: { firstName: "Jordan", lastName: "Sample" } });
    expect(data!.accounts.map(({ type, earliestDate, buildingHistory }) => ({ type, earliestDate, buildingHistory }))).toEqual([
      { type: "checking", earliestDate: ago(730), buildingHistory: false },
      { type: "savings", earliestDate: ago(730), buildingHistory: false },
    ]);
  });

  it("past dates, oldest first: the member's history, the running balance, the opening and the books agree", async () => {
    const first = await addPastActivity(manager, publicId, entry());
    expect(first.status).toBe(201);
    expect(first.data!.entry).toMatchObject({ date: ago(90), direction: "credit", amountCents: 250000, description: "Payroll – Acme Corp" });
    expect(first.data!.account).toMatchObject({ balanceCents: 250000, openedOn: ago(90), earliestDate: ago(90), buildingHistory: true });
    expect((await addPastActivity(manager, publicId, entry({ direction: "debit", amountCents: 8450, date: ago(60), description: "Grocery store" }))).status).toBe(201);
    expect((await addPastActivity(manager, publicId, entry({ date: ago(60), amountCents: 100, description: "Refund" }))).status).toBe(201);
    expect((await addPastActivity(manager, publicId, entry({ date: today, amountCents: 5000, description: "Cash back" }))).status).toBe(201);

    // Newest first, with the running balance after each.
    const rows = await rowsOf(who, who.checking.publicId!);
    expect(rows.map(({ memo, type, direction, amountCents, balanceAfterCents }) => [memo, type, direction, amountCents, balanceAfterCents])).toEqual([
      ["Cash back", "past_activity", "credit", 5000, 246650],
      ["Refund", "past_activity", "credit", 100, 241650],
      ["Grocery store", "past_activity", "debit", 8450, 241550],
      ["Payroll – Acme Corp", "past_activity", "credit", 250000, 250000],
    ]);
    const account = await accountOf();
    expect(account).toMatchObject({ balanceCents: 246650, openedOn: ago(90), lastEffectiveDate: today, buildingHistory: true });
    // Debit-normal, like every GL account: what the members got from it.
    expect(await glBalance(GlCode.PastActivity)).toBe(246650);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
    expect(await AuditLog.countDocuments({ action: AuditAction.PastActivityPosted })).toBe(4);
  });

  it("no limit on an entry (owner, 2026-12-26): past the old $100,000.00, in and out; only the technical ceiling refuses", async () => {
    expect((await addPastActivity(manager, publicId, entry({ amountCents: 500_000_000 }))).status).toBe(201);
    expect((await addPastActivity(manager, publicId, entry({ direction: "debit", amountCents: 200_000_000 }))).status).toBe(201);
    expect((await accountOf()).balanceCents).toBe(300_000_000);
    expect((await addPastActivity(manager, publicId, entry({ amountCents: NO_LIMIT_CENTS + 1 }))).status).toBe(400);
    expect((await accountOf()).balanceCents).toBe(300_000_000);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("two members at different dates: PAST_ACTIVITY_SIM takes its entries in any date order", async () => {
    expect((await addPastActivity(manager, publicId, entry({ date: ago(10) }))).status).toBe(201);
    const other = await createPayer("Riley", "Example", { checking: 0, savings: 0 });
    const otherId = await publicIdOf(other.id);
    expect((await addPastActivity(manager, otherId, { ...entry(), accountId: other.checking.publicId, date: ago(200) })).status).toBe(201);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("refuses a date before the account's latest entry, a future date and a debit over the available balance", async () => {
    await addPastActivity(manager, publicId, entry({ date: ago(30) }));
    const early = await addPastActivity(manager, publicId, entry({ date: ago(31) }));
    expect([early.status, early.reason, early.data!.field, early.data!.earliestDate]).toEqual([422, "date_too_early", "date", ago(30)]);
    const future = await addPastActivity(manager, publicId, entry({ date: calendarDate.addDays(today, 1) }));
    expect([future.status, future.reason]).toEqual([422, "date_in_future"]);
    const tooFar = await addPastActivity(manager, publicId, entry({ accountId: who.savings.publicId, date: ago(731) }));
    expect([tooFar.status, tooFar.reason]).toEqual([422, "date_too_early"]);
    const over = await addPastActivity(manager, publicId, entry({ direction: "debit", amountCents: 250001, date: ago(20) }));
    expect([over.status, over.reason, over.data!.field]).toEqual([422, "insufficient_funds", "amountCents"]);
    const bad = await addPastActivity(manager, publicId, entry({ description: "<b>hi</b>" }));
    expect(bad.status).toBe(400);
    expect((await accountOf()).balanceCents).toBe(250000);
    expect(await AuditLog.countDocuments({ action: AuditAction.PastActivityRefused })).toBe(5);
  });

  it("the same key adds one entry; a different entry with it is refused", async () => {
    const key = randomUUID();
    const [a, b] = [await addPastActivity(manager, publicId, entry(), { key }), await addPastActivity(manager, publicId, entry(), { key })];
    expect([a.status, b.status, b.data!.entry.reference]).toEqual([201, 201, a.data!.entry.reference]);
    expect((await addPastActivity(manager, publicId, entry({ amountCents: 1 }), { key })).reason).toBe("key_mismatch");
    expect((await accountOf()).balanceCents).toBe(250000);
  });

  it("only Managers; another member's account or a certificate is not found", async () => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    expect((await pastActivityForm(teller, publicId)).status).toBe(403);
    expect((await addPastActivity(teller, publicId, entry())).status).toBe(403);
    const other = await createPayer("Riley", "Example", { checking: 0, savings: 0 });
    expect((await addPastActivity(manager, publicId, entry({ accountId: other.checking.publicId }))).status).toBe(404);
  });
});

describe("the jobs while history is being added, and after", () => {
  it("interest and the monthly fee wait until the Manager finishes, then catch up from the opening", async () => {
    await addPastActivity(manager, publicId, entry({ accountId: who.savings.publicId, date: ago(70) }));
    await addPastActivity(manager, publicId, entry({ date: ago(70) }));
    await runJobs([JobName.InterestAccrual, JobName.InterestPosting, JobName.MonthlyFee]);
    const waiting = (await Account.findById(who.savings.id).lean())!;
    expect([waiting.closedThrough, waiting.buildingHistory]).toEqual([null, true]);

    for (const accountId of [who.savings.publicId, who.checking.publicId]) {
      const done = await finishPastActivity(manager, publicId, { accountId });
      expect([done.status, done.data!.changed, done.data!.account.buildingHistory]).toEqual([200, true, false]);
    }
    expect((await finishPastActivity(manager, publicId, { accountId: who.savings.publicId })).data!.changed).toBe(false);
    await runJobs([JobName.InterestAccrual, JobName.InterestPosting, JobName.MonthlyFee]);
    const caughtUp = (await Account.findById(who.savings.id).lean())!;
    expect(caughtUp.closedThrough).toBe(ago(1));
    expect((await ledgerVerifier.run()).problems).toEqual([]);

    // The days the jobs closed can't take an entry any more.
    const late = await addPastActivity(manager, publicId, entry({ accountId: who.savings.publicId, date: ago(1) }));
    expect([late.status, late.data!.earliestDate]).toEqual([422, today]);
  });
});
