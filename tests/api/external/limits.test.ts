import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import Member from "@/lib/server/member/entity";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { TransferKind } from "@/lib/server/transfer/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { cancel, CLOSED, goTo, IN, link, money, OUT, plainMonday, runThrough, scheduleFor, stored, submit } from "../../support/external";
import { createPayer, freshRateLimits, refusals, sendOwn, type Payer } from "../../support/transfers";

let who: Payer;
let linked: string;
let monday: string;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 50_000_00 });
  linked = (await link(who)).linked.id;
  monday = plainMonday();
  await goTo(monday);
});

describe.each([[OUT, "send to other banks"], [IN, "bring from other banks"]] as const)("limits: %s (MOV-003, D50)", (kind, words) => {
  it("$5,000.00 at a time, to the cent", async () => {
    const over = await submit(who, kind, linked, 5_000_01);
    expect([over.status, over.body.description]).toEqual([422, `You can ${words} up to $5,000.00 at a time. You have $10,000.00 left today.`]);
    expect(over.refused).toEqual({ reason: "over_transfer_limit", field: "amountCents", limitCents: 5_000_00, leftTodayCents: 10_000_00 });
    expect((await submit(who, kind, linked, 5_000_00)).status).toBe(201);
  });

  it("$10,000.00 a New York day, to the cent, and again the next day", async () => {
    for (const cents of [5_000_00, 4_999_99]) expect((await submit(who, kind, linked, cents)).status).toBe(201);
    const over = await submit(who, kind, linked, 2);
    expect([over.status, over.refused.reason, over.body.description]).toEqual([422, "over_daily_limit", `You can ${words} up to $10,000.00 a day. You have $0.01 left today.`]);
    expect((await submit(who, kind, linked, 1)).status).toBe(201);
    expect((await scheduleFor(who)).leftTodayCents[kind]).toBe(0);
    await goTo(monday, 23, 59);
    expect((await submit(who, kind, linked, 1)).refused.reason).toBe("over_daily_limit");
    // Midnight, although both count for the same business day.
    await goTo(calendarDate.addDays(monday, 1), 0, 0);
    expect((await submit(who, kind, linked, 5_000_00)).status).toBe(201);
  });

  it("a cancelled transfer gives its amount back to the day it was sent, a returned one doesn't", async () => {
    const one = await submit(who, kind, linked, 5_000_00);
    expect((await submit(who, kind, linked, 5_000_00)).status).toBe(201);
    expect((await submit(who, kind, linked, 1)).status).toBe(422);
    expect((await cancel(who, one.transfer.reference)).status).toBe(200);
    expect((await scheduleFor(who)).leftTodayCents[kind]).toBe(5_000_00);
    expect((await TransferUsage.findOne({ kind }).lean())!).toMatchObject({ sentCents: 5_000_00, count: 1, date: monday });

    const closed = (await link(who, CLOSED)).linked.id;
    const bad = await submit(who, kind, closed, 100_00);
    await runThrough(bad.transfer.reference, "returned");
    expect((await stored(bad.transfer.reference)).status).toBe("returned");
    expect((await TransferUsage.findOne({ kind }).lean())!).toMatchObject({ sentCents: 5_100_00, count: 2, date: monday });
  });

  it("parallel submits over the day's limit, from both accounts: exactly two fit", async () => {
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, i) => submit(who, kind, linked, 4_000_00, { from: (i % 2 && kind === IN ? who.savings : who.checking).publicId })),
    );
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(2);
    expect(answers.filter(({ refused }) => refused?.reason === "over_daily_limit")).toHaveLength(6);
    expect((await TransferUsage.findOne({ kind }).lean())!).toMatchObject({ sentCents: 8_000_00, count: 2 });
  });
});

describe("refused, and nothing moves", () => {
  it("sending and bringing are counted separately, and not with transfers to members", async () => {
    for (const kind of [OUT, OUT, IN, IN] as const) expect((await submit(who, kind, linked, 5_000_00)).status).toBe(201);
    expect((await TransferUsage.find().lean()).map(({ kind, sentCents }) => [kind, sentCents]).sort()).toEqual([["external_in", 10_000_00], ["external_out", 10_000_00]]);
  });

  it("one cent more than is available", async () => {
    await sendOwn(who, 25_000_00);
    await sendOwn(who, 24_900_00);
    const short = await submit(who, OUT, linked, 100_01);
    expect(short.refused).toEqual({ reason: "insufficient_funds", field: "amountCents", availableCents: 100_00 });
    expect((await submit(who, OUT, linked, 100_00)).status).toBe(201);
    // What is on hold can't go anywhere else.
    expect((await sendOwn(who, 1)).refused.reason).toBe("insufficient_funds");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 100_00, availableCents: 0 });
  });

  it("a frozen account, a locked member, someone else's account and unknown ones", async () => {
    const other = await createPayer("Riley", "Example");
    expect((await submit(who, OUT, linked, 100, { from: other.checking.publicId })).status).toBe(404);
    expect((await submit(who, OUT, "unknown", 100)).status).toBe(404);
    expect((await submit(other, OUT, linked, 100)).status).toBe(404);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "frozen" } });
    const frozen = await submit(who, OUT, linked, 100);
    expect([frozen.status, frozen.refused]).toEqual([422, { reason: "account_not_open", field: "accountId" }]);
    await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "open" } });
    const { transfer } = await submit(who, OUT, linked, 100);
    expect((await cancel(other, transfer.reference)).status).toBe(404);
    expect((await cancel(who, "UNKNOWN")).status).toBe(404);
    // The session ends with the member's status; the service checks again.
    const { externalTransferService } = await import("@/lib/server/external-transfer/service");
    await Member.collection.updateOne({ email: who.email }, { $set: { status: "locked" } });
    const context = { memberId: who.id, sessionId: "test", key: randomUUID() };
    const body = { kind: OUT, accountId: who.checking.publicId!, linkedAccountId: linked, amountCents: 100 } as const;
    await expect(externalTransferService.submit(body, context, () => ({ status: 201, body: {} }))).rejects.toMatchObject({ reason: "member_not_active" });
    await expect(externalTransferService.cancel(transfer.reference, context, () => ({ status: 200, body: {} }))).rejects.toMatchObject({ reason: "member_not_active" });
    expect(await Transfer.countDocuments()).toBe(1);
  });

  it("each refusal leaves a reason in the audit log, and no names, numbers or references", async () => {
    await submit(who, OUT, linked, 5_000_01);
    await submit(who, "external", linked, 100);
    await submit(who, OUT, linked, 100, { key: null });
    const { transfer } = await submit(who, OUT, linked, 100);
    await goTo(monday, 16);
    const late = await cancel(who, transfer.reference);
    expect([late.status, late.refused, late.body.description]).toEqual([409, { reason: "not_cancellable" }, "It's too late to cancel this transfer."]);
    expect(await refusals()).toEqual(["over_transfer_limit", "invalid_request", "invalid_idempotency_key", "not_cancellable"]);
    const records = await AuditLog.find({ action: AuditAction.TransferRefused }).sort({ seq: 1 }).lean();
    expect(records.map(({ details }) => details)).toEqual([{ kind: "external" }, { kind: "external" }, { kind: "external" }, { kind: "cancel" }]);
  });

  it("amounts that aren't whole cents above zero, and kinds that don't exist", async () => {
    for (const cents of [0, -1, 0.5, "100", 1e21, null, undefined, [100]]) expect((await submit(who, OUT, linked, cents)).status, String(cents)).toBe(400);
    await freshRateLimits();
    for (const kind of ["internal", "p2p", "", null, 1, { $ne: 1 }]) {
      const answer = await submit(who, kind, linked, 100);
      expect([answer.status, answer.body.description], String(kind)).toEqual([400, "Choose to send or to bring money"]);
    }
  });
});

describe("the same key again (LED-007, D39)", () => {
  it("submit: the first answer, also after the transfer went on; something else is refused", async () => {
    const key = randomUUID();
    const first = await submit(who, OUT, linked, 100_00, { key });
    await runThrough(first.transfer.reference, "settled");
    const again = await submit(who, OUT, linked, 100_00, { key });
    expect([again.status, again.body]).toEqual([201, first.body]);
    for (const other of [() => submit(who, OUT, linked, 100_01, { key }), () => submit(who, IN, linked, 100_00, { key }), () => sendOwn(who, 100_00, { key }), () => cancel(who, first.transfer.reference, { key })]) {
      const answer = await other();
      expect([answer.status, answer.refused?.reason]).toEqual([422, "idempotency_mismatch"]);
    }
    // Long after the stored answer is gone, the transfer itself answers.
    await IdempotencyKey.collection.deleteMany({});
    const late = await submit(who, OUT, linked, 100_00, { key });
    expect([late.status, late.transfer.reference, late.transfer.status]).toEqual([201, first.transfer.reference, "posted"]);
    expect(await Transfer.countDocuments()).toBe(1);
  });

  it("cancel: the same", async () => {
    const [one, two] = [await submit(who, OUT, linked, 100_00), await submit(who, OUT, linked, 200_00)];
    const key = randomUUID();
    const first = await cancel(who, one.transfer.reference, { key });
    expect((await cancel(who, one.transfer.reference, { key })).body).toEqual(first.body);
    expect((await cancel(who, two.transfer.reference, { key })).refused.reason).toBe("idempotency_mismatch");
    const other = await cancel(who, one.transfer.reference);
    expect([other.status, other.body.description]).toEqual([409, "This transfer is already cancelled."]);
    await IdempotencyKey.collection.deleteMany({});
    expect((await cancel(who, one.transfer.reference, { key })).status).toBe(200);
    expect(await money(who.checking.id)).toMatchObject({ holdsCents: 200_00 });
    expect((await TransferUsage.findOne({ kind: TransferKind.ExternalOut }).lean())!).toMatchObject({ sentCents: 200_00, count: 1 });
  });
});
