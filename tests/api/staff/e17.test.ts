import { describe, expect, it } from "vitest";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditActorType, AuditOutcome } from "@/lib/server/audit/enum";
import Hold from "@/lib/server/hold/entity";
import { JobName } from "@/lib/server/job/enum";
import { HoldReason, HoldStatus, StaffHoldReason } from "@/lib/server/hold/enum";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { Journal } from "@/lib/server/ledger/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { StaffRole } from "@/lib/server/staff/enum";
import { goTo, runJobs } from "../../support/external";
import { account } from "../../support/ledger";
import { emailsTo } from "../../support/members";
import { createSignedInStaff } from "../../support/security";
import { placeHold, publicIdOf, releaseHold } from "../../support/staff-members";
import { createPayer, sendOwn } from "../../support/transfers";

const NOTE = "Call the member about the large deposit";
const verify = async () => expect((await ledgerVerifier.run()).problems).toEqual([]);

// architecture.md §4, E17 (D69, D70), field by field.
describe("E17: a staff hold on checking, a transfer it refuses, and its release", () => {
  it("places, refuses what isn't available, and releases", async () => {
    await goTo("2027-03-08", 10);
    const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 50000 });
    const memberId = await publicIdOf(member.id);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const masked = `••••${member.checking.accountNumber!.slice(-4)}`;
    const versionBefore = (await account(member.checking.id)).version;
    const journalsBefore = await Journal.countDocuments({});

    // The hold: one transaction, no journal.
    const placed = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 30000, reason: "account_review", note: NOTE });
    expect([placed.status, placed.data!.availableCents]).toEqual([201, 70000]);
    const hold = (await Hold.findOne({ accountId: member.checking.id }).lean())!;
    expect(hold).toMatchObject({
      reason: HoldReason.Staff,
      staffReason: StaffHoldReason.AccountReview,
      note: NOTE,
      releaseOn: null,
      placedBy: { type: AuditActorType.Staff, id: teller.id },
      availableAtPlacingCents: 100000,
      status: HoldStatus.Active,
      amountCents: 30000,
    });
    expect(hold.publicId).toMatch(/^[a-z2-9]{16}$/);
    expect(placed.data!.hold).toMatchObject({ id: hold.publicId, kind: "staff", staffReason: "account_review", note: NOTE, placedBy: "Casey P.", releasable: true, releaseOn: null });
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 100000, holdsCents: 30000, version: versionBefore });
    expect(await Journal.countDocuments({})).toBe(journalsBefore);
    const placedAudit = (await AuditLog.findOne({ action: AuditAction.HoldPlaced, "target.id": String(hold._id) }).lean())!;
    expect(placedAudit).toMatchObject({ actor: { type: AuditActorType.Staff, id: teller.id, role: StaffRole.Teller }, reason: "account_review", outcome: AuditOutcome.Success, details: { amountCents: 30000, account: masked, holdId: hold.publicId } });
    expect(placedAudit.sessionId).toBeTruthy();
    expect(JSON.stringify(placedAudit)).not.toContain(NOTE);
    expect(await IdempotencyKey.countDocuments({ scope: `staff:${teller.id}` })).toBe(1);
    const notice = (await Notification.findOne({ kind: NotificationKind.HoldPlaced }).lean())!;
    expect([notice.title, notice.body]).toEqual(["Money on hold", `$300.00 of your checking ${masked} is on hold: we're reviewing your account. Until it's released.`]);
    const emails = (await emailsTo(member.email)).filter(({ subject }) => subject?.includes("Money on hold"));
    expect(emails).toHaveLength(1);
    expect(`${emails[0].text} ${emails[0].html}`).not.toContain(NOTE);
    await verify();

    // The member's $800.00 is refused, $700.00 goes.
    const journals = await Journal.countDocuments({});
    const refused = await sendOwn(member, 80000);
    expect([refused.status, refused.refused.reason, refused.body.description]).toEqual([422, "insufficient_funds", "You have $700.00 available in this account. Nothing moved."]);
    expect(await Journal.countDocuments({})).toBe(journals);
    expect((await sendOwn(member, 70000)).status).toBe(201);
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 30000, holdsCents: 30000 });
    await verify();

    // A cent more can't be held.
    const more = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 1, reason: "account_review" });
    expect([more.status, more.reason, more.body.description]).toEqual([422, "insufficient_funds", "Only $0.00 is available to hold. Nothing changed."]);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldRefused, reason: "insufficient_funds" })).toBe(1);

    // Released, then released again with another key.
    const released = await releaseHold(teller, memberId, hold.publicId!, { reason: "resolved" });
    expect([released.status, released.data!.availableCents]).toEqual([200, 30000]);
    expect((await Hold.findById(hold._id).lean())!).toMatchObject({ status: HoldStatus.Released, endedBy: { type: AuditActorType.Staff, id: teller.id }, releaseReason: "resolved" });
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 30000, holdsCents: 0 });
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldReleased, "target.id": String(hold._id) })).toBe(1);
    expect((await Notification.findOne({ kind: NotificationKind.HoldReleased }).lean())!.title).toBe("Hold released");
    const again = await releaseHold(teller, memberId, hold.publicId!, { reason: "resolved" });
    expect([again.status, again.reason]).toEqual([409, "hold_not_active"]);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldRefused, reason: "hold_not_active" })).toBe(1);
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 30000, holdsCents: 0 });
    await verify();
  });

  it("with an until date: hold-release leaves it on the day before and releases it from 00:00 New York time on the day", async () => {
    await goTo("2027-03-08", 10);
    const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 50000 });
    const memberId = await publicIdOf(member.id);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const placed = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 30000, reason: "legal_order", until: "2027-03-10" });
    expect(placed.status).toBe(201);
    const notice = (await Notification.findOne({ kind: NotificationKind.HoldPlaced }).lean())!;
    expect(notice.body).toContain("Until Wednesday, March 10, 2027.");

    await goTo("2027-03-09", 23, 59);
    await runJobs([JobName.HoldRelease]);
    expect((await Hold.findOne({}).lean())!.status).toBe(HoldStatus.Active);
    await verify();

    await goTo("2027-03-10", 0, 1);
    await runJobs([JobName.HoldRelease]);
    const hold = (await Hold.findOne({}).lean())!;
    expect(hold).toMatchObject({ status: HoldStatus.Released, endedBy: { type: AuditActorType.Job, id: JobName.HoldRelease } });
    expect(await account(member.checking.id)).toMatchObject({ holdsCents: 0 });
    const audit = (await AuditLog.findOne({ action: AuditAction.HoldReleased, "target.id": String(hold._id) }).lean())!;
    expect(audit.details).toMatchObject({ key: `hold-release:${String(hold._id)}`, releaseOn: "2027-03-10" });
    expect(await Notification.countDocuments({ kind: NotificationKind.HoldReleased })).toBe(1);
    // A second run, or days of catch-up, release nothing more.
    await runJobs([JobName.HoldRelease]);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldReleased })).toBe(1);
    await verify();
  });
});
