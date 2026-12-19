import mongoose, { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { AuditAction } from "@/lib/server/audit/enum";
import { notificationBackfill } from "@/lib/server/notification/backfill";
import { NotificationKind } from "@/lib/server/notification/enum";

const raw = (name: string) => mongoose.connection.db!.collection(name);
const AT = new Date("2026-12-10T15:00:00Z");

// An alert as Phases 1B, 4A and 4B stored it: no link.
async function oldAlert(memberId: Types.ObjectId, kind: NotificationKind, body: string) {
  const { insertedId } = await raw("notifications").insertOne({ subjectType: "member", subjectId: memberId, kind, title: "An alert", body, readAt: null, createdAt: AT });
  return insertedId;
}

describe("linking alerts from before Phase 5A (D55, npm run seed)", () => {
  it("links each kind once, audited, keeping its time; another member's and unclear ones stay as they are", async () => {
    const member = new Types.ObjectId();
    const other = new Types.ObjectId();
    await raw("transfers").insertOne({ reference: "AB12CD34EF56", memberId: member });
    const scheduleId = new Types.ObjectId();
    await raw("schedules").insertOne({ _id: scheduleId, publicId: "sched-public-1", memberId: member, amountCents: 125_00 });
    await raw("schedule_dates").insertOne({ scheduleId, memberId: member, date: "2026-12-07", result: "skipped", reason: "not_enough_money" });

    const ids = {
      security: await oldAlert(member, NotificationKind.NewDevice, "Your membership was signed in to from a browser we haven't seen before."),
      transfer: await oldAlert(member, NotificationKind.TransferReturned, "Your transfer was returned on Dec 9, 2026: no account. The $10.00 is back. Reference AB12CD34EF56."),
      schedule: await oldAlert(member, NotificationKind.ScheduleSkipped, "Your scheduled transfer of $125.00 wasn't made on Dec 7, 2026: not enough money. Nothing moved."),
      unknownReference: await oldAlert(member, NotificationKind.BillPaymentFailed, "Your bill payment didn't start. Reference ZZ99ZZ99ZZ99."),
      unknownDate: await oldAlert(member, NotificationKind.ScheduleSkipped, "Your scheduled transfer of $125.00 wasn't made on Dec 8, 2026: not enough money."),
      otherMember: await oldAlert(other, NotificationKind.NewDevice, "Signed in from a new browser."),
    };
    const money = async () => Promise.all(["accounts", "journals", "ledger_entries"].map((name) => raw(name).countDocuments()));
    const moneyBefore = await money();

    expect(await notificationBackfill.run([member.toString()])).toEqual({ linked: 3, unmatched: 2 });
    const linkOf = async (id: Types.ObjectId) => (await raw("notifications").findOne({ _id: id }))!;
    expect((await linkOf(ids.security)).link).toEqual({ type: "security", id: null });
    expect((await linkOf(ids.transfer)).link).toEqual({ type: "transfer", id: "AB12CD34EF56" });
    expect((await linkOf(ids.schedule)).link).toEqual({ type: "schedule", id: "sched-public-1" });
    for (const id of [ids.unknownReference, ids.unknownDate, ids.otherMember]) expect((await linkOf(id)).link ?? null).toBeNull();
    for (const id of Object.values(ids)) expect((await linkOf(id)).createdAt).toEqual(AT);
    expect(await raw("notifications").countDocuments()).toBe(6);

    const audits = await raw("audit_logs").find({ action: AuditAction.NotificationLinked }).toArray();
    expect(audits.map(({ target }) => target.id).sort()).toEqual([ids.security, ids.transfer, ids.schedule].map(String).sort());

    // Again: nothing changes.
    expect(await notificationBackfill.run([member.toString()])).toEqual({ linked: 0, unmatched: 2 });
    expect(await raw("audit_logs").countDocuments({ action: AuditAction.NotificationLinked })).toBe(3);
    expect(await money()).toEqual(moneyBefore);
  });

  it("two runs at once link each alert once", async () => {
    const member = new Types.ObjectId();
    for (let n = 0; n < 5; n++) await oldAlert(member, NotificationKind.PasswordChanged, "Your password was changed.");
    const results = await Promise.all([notificationBackfill.run([member.toString()]), notificationBackfill.run([member.toString()])]);
    expect(results[0].linked + results[1].linked).toBe(5);
    expect(await raw("audit_logs").countDocuments({ action: AuditAction.NotificationLinked })).toBe(5);
  });
});
