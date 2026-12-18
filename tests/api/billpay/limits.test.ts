import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import { billPaymentService } from "@/lib/server/bill-payment/service";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import Member from "@/lib/server/member/entity";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { TransferKind } from "@/lib/server/transfer/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { cancel, goTo, link, money, OUT, plainMonday, runThrough, scheduleFor, stored, submit } from "../../support/external";
import { addPayee, CLOSED_THERE, payBill, removePayee } from "../../support/payees";
import { createPayer, freshRateLimits, refusals, sendOwn, type Payer } from "../../support/transfers";

// D53: $5,000.00 a payment and $10,000.00 a New York day, apart from
// transfers with other banks; from checking only; checked again inside the
// transaction.

let who: Payer;
let payee: string;
let monday: string;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 50_000_00 });
  payee = (await addPayee(who)).payee.id;
  monday = plainMonday();
  await goTo(monday);
});

const used = async () => (await TransferUsage.findOne({ kind: TransferKind.BillPay }).lean()) ?? { sentCents: 0, count: 0 };

describe("limits (D53)", () => {
  it("$5,000.00 a payment, to the cent", async () => {
    const over = await payBill(who, payee, 5_000_01);
    expect([over.status, over.body.description]).toEqual([422, "You can pay up to $5,000.00 at a time. You have $10,000.00 left today."]);
    expect(over.refused).toEqual({ reason: "over_transfer_limit", field: "amountCents", limitCents: 5_000_00, leftTodayCents: 10_000_00 });
    expect((await payBill(who, payee, 5_000_00)).status).toBe(201);
  });

  it("$10,000.00 a New York day, to the cent, and again from midnight", async () => {
    for (const cents of [5_000_00, 4_999_99]) expect((await payBill(who, payee, cents)).status).toBe(201);
    const over = await payBill(who, payee, 2);
    expect([over.status, over.refused.reason, over.body.description]).toEqual([422, "over_daily_limit", "You can pay up to $10,000.00 in bills a day. You have $0.01 left today."]);
    expect((await payBill(who, payee, 1)).status).toBe(201);
    expect((await scheduleFor(who)).leftTodayCents.billpay).toBe(0);
    await goTo(monday, 23, 59);
    expect((await payBill(who, payee, 1)).refused.reason).toBe("over_daily_limit");
    await goTo(calendarDate.addDays(monday, 1), 0, 0);
    expect((await payBill(who, payee, 5_000_00)).status).toBe(201);
  });

  it("apart from transfers with other banks: both can use their full day", async () => {
    const linked = (await link(who)).linked.id;
    for (let i = 0; i < 2; i += 1) {
      expect((await payBill(who, payee, 5_000_00)).status).toBe(201);
      expect((await submit(who, OUT, linked, 5_000_00)).status).toBe(201);
    }
    expect((await TransferUsage.find().lean()).map(({ kind, sentCents }) => [kind, sentCents]).sort()).toEqual([["billpay", 10_000_00], ["external_out", 10_000_00]]);
    const left = (await scheduleFor(who)).leftTodayCents;
    expect([left.billpay, left.external_out, left.external_in]).toEqual([0, 0, 10_000_00]);
  });

  it("a cancelled payment gives its amount back to the day it was made, a returned one doesn't", async () => {
    const one = await payBill(who, payee, 5_000_00);
    expect((await payBill(who, payee, 5_000_00)).status).toBe(201);
    expect((await payBill(who, payee, 1)).status).toBe(422);
    expect((await cancel(who, one.transfer.reference)).status).toBe(200);
    expect(await used()).toMatchObject({ sentCents: 5_000_00, count: 1, date: monday });
    const closed = (await addPayee(who, CLOSED_THERE)).payee.id;
    const bad = await payBill(who, closed, 100_00);
    await runThrough(bad.transfer.reference, "returned");
    expect((await stored(bad.transfer.reference)).status).toBe("returned");
    expect(await used()).toMatchObject({ sentCents: 5_100_00, count: 2, date: monday });
  });

  it("parallel payments over the day's limit: exactly two fit", async () => {
    const answers = await Promise.all(Array.from({ length: 8 }, () => payBill(who, payee, 4_000_00)));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(2);
    expect(answers.filter(({ refused }) => refused?.reason === "over_daily_limit")).toHaveLength(6);
    expect(await used()).toMatchObject({ sentCents: 8_000_00, count: 2 });
  });
});

describe("refused, and nothing moves", () => {
  it("from checking only: savings is refused, and so is a linked account's id", async () => {
    const fromSavings = await payBill(who, payee, 100, { from: who.savings.publicId });
    expect([fromSavings.status, fromSavings.refused, fromSavings.body.description]).toEqual([422, { reason: "not_checking", field: "accountId" }, "Bills can be paid from checking only. Nothing moved."]);
    const linked = (await link(who)).linked.id;
    expect((await payBill(who, linked, 100)).status).toBe(404);
    expect(await Transfer.countDocuments()).toBe(0);
  });

  it("one cent more than is available; overdraft protection never helps", async () => {
    await sendOwn(who, 25_000_00);
    await sendOwn(who, 24_900_00);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { overdraftProtection: true } });
    const short = await payBill(who, payee, 100_01);
    expect(short.refused).toEqual({ reason: "insufficient_funds", field: "amountCents", availableCents: 100_00 });
    expect((await payBill(who, payee, 100_00)).status).toBe(201);
    expect((await sendOwn(who, 1)).refused.reason).toBe("insufficient_funds");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 100_00, availableCents: 0 });
  });

  it("a frozen account, a locked member, a removed payee, someone else's payee or account, and unknown ones", async () => {
    const other = await createPayer("Riley", "Example");
    const theirs = (await addPayee(other)).payee.id;
    expect((await payBill(who, theirs, 100)).status).toBe(404);
    expect((await payBill(who, payee, 100, { from: other.checking.publicId })).status).toBe(404);
    expect((await payBill(who, "unknown", 100)).status).toBe(404);
    expect((await payBill(other, payee, 100)).status).toBe(404);
    const gone = (await addPayee(who, ["tolvane-water", "2093"])).payee.id;
    expect((await removePayee(who, gone)).status).toBe(200);
    expect((await payBill(who, gone, 100)).status).toBe(404);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "frozen" } });
    const frozen = await payBill(who, payee, 100);
    expect([frozen.status, frozen.refused]).toEqual([422, { reason: "account_not_open", field: "accountId" }]);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "open" } });
    // The session ends with the member's status; the service checks again.
    await Member.collection.updateOne({ email: who.email }, { $set: { status: "locked" } });
    const context = { memberId: who.id, sessionId: "test", key: randomUUID() };
    const body = { accountId: who.checking.publicId!, payeeId: payee, amountCents: 100 };
    await expect(billPaymentService.submit(body, context, () => ({ status: 201, body: {} }))).rejects.toMatchObject({ reason: "member_not_active" });
    expect(await Transfer.countDocuments()).toBe(0);
  });

  it("each refusal leaves a reason in the audit log, and no names, numbers or payees", async () => {
    await payBill(who, payee, 5_000_01);
    await payBill(who, payee, "100");
    await payBill(who, payee, 100, { key: null });
    await payBill(who, payee, 100, { from: who.savings.publicId });
    expect(await refusals()).toEqual(["over_transfer_limit", "invalid_request", "invalid_idempotency_key", "not_checking"]);
    const records = await AuditLog.find({ action: AuditAction.TransferRefused }).sort({ seq: 1 }).lean();
    expect(records.map(({ details }) => details)).toEqual(Array(4).fill({ kind: "billpay" }));
    expect(JSON.stringify(records)).not.toContain(payee);
  });

  it("amounts that aren't whole cents above zero, missing fields and unknown ones", async () => {
    for (const cents of [0, -1, 0.5, "100", 1e21, null, undefined, [100]]) expect((await payBill(who, payee, cents)).status, String(cents)).toBe(400);
    await freshRateLimits();
    expect((await payBill(who, undefined, 100)).body.description).toBe("Choose who to pay");
    expect((await payBill(who, payee, 100, { body: { accountId: undefined } })).body.description).toBe("Choose the account to pay from");
    for (const extra of [{ billerName: "Anything" }, { accountNumber: "123456789" }, { routingNumber: "011000015" }, { kind: "billpay" }]) {
      expect((await payBill(who, payee, 100, { body: extra })).status, JSON.stringify(extra)).toBe(400);
    }
    expect(await Transfer.countDocuments()).toBe(0);
  });
});

describe("the same key again (LED-007, D39)", () => {
  it("the first answer, also after the payment went on; something else is refused", async () => {
    const key = randomUUID();
    const first = await payBill(who, payee, 100_00, { key });
    await runThrough(first.transfer.reference, "settled");
    const again = await payBill(who, payee, 100_00, { key });
    expect([again.status, again.body]).toEqual([201, first.body]);
    const linked = (await link(who)).linked.id;
    for (const other of [() => payBill(who, payee, 100_01, { key }), () => submit(who, OUT, linked, 100_00, { key }), () => sendOwn(who, 100_00, { key })]) {
      const answer = await other();
      expect([answer.status, answer.refused?.reason]).toEqual([422, "idempotency_mismatch"]);
    }
    await IdempotencyKey.collection.deleteMany({});
    const late = await payBill(who, payee, 100_00, { key });
    expect([late.status, late.transfer.reference, late.transfer.status]).toEqual([201, first.transfer.reference, "posted"]);
    expect(await Transfer.countDocuments()).toBe(1);
    expect(await used()).toMatchObject({ sentCents: 100_00, count: 1 });
  });
});
