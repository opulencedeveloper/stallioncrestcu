import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as pendingRoute } from "@/app/api/v1/accounts/[id]/pending-transfers/route";
import { GET as csvRoute } from "@/app/api/v1/accounts/[id]/transactions/export/route";
import { GET as detailRoute } from "@/app/api/v1/transfers/[reference]/route";
import { GET as scheduleRoute } from "@/app/api/v1/transfers/external/schedule/route";
import { GET as listRoute } from "@/app/api/v1/transfers/route";
import config from "@/lib/server/config";
import { Transfer } from "@/lib/server/transfer/entity";
import type { ITransferRecordDto } from "@/lib/server/transfer/interface";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { hashMoney } from "../../../scripts/money-snapshot";
import { cancel, CLOSED, detailsOf, goTo, IN, link, NO_MONEY, OUT, plainMonday, runThrough, scheduleFor, submit, transfersOf } from "../../support/external";
import { call, makeRequest, type CallOptions } from "../../support/http";
import { ledgerCheck } from "../../support/ledger";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer, payMember, rowsOf, sendOwn, type Payer } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

let who: Payer;
let riley: Payer;
let linked: string;
let monday: string;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample");
  riley = await createPayer("Riley", "Example");
  linked = (await link(who, undefined, { nickname: "Rent" })).linked.id;
  monday = plainMonday();
  await goTo(monday);
});

const pendingOn = async (payer: Payer, id = payer.checking.publicId!) =>
  ((await call(pendingRoute, `/api/v1/accounts/${id}/pending-transfers`, { jar: payer.jar, ip: payer.ip, params: { id } })).body.data as { transfers: ITransferRecordDto[] } | null)?.transfers;

describe("the member's transfers (D50)", () => {
  it("of every kind, newest first, by kind and by state", async () => {
    const own = (await sendOwn(who, 1_00)).transfer!.reference;
    const member = (await payMember(who, riley, 2_00, { note: "Lunch" })).transfer!.reference;
    const [out, incoming, gone] = [await submit(who, OUT, linked, 3_00), await submit(who, IN, linked, 4_00), await submit(who, OUT, linked, 5_00)].map(({ transfer }) => transfer.reference);
    await cancel(who, gone);
    const references = async (query = "") => (await transfersOf(who, query)).transfers.map(({ reference }) => reference);
    expect(await references()).toEqual([gone, incoming, out, member, own]);
    expect(await references("?kind=external_out")).toEqual([gone, out]);
    expect(await references("?kind=p2p")).toEqual([member]);
    expect(await references("?status=pending")).toEqual([incoming, out]);
    expect(await references("?status=posted")).toEqual([member, own]);
    expect(await references("?kind=external_out&status=cancelled")).toEqual([gone]);
    expect(await references("?status=failed")).toEqual([]);
    // The one who was paid sees it in the account, not here: they didn't send it.
    expect((await transfersOf(riley)).transfers).toEqual([]);

    expect(await detailsOf(who, member)).toEqual({
      reference: member, kind: "p2p", status: "posted", amountCents: 2_00, overdraftCents: 0, effectiveDate: monday,
      from: { id: who.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      to: null, recipientName: "Riley E.", note: "Lunch", external: null, payee: null, schedule: null, foreign: null,
    });
  });

  it("in pages, each transfer once", async () => {
    const { pageSize } = config.transfers;
    const { reference } = (await sendOwn(who, 1)).transfer!;
    const { _id, ...one } = (await Transfer.findOne({ reference }).lean())!;
    ledgerCheck.skipNext = true;
    await Transfer.collection.insertMany(Array.from({ length: pageSize * 2 }, (_, i) => ({ ...one, reference: `COPY${i}`, idempotencyKey: `copy-${i}` })) as never[]);
    const seen: string[] = [];
    let cursor: string | null = null;
    const sizes = [];
    do {
      const page: Awaited<ReturnType<typeof transfersOf>> = await transfersOf(who, cursor ? `?cursor=${cursor}` : "");
      seen.push(...page.transfers.map((transfer) => transfer.reference));
      sizes.push(page.transfers.length);
      cursor = page.nextCursor;
    } while (cursor);
    expect(sizes).toEqual([pageSize, pageSize, 1]);
    expect(new Set(seen).size).toBe(pageSize * 2 + 1);
    expect(seen.at(-1)).toBe(reference);
    expect(String(_id)).toBeTruthy();
    // Someone else's reference as a cursor, or none at all: nothing follows.
    for (const jar of [riley]) expect(await transfersOf(jar, `?cursor=${reference}`)).toEqual({ transfers: [], nextCursor: null });
  });

  it("never says before its time how the other bank will answer, and shows no inner id", async () => {
    for (const [sample, kind] of [[CLOSED, OUT], [NO_MONEY, IN]] as const) {
      const { transfer } = await submit(who, kind, (await link(who, sample)).linked.id, 10_00);
      const raw = JSON.stringify([transfer, await detailsOf(who, transfer.reference), await transfersOf(who), await pendingOn(who)]);
      expect(raw).not.toMatch(/R0\d|otherBankResult|journalIds|idempotency|requestHash|[0-9a-f]{24}/);
      expect((await detailsOf(who, transfer.reference)).external).toMatchObject({ returnCode: null, canCancel: true, steps: [{ status: "pending", date: monday }] });
    }
  });

  it("on the account: pending ones, and money on hold until it can be used", async () => {
    const out = (await submit(who, OUT, linked, 30_00)).transfer.reference;
    const incoming = (await submit(who, IN, linked, 40_00)).transfer.reference;
    const line = (transfers?: ITransferRecordDto[]) => transfers?.map(({ reference, external }) => [reference, external!.onHoldCents]);
    expect(line(await pendingOn(who))).toEqual([[incoming, 0], [out, 30_00]]);
    expect(await pendingOn(who, who.savings.publicId!)).toEqual([]);
    await runThrough(incoming, "cutoff");
    expect(line(await pendingOn(who))).toEqual([[incoming, 40_00]]);
    await runThrough(incoming, "returned");
    expect(line(await pendingOn(who))).toEqual([[incoming, 40_00]]);
    await runThrough(incoming, "available");
    expect(await pendingOn(who)).toEqual([]);
    // The rows on the account page and in the CSV file.
    expect((await rowsOf(who, who.checking.publicId!)).map(({ type, memo }: { type: string; memo: string }) => [type, memo]).slice(0, 2).sort()).toEqual([
      ["ach_in", "From Larkmoor Bank Checking ••••4021"],
      ["ach_out", "To Larkmoor Bank Checking ••••4021"],
    ]);
    const id = who.checking.publicId!;
    const csv = await (await csvRoute(makeRequest(`/api/v1/accounts/${id}/transactions/export`, { jar: who.jar }), { params: Promise.resolve({ id }) })).text();
    expect(csv).toContain("Transfer to another bank");
    expect(csv).toContain("Transfer from another bank");
  });

  it("the schedule: today's dates, why it waits, and what is left of each limit", async () => {
    await submit(who, OUT, linked, 1_00);
    const day = (count: number) => calendarDate.addDays(monday, count);
    expect(await scheduleFor(who)).toEqual({
      today: monday, businessDate: monday, settlesOn: day(1), returnsOn: day(2), availableOn: day(3), delay: null,
      cutoffAt: calendarDate.momentOf(monday, 16).toISOString(), leftTodayCents: { external_out: 9_999_00, external_in: 10_000_00, billpay: 10_000_00 },
    });
    await goTo(monday, 16);
    expect(await scheduleFor(who)).toMatchObject({ businessDate: day(1), settlesOn: day(2), delay: "after_cutoff" });
    await goTo(day(5));
    expect(await scheduleFor(who)).toMatchObject({ businessDate: day(7), delay: "not_business_day" });
  });

  it("the dates of a schedule's transfer on a later day (D54): made from 00:00, so a weekday is its own business day and a Saturday belongs to Monday", async () => {
    const day = (count: number) => calendarDate.addDays(monday, count);
    const on = async (date: string) => (await call(scheduleRoute, `/api/v1/transfers/external/schedule?date=${date}`, { jar: who.jar })).body.data as Record<string, unknown>;
    // Today's limits, the later day's dates.
    expect(await on(day(1))).toEqual({
      today: monday, businessDate: day(1), settlesOn: day(2), returnsOn: day(3), availableOn: day(4), delay: null,
      cutoffAt: calendarDate.momentOf(day(1), 16).toISOString(), leftTodayCents: { external_out: 10_000_00, external_in: 10_000_00, billpay: 10_000_00 },
    });
    expect(await on(day(5))).toMatchObject({ businessDate: day(7), settlesOn: day(8), delay: "not_business_day" });
    for (const date of ["2027-02-30", "tomorrow", ""]) expect((await call(scheduleRoute, `/api/v1/transfers/external/schedule?date=${date}`, { jar: who.jar })).status).toBe(400);
  });
});

describe("each reading route", () => {
  const READS = [
    ["transfers", listRoute, undefined],
    ["transfers/[reference]", detailRoute, "reference"],
    ["transfers/external/schedule", scheduleRoute, undefined],
    ["accounts/[id]/pending-transfers", pendingRoute, "id"],
  ] as const;

  it.each(READS)("%s: 401, 400 for an unknown field, 404 for someone else's, 429", async (name, handler, param) => {
    const { reference } = (await submit(who, OUT, linked, 1_00)).transfer;
    const params = param && { [param]: param === "id" ? who.checking.publicId! : reference };
    const read = (options: Partial<CallOptions> = {}, query = "") => call(handler, `/api/v1/${name}${query}`, { jar: who.jar, ip: "192.0.2.70", params, ...options });
    const good = await read();
    expect(good.status).toBe(200);
    expect(good.res.headers.get("cache-control")).toContain("no-store");
    expect((await read({ jar: undefined })).status).toBe(401);
    expect((await read({ jar: (await createSignedInStaff()).jar })).status).toBe(401);
    for (const query of ["?extra=1", "?memberId=1", "?status[$ne]=x"]) expect((await read({}, query)).status, query).toBe(400);
    if (param) {
      expect((await read({ jar: riley.jar })).status).toBe(404);
      for (const id of ["UNKNOWN", "0".repeat(24), "$ne"]) expect((await read({ params: { [param]: id } })).status, id).toBe(404);
    }
    await exhaust(RateLimitBucket.TransferHistory, "192.0.2.71");
    expect((await read({ ip: "192.0.2.71" })).status).toBe(429);
  });

  it("the list refuses kinds and states that don't exist", async () => {
    for (const query of ["?kind=wire", "?kind=", "?status=done", "?status=", `?cursor=${"x".repeat(65)}`]) {
      expect((await call(listRoute, `/api/v1/transfers${query}`, { jar: who.jar })).status, query).toBe(400);
    }
  });
});

it("the money snapshot also covers linked accounts and the runs of the jobs", async () => {
  await submit(who, OUT, linked, 1_00);
  await runThrough((await transfersOf(who)).transfers[0].reference, "cutoff");
  const db = mongoose.connection.db!;
  const seen = new Set([await hashMoney(db)]);
  ledgerCheck.skipNext = true;
  for (const [name, $set] of [["linked_accounts", { nickname: "x" }], ["job_runs", { done: 99 }], ["holds", { releaseOn: "2020-01-01" }], ["transfers", { settlesOn: "2020-01-01" }]] as const) {
    await db.collection(name).updateOne({}, { $set });
    seen.add(await hashMoney(db));
  }
  expect(seen.size).toBe(5);
});
