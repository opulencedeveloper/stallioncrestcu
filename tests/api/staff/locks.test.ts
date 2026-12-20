import { describe, expect, it } from "vitest";
import { POST as memberRefresh } from "@/app/api/v1/auth/refresh/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditOutcome } from "@/lib/server/audit/enum";
import { CheckDeposit } from "@/lib/server/check-deposit/entity";
import { CheckDepositStatus } from "@/lib/server/check-deposit/enum";
import Member from "@/lib/server/member/entity";
import { MemberStatus } from "@/lib/server/member/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import PendingSignIn from "@/lib/server/pending-sign-in/entity";
import { PendingSignInKind } from "@/lib/server/pending-sign-in/enum";
import { ScheduleDate } from "@/lib/server/schedule/entity";
import Session from "@/lib/server/session/entity";
import { SessionRevokedReason } from "@/lib/server/session/enum";
import { StaffRole } from "@/lib/server/staff/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { clock } from "@/lib/server/clock/service";
import { approve, claim, submitDeposit } from "../../support/checks";
import { openCertificate, runCertificateJobs } from "../../support/certificates";
import { goTo, IN, link, money, runJobs, runThrough, submit } from "../../support/external";
import { call, CookieJar } from "../../support/http";
import { emailsTo } from "../../support/members";
import { createSchedule, ownMonthly } from "../../support/schedules";
import { createSignedInStaff, requestReset, resetCodeFromLog, resetWith, signInWith } from "../../support/security";
import { lockMember, overview, publicIdOf, revokeSessions, unlockMember } from "../../support/staff-members";
import { accountsSeenBy, createPayer, find, pay, payMember } from "../../support/transfers";

const TIMEOUT = 180_000;
const PASSWORD = "correct horse battery staple";
const SIGN_IN_FAILURE = "Email or password is incorrect.";

async function setUp() {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 50000 });
  const support = await createSignedInStaff(StaffRole.Support);
  return { member, support, memberId: await publicIdOf(member.id) };
}

describe("member lock and unlock (STAFF-007, D71)", () => {
  it("lock: status locked, every session ended, the next request refused, sign-in gets the one message, the email says only to contact the credit union", async () => {
    const { member, memberId, support } = await setUp();
    const second = await signInWith(member.email, PASSWORD);
    expect(second.status).toBe(200);
    // A half-finished sign-in and a reset code that wait.
    await PendingSignIn.create({ kind: PendingSignInKind.MemberMfa, subjectId: member.id, tokenId: "pending-one", securityVersion: 0, createdAt: new Date(), expiresAt: new Date(Date.now() + 60_000) });
    await requestReset(member.email);
    expect(await resetCodeFromLog(member.email)).not.toBeNull();
    const before = (await Member.findById(member.id).lean())!.securityVersion;

    const locked = await lockMember(support, memberId, { reason: "other", note: "Caller couldn't confirm the address" });
    expect([locked.status, locked.data]).toEqual([200, { status: "locked", changed: true, sessionsEnded: 2 }]);
    const stored = (await Member.findById(member.id).select("+passwordReset +mfa").lean())!;
    expect(stored).toMatchObject({ status: MemberStatus.Locked, securityVersion: before + 1, passwordReset: null, lockedByStaff: { reason: "other", note: "Caller couldn't confirm the address" } });
    expect(stored.mfa.setup ?? null).toBeNull();
    expect(await Session.countDocuments({ subjectId: member.id, revokedAt: null })).toBe(0);
    expect(await Session.countDocuments({ subjectId: member.id, revokedReason: SessionRevokedReason.LockedByStaff })).toBe(2);
    expect(await PendingSignIn.countDocuments({ subjectId: member.id })).toBe(0);
    // The old session: refused, and refresh doesn't bring it back.
    expect((await accountsSeenBy(member)).status).toBe(401);
    expect((await call(memberRefresh, "/api/v1/auth/refresh", { method: "POST", jar: member.jar, ip: member.ip })).status).toBe(401);
    // Sign-in: the same answer as a wrong password.
    const tried = await signInWith(member.email, PASSWORD);
    const wrong = await signInWith(member.email, "not the password at all");
    expect([tried.status, tried.body.description]).toEqual([wrong.status, wrong.body.description]);
    expect(tried.body.description).toBe(SIGN_IN_FAILURE);
    // The notification waits; the email says nothing of the reason or note.
    const notice = (await Notification.findOne({ kind: NotificationKind.AccessLocked }).lean())!;
    expect([notice.title, notice.body]).toEqual(["Online banking access locked", "Your online banking access is locked. Contact the credit union."]);
    const email = (await emailsTo(member.email)).find(({ subject }) => subject?.includes("locked"))!;
    expect(email).toBeTruthy();
    expect(`${email.text} ${email.html}`).not.toMatch(/address|other|Caller/);
    const audit = (await AuditLog.findOne({ action: AuditAction.StaffMemberLocked }).lean())!;
    expect(audit).toMatchObject({ actor: { type: "staff", id: support.id, role: StaffRole.Support }, reason: "other", target: { type: "member", id: member.id }, details: { sessionsEnded: 2 } });
    expect(audit.ip && audit.userAgent && audit.requestId && audit.sessionId).toBeTruthy();
    expect(JSON.stringify(audit)).not.toContain("Caller");
  }, TIMEOUT);

  it("a password reset for a locked member: the same reply, no code, still locked; a reset code from before the lock no longer works", async () => {
    const { member, memberId, support } = await setUp();
    await requestReset(member.email);
    const oldCode = (await resetCodeFromLog(member.email))!;
    await lockMember(support, memberId, { reason: "suspected_fraud" });
    const emailsBefore = (await emailsTo(member.email)).length;
    const asked = await requestReset(member.email);
    const unknown = await requestReset("nobody.here@example.com");
    expect([asked.status, asked.body.description]).toEqual([unknown.status, unknown.body.description]);
    expect((await emailsTo(member.email)).filter(({ template }) => template === "password_reset_code")).toHaveLength(1);
    expect((await emailsTo(member.email)).length).toBe(emailsBefore);
    const used = await resetWith(member.email, oldCode);
    expect(used.status).toBe(400);
    expect((await Member.findById(member.id).lean())!.status).toBe(MemberStatus.Locked);
  }, TIMEOUT);

  it("unlock: active again, nothing restored, email and notification; the lock's notification stays in the center", async () => {
    const { member, memberId, support } = await setUp();
    await lockMember(support, memberId, { reason: "member_request" });
    const unlocked = await unlockMember(support, memberId, { reason: "resolved" });
    expect([unlocked.status, unlocked.data]).toEqual([200, { status: "active", changed: true }]);
    expect((await Member.findById(member.id).lean())!).toMatchObject({ status: MemberStatus.Active, lockedByStaff: null });
    expect(await Session.countDocuments({ subjectId: member.id, revokedAt: null })).toBe(0);
    expect((await accountsSeenBy(member)).status).toBe(401);
    const jar = new CookieJar();
    expect((await signInWith(member.email, PASSWORD, jar)).status).toBe(200);
    expect((await accountsSeenBy({ ...member, jar })).status).toBe(200);
    expect((await Notification.find({}).sort({ _id: 1 }).lean()).map(({ title }) => title).filter((title) => title.startsWith("Online banking"))).toEqual(["Online banking access locked", "Online banking access unlocked"]);
    expect((await emailsTo(member.email)).filter(({ subject }) => subject?.includes("unlocked"))).toHaveLength(1);
  }, TIMEOUT);

  it("lock a locked member, unlock an active one: a plain 'Nothing changed' answer, audited once; pending and closed members can't be locked", async () => {
    const { member, memberId, support } = await setUp();
    const nothing = await unlockMember(support, memberId, { reason: "resolved" });
    expect([nothing.status, nothing.body.description, nothing.data]).toEqual([200, "Nothing changed: this member's online banking isn't locked.", { status: "active", changed: false }]);
    await lockMember(support, memberId, { reason: "account_review" });
    const again = await lockMember(support, memberId, { reason: "account_review" });
    expect([again.status, again.body.description]).toEqual([200, "Nothing changed: this member's online banking is already locked."]);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffMemberLockUnchanged })).toBe(2);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffMemberLocked })).toBe(1);
    expect(await Notification.countDocuments({ kind: NotificationKind.AccessLocked })).toBe(1);
    await Member.updateOne({ _id: member.id }, { $set: { status: MemberStatus.Closed, lockedByStaff: null } });
    for (const answer of [await lockMember(support, memberId, { reason: "account_review" }), await unlockMember(support, memberId, { reason: "resolved" })]) {
      expect([answer.status, answer.reason]).toEqual([409, "member_not_active"]);
    }
    expect((await AuditLog.find({ action: AuditAction.StaffMemberLockRefused }).lean()).map(({ reason }) => reason)).toEqual(["member_not_active", "member_not_active"]);
  }, TIMEOUT);

  it("who may: support and compliance admin; a teller is refused; unknown fields, a missing note for other, no key, CSRF; a made-up member", async () => {
    const { member, memberId, support } = await setUp();
    const teller = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    expect((await lockMember(teller, memberId, { reason: "account_review" })).status).toBe(403);
    expect((await unlockMember(teller, memberId, { reason: "resolved" })).status).toBe(403);
    expect((await revokeSessions(teller, memberId, { reason: "member_request" })).status).toBe(403);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPermissionDenied })).toBe(3);
    expect((await lockMember(support, memberId, { reason: "other" })).status).toBe(400);
    expect((await lockMember(support, memberId, { reason: "account_review", status: "active" })).status).toBe(400);
    expect((await lockMember(support, memberId, { reason: "account_review" }, { key: null })).status).toBe(400);
    expect((await lockMember(support, memberId, { reason: "account_review" }, { csrf: "missing" })).status).toBe(403);
    expect((await lockMember(support, "madeupmemberid00", { reason: "account_review" })).status).toBe(404);
    expect((await AuditLog.find({ action: AuditAction.StaffMemberLockRefused }).sort({ seq: 1 }).lean()).map(({ reason }) => reason)).toEqual(["invalid_request", "invalid_request", "invalid_key", "not_found"]);
    for (const jar of [member.jar, new CookieJar()]) expect((await lockMember({ jar }, memberId, { reason: "account_review" })).status).toBe(401);
    expect((await lockMember(admin, memberId, { reason: "account_review" })).status).toBe(200);
    expect((await unlockMember(admin, memberId, { reason: "locked_in_error" })).status).toBe(200);
  }, TIMEOUT);
});

describe("what a lock does to money in motion (D72)", () => {
  it("a member-to-member transfer to a locked member answers exactly as an unknown one; a confirmation from before the lock answers as an expired one", async () => {
    const { member, memberId, support } = await setUp();
    const sender = await createPayer("Riley", "Example", { checking: 100000 });
    const { found } = await find(sender, member.email);
    await lockMember(support, memberId, { reason: "account_review" });
    const toLocked = await find(sender, member.email);
    const toNobody = await find(sender, "nobody.at.all@example.com");
    expect([toLocked.status, toLocked.body.description, Object.keys(toLocked.found ?? {}).sort()]).toEqual([toNobody.status, toNobody.body.description, Object.keys(toNobody.found ?? {}).sort()]);
    const late = await pay(sender, found.confirmation, 1000);
    expect(late.status).toBeGreaterThanOrEqual(400);
    expect((await money(member.checking.id)).balanceCents).toBe(100000);
    await unlockMember(support, memberId, { reason: "resolved" });
    expect((await payMember(sender, member, 1000)).status).toBe(201);
  }, TIMEOUT);

  it("a schedule date while locked is skipped with member_locked, alert and email; money from another bank already on its way still arrives", async () => {
    const { member, memberId, support } = await setUp();
    const { schedule } = await createSchedule(member, ownMonthly(member, "2027-03-10", 100_00));
    const { linked } = await link(member);
    const incoming = await submit(member, IN, linked.id, 200_00);
    expect(incoming.status).toBe(201);
    await lockMember(support, memberId, { reason: "suspected_fraud" });
    await clock.moveTo(calendarDate.momentOf("2027-03-10", 1));
    await runJobs();
    const dates = await ScheduleDate.find({}).lean();
    expect(dates.map(({ date, result, reason }) => [date, result, reason])).toEqual([["2027-03-10", "skipped", "member_locked"]]);
    const alert = (await Notification.findOne({ kind: NotificationKind.ScheduleSkipped }).lean())!;
    expect(alert.body).toContain("your online banking access was locked");
    expect((await emailsTo(member.email)).filter(({ subject }) => subject?.includes("skipped"))).toHaveLength(1);
    void schedule;
    // Staff see its hold as money from another bank (D68).
    await runThrough(incoming.transfer!.reference, "cutoff");
    const shown = (await overview(support, memberId)).data!.accounts.find(({ id }) => id === member.checking.publicId)!.holds;
    expect(shown.map(({ kind, fromOtherBank, releasable }) => [kind, fromOtherBank, releasable])).toEqual([["ach_pending", true, false]]);
    await runThrough(incoming.transfer!.reference, "available");
    expect((await money(member.checking.id)).balanceCents).toBe(100000 + 200_00);
  }, TIMEOUT);

  it("a check deposit waiting for review can't be approved while the member is locked", async () => {
    const { member, memberId, support } = await setUp();
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { deposit } = await submitDeposit(member, 100_00);
    await lockMember(support, memberId, { reason: "account_review" });
    expect((await claim(teller, deposit!.id)).status).toBe(200);
    const refused = await approve(teller, deposit!.id, 100_00);
    expect([refused.status, refused.reason]).toEqual([422, "member_not_active"]);
    expect((await CheckDeposit.findOne({ publicId: deposit!.id }).lean())!.status).toBe(CheckDepositStatus.InReview);
  }, TIMEOUT);

  it("a certificate maturing while locked pays into the open account as usual", async () => {
    await goTo("2027-01-04", 10);
    const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 1_000_00 });
    const support = await createSignedInStaff(StaffRole.Support);
    const opened = await openCertificate(member, 500_00, { action: "move" });
    expect(opened.status).toBe(201);
    await lockMember(support, await publicIdOf(member.id), { reason: "account_review" });
    const maturesOn = opened.certificate!.maturesOn!;
    for (let day = calendarDate.addDays("2027-01-04", 1); day <= maturesOn; day = calendarDate.addDays(day, 1)) {
      await clock.moveTo(calendarDate.momentOf(day, 1));
      await runCertificateJobs();
    }
    expect((await Notification.findOne({ kind: NotificationKind.CertificatePaidOut }).lean())).toBeTruthy();
    expect((await money(member.checking.id)).balanceCents).toBeGreaterThan(100000 + 500_00);
  }, 600_000);
});

describe("revoking a member's sessions (STAFF-007, D73)", () => {
  it("ends every session, emails and notifies once; a second request ends nothing and sends nothing; the member can sign in again", async () => {
    const { member, memberId, support } = await setUp();
    await signInWith(member.email, PASSWORD);
    const first = await revokeSessions(support, memberId, { reason: "member_request" });
    expect([first.status, first.data]).toEqual([200, { sessionsEnded: 2 }]);
    expect(await Session.countDocuments({ subjectId: member.id, revokedReason: SessionRevokedReason.RevokedByStaff })).toBe(2);
    expect((await accountsSeenBy(member)).status).toBe(401);
    const second = await revokeSessions(support, memberId, { reason: "member_request" });
    expect(second.data).toEqual({ sessionsEnded: 0 });
    expect(await Notification.countDocuments({ kind: NotificationKind.SignedOutByStaff })).toBe(1);
    expect((await Notification.findOne({ kind: NotificationKind.SignedOutByStaff }).lean())!.title).toBe("Signed out of all devices by Stallion Crest");
    expect((await emailsTo(member.email)).filter(({ subject }) => subject?.includes("Signed out of all devices"))).toHaveLength(1);
    expect((await AuditLog.find({ action: AuditAction.StaffMemberSessionsRevoked }).sort({ seq: 1 }).lean()).map(({ details, outcome }) => [details!.sessionsEnded, outcome])).toEqual([[2, AuditOutcome.Success], [0, AuditOutcome.Success]]);
    expect((await Member.findById(member.id).lean())!.status).toBe(MemberStatus.Active);
    expect((await signInWith(member.email, PASSWORD)).status).toBe(200);
  }, TIMEOUT);
});
