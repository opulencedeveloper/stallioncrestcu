import { beforeEach, describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AuditAction, AuditTargetType } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import { clock } from "@/lib/server/clock/service";
import Hold from "@/lib/server/hold/entity";
import { JobName } from "@/lib/server/job/enum";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { NotificationKind } from "@/lib/server/notification/enum";
import Notification from "@/lib/server/notification/entity";
import { statementService } from "@/lib/server/statement/service";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { cancel, clearing, CLOSED, detailsOf, goTo, IN, link, money, NO_ACCOUNT, NO_MONEY, OUT, plainMonday, runJobs, runThrough, stored, submit, TRANSFER_JOBS, unlink, WORKS } from "../../support/external";
import { accountsOf } from "../../support/ledger";
import { emailsTo } from "../../support/members";
import { createPayer, rowsOf, setBalance, type Payer } from "../../support/transfers";

const CENTS = 100_00;
let who: Payer;
let monday: string;
const day = (count: number) => calendarDate.addDays(monday, count);

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample"); // checking $1,000.00, savings $2,000.00
  monday = plainMonday();
  await goTo(monday);
});

const journalsOf = async (reference: string) => {
  const { journalIds } = await stored(reference);
  return Promise.all(
    journalIds.map(async (id) => {
      const journal = (await Journal.findById(id).lean())!;
      const entries = await LedgerEntry.find({ journalId: id }).lean();
      const names = await Promise.all(entries.map(async (entry) => ({ entry, account: (await Account.findById(entry.accountId).lean())! })));
      return {
        type: journal.type,
        date: journal.effectiveDate,
        initiator: journal.initiator,
        entries: Object.fromEntries(names.map(({ entry, account }) => [entry.side, [account.glCode ?? account.type, entry.amountCents]])),
        texts: names.map(({ entry }) => entry.description).filter(Boolean),
      };
    }),
  );
};
const holdOf = async (reference: string) => {
  const { holdId } = await stored(reference);
  return holdId ? (await Hold.findById(holdId).lean())! : null;
};
const job = (id: string) => ({ type: "job", id });

describe("E4: to another bank (MOV-007, D50)", () => {
  it("pending, processing, posted: every balance, hold, journal and date", async () => {
    const { linked } = await link(who);
    const sent = await submit(who, OUT, linked.id, CENTS);
    expect([sent.status, sent.body.description]).toEqual([201, "The transfer is pending. The amount is on hold until it leaves."]);
    const { reference } = sent.transfer;
    expect(sent.transfer).toEqual({
      reference: expect.stringMatching(/^[A-Z2-9]{12}$/),
      kind: "external_out",
      status: "pending",
      amountCents: CENTS,
      overdraftCents: 0,
      effectiveDate: monday,
      from: { id: who.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      to: null,
      recipientName: null,
      note: null,
      external: {
        bankName: "Larkmoor Bank",
        accountName: "Everyday Checking",
        maskedNumber: "••••4021",
        businessDate: monday,
        settlesOn: day(1),
        returnsOn: day(2),
        availableOn: null,
        delay: null,
        cutoffAt: businessCalendar.cutoff(monday).toISOString(),
        canCancel: true,
        onHoldCents: CENTS,
        returnCode: null,
        failure: null,
        steps: [{ status: "pending", date: monday }],
        finishedOn: null,
      },
      payee: null,
      schedule: null,
    });

    // Submit: on hold, nothing posted.
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: CENTS, availableCents: 900_00 });
    expect(await holdOf(reference)).toMatchObject({ reason: "ach_pending", status: "active", amountCents: CENTS, releaseOn: monday, endedAt: null });
    expect(await journalsOf(reference)).toEqual([]);

    // Not a second before the cut-off.
    await goTo(monday, 15, 59);
    expect(await runJobs()).toEqual(TRANSFER_JOBS.map((name) => ({ job: name, status: "done", done: 0, failed: 0 })));
    await goTo(monday, 16);
    expect((await runJobs())[1]).toEqual({ job: "ach-cutoff", status: "done", done: 1, failed: 0 });
    expect((await detailsOf(who, reference)).status).toBe("processing");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 900_00, holdsCents: 0, availableCents: 900_00 });
    expect(await holdOf(reference)).toMatchObject({ status: "consumed", endedBy: job("ach-cutoff") });
    expect(await journalsOf(reference)).toEqual([
      { type: "ach_out", date: monday, initiator: job("ach-cutoff"), entries: { debit: ["checking", CENTS], credit: ["ACH_CLEARING", CENTS] }, texts: ["To Larkmoor Bank Everyday Checking ••••4021"] },
    ]);
    expect(await clearing()).toEqual({ ach: -CENTS, outside: 0 });
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ reference, type: "ach_out", memo: "To Larkmoor Bank Everyday Checking ••••4021", direction: "debit", amountCents: CENTS, balanceAfterCents: 900_00 });

    // The next business day, from its first minute.
    await goTo(monday, 23, 59);
    await runJobs();
    expect((await stored(reference)).status).toBe("processing");
    await goTo(day(1), 0, 1);
    await runJobs();
    expect((await stored(reference)).status).toBe("posted");
    expect((await journalsOf(reference))[1]).toEqual({ type: "ach_settlement", date: day(1), initiator: job("ach-settlement"), entries: { debit: ["ACH_CLEARING", CENTS], credit: ["EXTERNAL_SETTLEMENT_SIM", CENTS] }, texts: [] });
    expect(await clearing()).toEqual({ ach: 0, outside: -CENTS });
    expect((await stored(reference)).completedAt).toBeNull();

    // The day on which it could come back is over: finished, no new state.
    await runThrough(reference, "returned");
    const after = await stored(reference);
    expect([after.status, after.history!.map(({ status }) => status), after.completedAt !== null]).toEqual(["posted", ["pending", "processing", "posted"], true]);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 900_00, holdsCents: 0, availableCents: 900_00 });
    // Phase 5A (D55): "posted" is told once, in the app only, linked to the transfer, with its journal.
    const told = await Notification.find({ kind: /transfer/ }).lean();
    expect(told.map(({ kind, link, email }) => ({ kind, link, email }))).toEqual([{ kind: "transfer_posted", link: { type: "transfer", id: reference }, email: undefined }]);
    expect(told[0].journalId).not.toBeNull();
  });

  it.each([
    ["no account that takes money there (R03)", NO_ACCOUNT, "R03", "the other bank found no account there that takes money"],
    ["a closed account (R02)", CLOSED, "R02", "the account there is closed"],
  ])("returned: %s. The full amount comes back, with an alert and an email", async (_, sample, code, reason) => {
    const { linked } = await link(who, sample);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    const { reference } = transfer;
    expect(JSON.stringify(transfer)).not.toContain(code);
    await runThrough(reference, "settled");
    // Nothing says yet what will happen.
    expect(JSON.stringify(await detailsOf(who, reference))).not.toContain(code);
    await runThrough(reference, "returned");

    expect(await detailsOf(who, reference)).toMatchObject({
      status: "returned",
      external: { returnCode: code, finishedOn: day(2), canCancel: false, onHoldCents: 0, steps: [{ status: "pending", date: monday }, { status: "processing", date: monday }, { status: "posted", date: day(1) }, { status: "returned", date: day(2) }] },
    });
    expect((await journalsOf(reference))[2]).toMatchObject({ type: "ach_return", date: day(2), entries: { debit: ["EXTERNAL_SETTLEMENT_SIM", CENTS], credit: ["checking", CENTS] } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await clearing()).toEqual({ ach: 0, outside: 0 });
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ type: "ach_return", direction: "credit", memo: expect.stringContaining(`Returned: to ${transfer.external!.bankName}`) });

    const [alert] = await Notification.find({ kind: NotificationKind.TransferReturned }).lean();
    expect(alert.title).toBe("Transfer to another bank was returned");
    expect(alert.body).toContain(reason);
    expect(alert.body).toContain(`The $100.00 is back in checking`);
    expect(alert.body).toContain(reference);
    const emails = (await emailsTo(who.email)).filter(({ subject }) => subject?.includes("returned"));
    expect(emails).toHaveLength(1);
    expect(emails[0].text).toContain(reason);
    expect(emails[0].text!.endsWith("Student project. Not a real financial institution.")).toBe(true);
    // Once: another run sends nothing more.
    await runJobs();
    expect((await emailsTo(who.email)).filter(({ subject }) => subject?.includes("returned"))).toHaveLength(1);
  });

  it("R01 can't happen when money is sent", async () => {
    const { linked } = await link(who, NO_MONEY);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    await runThrough(transfer.reference, "available");
    expect((await stored(transfer.reference)).status).toBe("posted");
  });

  it("cancelled: the hold ends, no journal, and everything is as before", async () => {
    const { linked } = await link(who);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    const answer = await cancel(who, transfer.reference);
    expect([answer.status, answer.body.description]).toEqual([200, "The transfer is cancelled. No money moved."]);
    expect(answer.transfer).toMatchObject({ status: "cancelled", external: { canCancel: false, onHoldCents: 0, steps: [{ status: "pending" }, { status: "cancelled" }], finishedOn: monday } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await holdOf(transfer.reference)).toMatchObject({ status: "released", endedBy: { type: "member", id: who.id } });
    expect(await journalsOf(transfer.reference)).toEqual([]);
    await goTo(monday, 16);
    expect((await runJobs())[1].done).toBe(0);
    expect((await stored(transfer.reference)).status).toBe("cancelled");
  });

  it.each(["frozen", "closed"])("failed: the account is %s at the cut-off. The hold ends, nothing is posted, alert and email", async (status) => {
    const { linked } = await link(who);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status } });
    await runThrough(transfer.reference, "cutoff");
    expect(await detailsOf(who, transfer.reference)).toMatchObject({ status: "failed", external: { failure: "account_not_open", returnCode: null, finishedOn: monday } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await journalsOf(transfer.reference)).toEqual([]);
    expect((await Notification.findOne({ kind: NotificationKind.TransferFailed }).lean())!.body).toContain("No money moved");
    expect((await emailsTo(who.email)).some(({ subject }) => subject?.includes("didn't start"))).toBe(true);
  });

  it("from savings too, and overdraft protection never helps", async () => {
    const { linked } = await link(who);
    const fromSavings = await submit(who, OUT, linked.id, 2_000_00, { from: who.savings.publicId });
    expect(fromSavings.status).toBe(201);
    expect((await money(who.savings.id)).availableCents).toBe(0);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { overdraftProtection: true } });
    await setBalance(who.savings.id, 3_000_00);
    const refused = await submit(who, OUT, linked.id, 1_000_01);
    expect([refused.status, refused.refused, refused.body.description]).toEqual([422, { reason: "insufficient_funds", field: "amountCents", availableCents: 1_000_00 }, "You have $1,000.00 available in this account. Nothing moved."]);
  });
});

describe("E4b: from another bank (MOV-007, D50)", () => {
  it("pending, processing on hold, posted, and available on the second business day after", async () => {
    const { linked } = await link(who);
    const { status, transfer } = await submit(who, IN, linked.id, CENTS);
    const { reference } = transfer;
    expect(status).toBe(201);
    expect(transfer).toMatchObject({ kind: "external_in", from: null, to: { type: "checking" }, external: { onHoldCents: 0, availableOn: day(3) } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await holdOf(reference)).toBeNull();

    await runThrough(reference, "cutoff");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_100_00, holdsCents: CENTS, availableCents: 1_000_00 });
    expect(await holdOf(reference)).toMatchObject({ status: "active", reason: "ach_pending", releaseOn: day(3), placedBy: job("ach-cutoff") });
    expect(await journalsOf(reference)).toEqual([
      { type: "ach_in", date: monday, initiator: job("ach-cutoff"), entries: { debit: ["ACH_CLEARING", CENTS], credit: ["checking", CENTS] }, texts: ["From Larkmoor Bank Everyday Checking ••••4021"] },
    ]);
    expect(await clearing()).toEqual({ ach: CENTS, outside: 0 });

    await runThrough(reference, "settled");
    expect((await journalsOf(reference))[1]).toMatchObject({ type: "ach_settlement", date: day(1), entries: { debit: ["EXTERNAL_SETTLEMENT_SIM", CENTS], credit: ["ACH_CLEARING", CENTS] } });
    expect(await clearing()).toEqual({ ach: 0, outside: CENTS });

    await runThrough(reference, "returned");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_100_00, holdsCents: CENTS, availableCents: 1_000_00 });
    await runThrough(reference, "available");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_100_00, holdsCents: 0, availableCents: 1_100_00 });
    expect(await holdOf(reference)).toMatchObject({ status: "released", endedBy: job("hold-release") });
    expect(await detailsOf(who, reference)).toMatchObject({ status: "posted", external: { finishedOn: day(3), onHoldCents: 0 } });
  });

  it.each([
    ["not enough money there (R01)", NO_MONEY, "R01", "there wasn't enough money in the account there"],
    ["a closed account (R02)", CLOSED, "R02", "the account there is closed"],
  ])("returned: %s, after the rest of the account was spent. Never below zero", async (_, sample, code, reason) => {
    const { linked } = await link(who, sample);
    const works = (await link(who)).linked;
    const { transfer } = await submit(who, IN, linked.id, CENTS);
    await runThrough(transfer.reference, "cutoff");
    // Everything that is available goes out.
    expect((await submit(who, OUT, works.id, 1_000_01)).refused.reason).toBe("insufficient_funds");
    const spent = await submit(who, OUT, works.id, 1_000_00);
    expect(spent.status).toBe(201);
    await runThrough(transfer.reference, "returned");
    await runThrough(spent.transfer.reference, "cutoff");
    expect(await detailsOf(who, transfer.reference)).toMatchObject({ status: "returned", external: { returnCode: code } });
    expect((await journalsOf(transfer.reference))[2]).toMatchObject({ type: "ach_return", entries: { debit: ["checking", CENTS], credit: ["EXTERNAL_SETTLEMENT_SIM", CENTS] } });
    expect(await holdOf(transfer.reference)).toMatchObject({ status: "consumed", endedBy: job("ach-returns") });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 0, holdsCents: 0, availableCents: 0 });
    expect((await Notification.findOne({ kind: NotificationKind.TransferReturned }).lean())!.body).toContain(reason);
  });

  it("R03 is only for money sent: that account can be brought from", async () => {
    const { linked } = await link(who, NO_ACCOUNT);
    const { transfer } = await submit(who, IN, linked.id, CENTS);
    await runThrough(transfer.reference, "available");
    expect((await stored(transfer.reference)).status).toBe("posted");
  });

  it("cancelled and failed: nothing ever changed", async () => {
    const { linked } = await link(who);
    const [one, two] = [await submit(who, IN, linked.id, CENTS), await submit(who, IN, linked.id, 200_00)];
    expect((await cancel(who, one.transfer.reference)).status).toBe(200);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "frozen" } });
    await runThrough(two.transfer.reference, "cutoff");
    expect([(await stored(one.transfer.reference)).status, (await stored(two.transfer.reference)).status]).toEqual(["cancelled", "failed"]);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await Hold.countDocuments()).toBe(0);
  });
});

describe("dates (MOV-009)", () => {
  it("after the cut-off it starts on the next business day, and says so", async () => {
    const { linked } = await link(who);
    await goTo(monday, 16);
    const late = await submit(who, OUT, linked.id, CENTS);
    expect(late.transfer.external).toMatchObject({ businessDate: day(1), settlesOn: day(2), delay: "after_cutoff", steps: [{ status: "pending", date: monday }] });
    await runJobs();
    expect((await stored(late.transfer.reference)).status).toBe("pending");
    await runThrough(late.transfer.reference, "settled");
    expect((await detailsOf(who, late.transfer.reference)).external!.steps).toEqual([{ status: "pending", date: monday }, { status: "processing", date: day(1) }, { status: "posted", date: day(2) }]);
  });

  it("on a weekend it starts on Monday, and can be cancelled until Monday 4:00 PM", async () => {
    const { linked } = await link(who);
    await goTo(day(5), 12);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    expect(transfer.external).toMatchObject({ businessDate: day(7), settlesOn: day(8), delay: "not_business_day", canCancel: true });
    await goTo(day(7), 15, 59);
    expect((await cancel(who, transfer.reference)).status).toBe(200);
  });

  it("nothing ran for a week: one run brings everything up to date, dated the day it ran", async () => {
    const { linked } = await link(who);
    const bad = (await link(who, CLOSED)).linked;
    const [out, incoming, returned] = [await submit(who, OUT, linked.id, CENTS), await submit(who, IN, linked.id, 200_00), await submit(who, OUT, bad.id, 300_00)];
    const before = await statementService.list(who.checking);
    const today = day(8);
    await goTo(today, 9);
    expect((await runJobs()).map(({ job: name, done }) => [name, done])).toEqual([["schedules", 0], ["ach-cutoff", 3], ["ach-settlement", 3], ["ach-returns", 2], ["hold-release", 1]]);
    for (const [{ transfer }, status, count] of [[out, "posted", 2], [incoming, "posted", 2], [returned, "returned", 3]] as const) {
      const record = await stored(transfer.reference);
      expect([record.status, record.completedAt !== null]).toEqual([status, true]);
      const journals = await journalsOf(transfer.reference);
      expect(journals.map(({ date }) => date)).toEqual(Array(count).fill(today));
    }
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_100_00, holdsCents: 0, availableCents: 1_100_00 });
    expect((await statementService.list(who.checking)).slice(0, before.length)).toEqual(before);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("each job alone, in the wrong order and late: a hold waits for a return that is still to come", async () => {
    const { linked } = await link(who, NO_MONEY);
    const { transfer } = await submit(who, IN, linked.id, CENTS);
    await goTo(day(9));
    for (const name of [JobName.HoldRelease, JobName.AchReturns, JobName.AchSettlement, JobName.AchCutoff, JobName.HoldRelease, JobName.AchReturns, JobName.AchSettlement, JobName.HoldRelease]) {
      await runJobs([name]);
      expect((await money(who.checking.id)).availableCents).toBe(1_000_00);
    }
    expect((await stored(transfer.reference)).status).toBe("posted");
    await runJobs([JobName.AchReturns]);
    expect((await stored(transfer.reference)).status).toBe("returned");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
  });

  it("a return into an account that isn't open is reported and tried again", async () => {
    const { linked } = await link(who, CLOSED);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    await runThrough(transfer.reference, "settled");
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "frozen" } });
    await goTo(day(2));
    expect((await runJobs())[3]).toEqual({ job: "ach-returns", status: "partly_failed", done: 0, failed: 1 });
    expect((await stored(transfer.reference)).status).toBe("posted");
    expect(await Notification.countDocuments({ kind: NotificationKind.TransferReturned })).toBe(0);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "open" } });
    expect((await runJobs())[3]).toEqual({ job: "ach-returns", status: "done", done: 1, failed: 0 });
    expect((await money(who.checking.id)).availableCents).toBe(1_000_00);
  });
});

describe("what is kept", () => {
  it("every state with its time and who made it, and an audit record for each", async () => {
    const { linked } = await link(who, CLOSED);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    await runThrough(transfer.reference, "returned");
    const { _id, history } = await stored(transfer.reference);
    expect(history!.map(({ status, by }) => [status, by.type, by.id])).toEqual([
      ["pending", "member", who.id],
      ["processing", "job", "ach-cutoff"],
      ["posted", "job", "ach-settlement"],
      ["returned", "job", "ach-returns"],
    ]);
    for (const { at: moment } of history!) expect(moment.getTime()).toBeLessThanOrEqual(clock.now().getTime());
    const audits = await AuditLog.find({ "target.id": String(_id), "target.type": AuditTargetType.Transfer }).sort({ seq: 1 }).lean();
    expect(audits.map(({ action, actor, reason }) => [action, actor.type, reason ?? null])).toEqual([
      [AuditAction.ExternalTransferPending, "member", null],
      [AuditAction.ExternalTransferProcessing, "job", null],
      [AuditAction.ExternalTransferPosted, "job", null],
      [AuditAction.ExternalTransferReturned, "job", "R02"],
    ]);
    expect(audits[0].details).toEqual({ kind: "external_out", reference: transfer.reference, amountCents: CENTS });
  });

  it("a linked account can be removed only when its transfers are finished; they keep its name", async () => {
    const { linked } = await link(who, WORKS);
    const { transfer } = await submit(who, OUT, linked.id, CENTS);
    expect((await unlink(who, linked.id)).status).toBe(409);
    await runThrough(transfer.reference, "settled");
    expect((await unlink(who, linked.id)).status).toBe(409);
    await runThrough(transfer.reference, "returned");
    expect((await unlink(who, linked.id)).status).toBe(200);
    expect((await detailsOf(who, transfer.reference)).external!.bankName).toBe("Larkmoor Bank");
    expect(await accountsOf(who.id)).toMatchObject({ checking: { balanceCents: 900_00 } });
  });
});
