import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clock } from "@/lib/server/clock/service";
import { statementService } from "@/lib/server/statement/service";
import { P2pRecipient, Transfer } from "@/lib/server/transfer/entity";
import { connectDB } from "@/lib/server/utils/db";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { Journal } from "@/lib/server/ledger/entity";
import AuditLog from "@/lib/server/audit/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import Session from "@/lib/server/session/entity";
import { createPayer, hold, payMember, pay, find, release, rowsOf } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

const DAY = 24 * 3600_000;
const records = () => mongoose.connection.db!.collection<{ _id: string; offsetMs: number }>("clock");
const ahead = () => clock.now().getTime() - Date.now();
const moveBy = (ms: number) => clock.moveTo(new Date(clock.now().getTime() + ms));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the clock (D49)", () => {
  it("is the real time until a script moves it, and only forward", async () => {
    expect(Math.abs(ahead())).toBeLessThan(50);
    await moveBy(3 * DAY);
    expect(Math.round(ahead() / DAY)).toBe(3);
    await expect(moveBy(-1000)).rejects.toThrow("only moves forward");
    await expect(clock.moveTo(new Date())).rejects.toThrow("only moves forward");
    await expect(clock.moveTo(new Date(Number.NaN))).rejects.toThrow("only moves forward");
    expect(Math.round(ahead() / DAY)).toBe(3);
  });

  it("a move by another process is seen with the next connection", async () => {
    await records().insertOne({ _id: "offset", offsetMs: 2 * DAY });
    expect(Math.abs(ahead())).toBeLessThan(50);
    await connectDB();
    expect(Math.round(ahead() / DAY)).toBe(2);
  });

  it("is refused and ignored in every other database, whatever a record says", async () => {
    await records().insertOne({ _id: "offset", offsetMs: 2 * DAY });
    for (const name of ["stallion", "stallion_dev", "test", "walkthrough", "stallion_test_copy"]) {
      vi.stubEnv("MONGODB_DB_NAME", name);
      await connectDB();
      expect(Math.abs(ahead()), name).toBeLessThan(50);
      await expect(clock.moveTo(new Date(Date.now() + DAY)), name).rejects.toThrow("only in the test and walkthrough databases");
    }
    expect((await records().findOne())!.offsetMs).toBe(2 * DAY);
  });

  it("dates money by it, and sessions, stored answers and the audit log by the real time", async () => {
    const who = await createPayer("Jordan", "Sample");
    const other = await createPayer("Riley", "Example");
    const sessions = await Session.find().lean();
    await moveBy(40 * DAY);
    const date = calendarDate.of(new Date(Date.now() + 40 * DAY));

    // Still signed in: 40 days are far past a session's life.
    const sent = await payMember(who, other, 500_00);
    expect(sent.status).toBe(201);
    expect(sent.transfer!.effectiveDate).toBe(date);
    expect((await Journal.findOne().sort({ _id: -1 }).lean())!.postedAt.getTime()).toBeGreaterThan(Date.now() + 39 * DAY);
    const held = await hold(who.checking.id, 100);
    expect((await release(held.id))!.endedAt!.getTime()).toBeGreaterThan(Date.now() + 39 * DAY);
    const [key] = await IdempotencyKey.find().lean();
    expect(key.expiresAt.getTime()).toBeLessThan(Date.now() + 3 * DAY);
    for (const { at } of await AuditLog.find().lean()) expect(at.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await Session.find().lean()).map(({ expiresAt }) => expiresAt)).toEqual(sessions.map(({ expiresAt }) => expiresAt));

    // A new finished month, and a new row with the new date.
    expect((await statementService.list(who.checking)).length).toBeGreaterThanOrEqual(1);
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ amountCents: 500_00, effectiveDate: date });
  });

  it("the limit for someone new and the day's limit follow it", async () => {
    const who = await createPayer("Jordan", "Sample", { checking: 9_000_00 });
    const other = await createPayer("Riley", "Example");
    expect((await payMember(who, other, 500_00)).status).toBe(201);
    expect((await payMember(who, other, 1)).refused.reason).toBe("over_new_recipient_limit");
    await moveBy(25 * 3600_000);
    expect((await payMember(who, other, 2_500_00)).status).toBe(201);
    expect(await P2pRecipient.countDocuments()).toBe(1);
    expect(await Transfer.countDocuments()).toBe(2);
  });

  it("a found recipient is confirmed for 15 real minutes", async () => {
    const who = await createPayer("Jordan", "Sample");
    const other = await createPayer("Riley", "Example");
    const { found } = await find(who, other.email);
    await moveBy(DAY);
    expect((await pay(who, found.confirmation, 100)).status).toBe(201);
  });
});
