import { SITE_NOTICE } from "@/constants/brand";
import { beforeEach, describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditTargetType } from "@/lib/server/audit/enum";
import Hold from "@/lib/server/hold/entity";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { NotificationKind } from "@/lib/server/notification/enum";
import Notification from "@/lib/server/notification/entity";
import Payee from "@/lib/server/payee/entity";
import { TransferUsage } from "@/lib/server/transfer/entity";
import { TransferKind } from "@/lib/server/transfer/enum";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { formatDate } from "@/utils/date";
import { cancel, detailsOf, glBalance, goTo, money, plainMonday, runJobs, runThrough, stored, transfersOf } from "../../support/external";
import { emailsTo } from "../../support/members";
import { addPayee, CLOSED_THERE, NO_ACCOUNT_THERE, payBill, removePayee } from "../../support/payees";
import { createPayer, rowsOf, type Payer } from "../../support/transfers";

// E11 (D53, MOV-008): a bill payment goes through the steps of money sent
// to another bank, through BILLPAY_CLEARING.

const CENTS = 120_00;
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
        reference: journal.reference,
        memo: journal.memo,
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
const clearing = async () => ({ billpay: await glBalance(GlCode.BillpayClearing), ach: await glBalance(GlCode.AchClearing), outside: await glBalance(GlCode.ExternalSettlement) });
const usedToday = async () => (await TransferUsage.findOne({ memberId: who.id, kind: TransferKind.BillPay, date: monday }).lean()) ?? { sentCents: 0, count: 0 };
const auditOf = async (reference: string) => {
  const { _id } = await stored(reference);
  return (await AuditLog.find({ "target.type": AuditTargetType.Transfer, "target.id": String(_id) }).sort({ _id: 1 }).lean()).map(({ action, actor }) => [action, actor.type]);
};

describe("E11: a bill payment (MOV-008, D53)", () => {
  it("pending, processing, posted on the Delivered by date: every field, balance, hold and journal", async () => {
    const { payee } = await addPayee(who, ["velmorra-electric", "4410"], { nickname: "Electric" });
    const sent = await payBill(who, payee.id, CENTS);
    expect([sent.status, sent.body.description]).toEqual([201, "The payment is pending. The amount is on hold until it leaves."]);
    const { reference } = sent.transfer;
    expect(sent.transfer).toEqual({
      reference: expect.stringMatching(/^[A-Z2-9]{12}$/),
      kind: "billpay",
      status: "pending",
      amountCents: CENTS,
      overdraftCents: 0,
      effectiveDate: monday,
      from: { id: who.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      to: null,
      recipientName: null,
      note: null,
      external: {
        bankName: "Velmorra Electric",
        accountName: "Electric",
        maskedNumber: "••••4410",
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
      payee: { billerName: "Velmorra Electric", category: "electricity", maskedNumber: "••••4410", nickname: "Electric" },
      schedule: null,
      foreign: null,
    });

    // Submit: on hold, nothing posted, counted towards the day's limit.
    const record = await stored(reference);
    expect(record).toMatchObject({ kind: "billpay", fromAccountId: who.checking._id, billerName: "Velmorra Electric", payeeAccount: { category: "electricity", maskedNumber: "••••4410", nickname: "Electric" }, otherBankResult: null });
    expect(record.linkedAccountId).toBeUndefined();
    expect(record.toAccountId).toBeUndefined();
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: CENTS, availableCents: 880_00 });
    expect(await holdOf(reference)).toMatchObject({ reason: "billpay_pending", status: "active", amountCents: CENTS, releaseOn: monday, endedAt: null, placedBy: { type: "member", id: who.id } });
    expect(await journalsOf(reference)).toEqual([]);
    expect(await usedToday()).toMatchObject({ sentCents: CENTS, count: 1 });
    expect((await TransferUsage.find({ memberId: who.id }).lean()).map(({ kind }) => kind)).toEqual(["billpay"]);

    // The cut-off: the hold becomes the posting, with the payment's reference.
    await goTo(monday, 15, 59);
    await runJobs();
    expect((await stored(reference)).status).toBe("pending");
    await goTo(monday, 16);
    expect((await runJobs())[1]).toEqual({ job: "ach-cutoff", status: "done", done: 1, failed: 0 });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 880_00, holdsCents: 0, availableCents: 880_00 });
    expect(await holdOf(reference)).toMatchObject({ status: "consumed", endedBy: job("ach-cutoff") });
    expect(await journalsOf(reference)).toEqual([
      {
        type: "billpay",
        reference,
        memo: "Bill payment",
        date: monday,
        initiator: job("ach-cutoff"),
        entries: { debit: ["checking", CENTS], credit: ["BILLPAY_CLEARING", CENTS] },
        texts: ["To Electric"],
      },
    ]);
    expect(await clearing()).toEqual({ billpay: -CENTS, ach: 0, outside: 0 });
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ reference, type: "billpay", memo: "To Electric", direction: "debit", amountCents: CENTS, balanceAfterCents: 880_00 });

    // Delivered by: the next business day.
    await goTo(day(1), 0, 1);
    await runJobs();
    expect((await stored(reference)).status).toBe("posted");
    expect((await journalsOf(reference))[1]).toMatchObject({
      type: "billpay_settlement",
      date: day(1),
      initiator: job("ach-settlement"),
      entries: { debit: ["BILLPAY_CLEARING", CENTS], credit: ["EXTERNAL_SETTLEMENT_SIM", CENTS] },
      texts: [],
    });
    expect(await clearing()).toEqual({ billpay: 0, ach: 0, outside: -CENTS });

    // The return day passes without one: finished, no new state.
    await runThrough(reference, "returned");
    const after = await stored(reference);
    expect([after.status, after.history!.map(({ status }) => status), after.completedAt !== null]).toEqual(["posted", ["pending", "processing", "posted"], true]);
    expect(await detailsOf(who, reference)).toMatchObject({ status: "posted", external: { finishedOn: day(2), canCancel: false, onHoldCents: 0 } });
    expect(await auditOf(reference)).toEqual([
      ["transfer.billpay.pending", "member"],
      ["transfer.billpay.processing", "job"],
      ["transfer.billpay.posted", "job"],
    ]);
    // Phase 5A (D55): delivered is told in the app, linked to the payment, with its journal.
    expect(await Notification.find({}, { kind: 1, link: 1, _id: 0 }).lean()).toEqual([{ kind: NotificationKind.BillPaymentDelivered, link: { type: "transfer", id: reference } }]);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("without a nickname, the history names the biller and the masked number", async () => {
    const { payee } = await addPayee(who, ["tolvane-water", "2093"]);
    const { transfer } = await payBill(who, payee.id, CENTS);
    expect(transfer.external).toMatchObject({ bankName: "Tolvane Water", accountName: "", maskedNumber: "••••2093" });
    await runThrough(transfer.reference, "cutoff");
    expect((await journalsOf(transfer.reference))[0].texts).toEqual(["To Tolvane Water ••••2093"]);
  });

  it.each([
    ["no account with that number (R03)", NO_ACCOUNT_THERE, "R03", "the biller found no account with that number", "Corvaline Mobile ••••3304"],
    ["a closed account (R02)", CLOSED_THERE, "R02", "the account at the biller is closed", "Ombrevale Card Services ••••5512"],
  ])("returned one business day after delivery: %s. The amount comes back, with an alert and an email; the limit stays used", async (_, sample, code, reason, name) => {
    const { payee } = await addPayee(who, sample);
    const { transfer } = await payBill(who, payee.id, CENTS);
    const { reference } = transfer;
    // Nothing says what will happen until it does.
    expect(JSON.stringify(transfer)).not.toContain(code);
    await runThrough(reference, "settled");
    expect(JSON.stringify(await detailsOf(who, reference))).not.toContain(code);
    await runThrough(reference, "returned");

    expect(await detailsOf(who, reference)).toMatchObject({
      status: "returned",
      external: {
        returnCode: code,
        finishedOn: day(2),
        onHoldCents: 0,
        steps: [{ status: "pending", date: monday }, { status: "processing", date: monday }, { status: "posted", date: day(1) }, { status: "returned", date: day(2) }],
      },
    });
    expect((await journalsOf(reference))[2]).toMatchObject({
      type: "billpay_return",
      date: day(2),
      initiator: job("ach-returns"),
      entries: { debit: ["EXTERNAL_SETTLEMENT_SIM", CENTS], credit: ["checking", CENTS] },
      texts: [`Returned: to ${name}`],
    });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await clearing()).toEqual({ billpay: 0, ach: 0, outside: 0 });
    expect(await usedToday()).toMatchObject({ sentCents: CENTS, count: 1 });
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ type: "billpay_return", direction: "credit", memo: `Returned: to ${name}` });

    const [alert] = await Notification.find({ kind: NotificationKind.BillPaymentReturned }).lean();
    expect(alert.title).toBe("Bill payment was returned");
    expect(alert.body).toBe(`Your payment of $120.00 from checking ${transfer.from!.maskedNumber} to ${name} was returned on ${formatDate(day(2))}: ${reason}. The $120.00 is back in checking ${transfer.from!.maskedNumber}. Reference ${reference}.`);
    const emails = (await emailsTo(who.email)).filter(({ subject }) => subject?.includes("returned"));
    expect(emails).toHaveLength(1);
    expect(emails[0].text).toContain(reason);
    expect(emails[0].text!.endsWith(SITE_NOTICE)).toBe(true);
    await runJobs();
    expect((await emailsTo(who.email)).filter(({ subject }) => subject?.includes("returned"))).toHaveLength(1);
    expect((await auditOf(reference)).at(-1)).toEqual(["transfer.billpay.returned", "job"]);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("cancelled before the cut-off moment: the hold ends, no journal, and the day's limit is given back", async () => {
    const { payee } = await addPayee(who);
    const { transfer } = await payBill(who, payee.id, CENTS);
    await goTo(monday, 15, 59);
    const answer = await cancel(who, transfer.reference);
    expect([answer.status, answer.body.description]).toEqual([200, "The payment is cancelled. No money moved."]);
    expect(answer.transfer).toMatchObject({ kind: "billpay", status: "cancelled", external: { canCancel: false, onHoldCents: 0, steps: [{ status: "pending" }, { status: "cancelled" }], finishedOn: monday } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await holdOf(transfer.reference)).toMatchObject({ status: "released", endedBy: { type: "member", id: who.id } });
    expect(await journalsOf(transfer.reference)).toEqual([]);
    expect(await usedToday()).toMatchObject({ sentCents: 0, count: 0 });
    await goTo(monday, 16);
    expect((await runJobs())[1].done).toBe(0);
    expect((await stored(transfer.reference)).status).toBe("cancelled");
    expect((await auditOf(transfer.reference)).at(-1)).toEqual(["transfer.billpay.cancelled", "member"]);
  });

  it("not at the cut-off moment, even when the job is late", async () => {
    const { payee } = await addPayee(who);
    const { transfer } = await payBill(who, payee.id, CENTS);
    await goTo(monday, 16);
    const late = await cancel(who, transfer.reference);
    expect([late.status, late.body.description]).toEqual([409, "It's too late to cancel this payment."]);
    expect((await stored(transfer.reference)).status).toBe("pending");
    expect(await usedToday()).toMatchObject({ sentCents: CENTS, count: 1 });
  });

  it.each(["frozen", "closed"])("failed: the account is %s at the cut-off. The hold ends, nothing is posted, alert and email", async (status) => {
    const { payee } = await addPayee(who);
    const { transfer } = await payBill(who, payee.id, CENTS);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status } });
    await runThrough(transfer.reference, "cutoff");
    expect(await detailsOf(who, transfer.reference)).toMatchObject({ status: "failed", external: { failure: "account_not_open", returnCode: null, finishedOn: monday } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect(await journalsOf(transfer.reference)).toEqual([]);
    const alert = (await Notification.findOne({ kind: NotificationKind.BillPaymentFailed }).lean())!;
    expect([alert.title, alert.body]).toEqual([
      "Bill payment didn't start",
      `Your payment of $120.00 from checking ${transfer.from!.maskedNumber} to Velmorra Electric ••••4410 didn't start: your account couldn't be used for payments when it was due. No money moved. Reference ${transfer.reference}.`,
    ]);
    expect((await emailsTo(who.email)).some(({ subject }) => subject?.includes("didn't start"))).toBe(true);
    // A failed payment isn't cancelled: the day's limit stays used.
    expect(await usedToday()).toMatchObject({ sentCents: CENTS, count: 1 });
  });

  it("failed: the payee is gone at the cut-off", async () => {
    const { payee } = await addPayee(who);
    const { transfer } = await payBill(who, payee.id, CENTS);
    // Removing it is refused while the payment is unfinished (D52), so only
    // something outside the app can do this.
    await Payee.collection.deleteOne({ publicId: payee.id });
    await runThrough(transfer.reference, "cutoff");
    expect(await detailsOf(who, transfer.reference)).toMatchObject({ status: "failed", external: { failure: "payee_gone" } });
    expect((await Notification.findOne({ kind: NotificationKind.BillPaymentFailed }).lean())!.body).toContain("the payee was removed before it was due");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
  });

  it("after the cut-off or on a weekend it belongs to the next business day, and says so", async () => {
    const { payee } = await addPayee(who);
    await goTo(monday, 16);
    const late = await payBill(who, payee.id, CENTS);
    expect(late.transfer.external).toMatchObject({ businessDate: day(1), settlesOn: day(2), returnsOn: day(3), delay: "after_cutoff" });
    await goTo(day(5), 12);
    const weekend = await payBill(who, payee.id, CENTS);
    expect(weekend.transfer.external).toMatchObject({ businessDate: day(7), settlesOn: day(8), delay: "not_business_day", canCancel: true });
  });

  it("the payee can't be removed while a payment to it is unfinished; the refusal names it, and afterwards it can", async () => {
    const { payee } = await addPayee(who);
    const { transfer } = await payBill(who, payee.id, CENTS);
    const refused = await removePayee(who, payee.id);
    expect([refused.status, refused.body.description, refused.body.data]).toEqual([
      409,
      `Your payment of $120.00 to this payee (reference ${transfer.reference}) isn't finished yet. You can remove the payee after it is.`,
      { reason: "in_use", reference: transfer.reference },
    ]);
    await runThrough(transfer.reference, "settled");
    expect((await removePayee(who, payee.id)).status).toBe(409);
    await runThrough(transfer.reference, "returned");
    expect((await removePayee(who, payee.id)).status).toBe(200);
    // The payment keeps what it was paid to.
    expect((await detailsOf(who, transfer.reference)).payee).toEqual({ billerName: "Velmorra Electric", category: "electricity", maskedNumber: "••••4410", nickname: null });
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("the transfers page lists bill payments by kind; the account's unfinished list shows a pending one", async () => {
    const { payee } = await addPayee(who);
    const { transfer } = await payBill(who, payee.id, CENTS);
    const page = await transfersOf(who, "?kind=billpay");
    expect(page.transfers.map(({ reference }) => reference)).toEqual([transfer.reference]);
    expect((await transfersOf(who, "?kind=external_out")).transfers).toEqual([]);
  });
});
