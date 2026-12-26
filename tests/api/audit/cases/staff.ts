import { expect } from "vitest";
import { GET as auditActors } from "@/app/api/v1/staff/audit/actors/route";
import { GET as auditPage } from "@/app/api/v1/staff/audit/route";
import { POST as setupConfirm } from "@/app/api/v1/staff/auth/mfa-setup/confirm/route";
import { POST as setupStart } from "@/app/api/v1/staff/auth/mfa-setup/route";
import { POST as staffRefresh } from "@/app/api/v1/staff/auth/refresh/route";
import { POST as staffSignOut } from "@/app/api/v1/staff/auth/sign-out/route";
import { GET as staffMe } from "@/app/api/v1/staff/me/route";
import { GET as waitingRoute } from "@/app/api/v1/staff/check-deposits/waiting/route";
import { GET as queueRoute } from "@/app/api/v1/staff/check-deposits/route";
import { GET as staffDepositRoute } from "@/app/api/v1/staff/check-deposits/[id]/route";
import { AuditAction } from "@/lib/server/audit/enum";
import { JournalType } from "@/lib/server/ledger/enum";
import { Journal } from "@/lib/server/ledger/entity";
import Session from "@/lib/server/session/entity";
import Staff from "@/lib/server/staff/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { ANONYMOUS, staffActor, STAFF_NOTE, type Probe } from "../../../support/audit-coverage";
import { reach } from "../../../support/audit-coverage";
import { approveCash, cancelCash, cashList, cashOf, cashQuote, deposit as cashDeposit, postCash, rejectCash, withdrawal } from "../../../support/cash";
import { approve, claim, reject, submitDeposit } from "../../../support/checks";
import { addPayee, payBill } from "../../../support/payees";
import { runThrough } from "../../../support/external";
import { call, CookieJar, type CallOptions } from "../../../support/http";
import {
  approveReversal, cancelReversal, creditDispute, disputeQueue, forCreditUnion, forMember, quoteReversal, referenceOf, rejectReversal, requestReversal,
  resolveDispute, reversalOf, reversals, staffDispute, submitDispute,
} from "../../../support/reversals";
import { createSignedInStaff, createStaff, forgetLastCode, STAFF_PASSWORD, staffSignInWith, totpCode, WRONG_PASSWORD, wrongCode } from "../../../support/security";
import { accountView, deleteMember, historyView, lockMember, overview, placeHold, publicIdOf, releaseHold, revokeSessions, search, statementView, unlockMember } from "../../../support/staff-members";
import { createPayer, payMember, sendOwn } from "../../../support/transfers";
import config from "@/lib/server/config";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { addPastActivity, finishPastActivity, pastActivityForm } from "../../../support/past-activity";
import type { Case } from "./auth";

type SignedIn = Awaited<ReturnType<typeof createSignedInStaff>>;
const tag = (probe: Probe, staff: SignedIn, session = true) => ({ headers: probe.as(staffActor(staff), { session }) });
// A request for a made-up id: its refusal has nothing to point at.
const madeUp = (probe: Probe, staff: SignedIn) => ({ headers: probe.as(staffActor(staff), { madeUp: true }) });
const read = (probe: Probe, staff: SignedIn, handler: Parameters<typeof call>[0], url: string, params?: Record<string, string>, extra: Partial<CallOptions> = {}) =>
  call(handler, url, { jar: staff.jar, ...(params && { params }), ...tag(probe, staff), ...extra });

// A member-to-member transfer of $40.00 and the staff who can act on it.
async function transferToReverse(cents = 4000) {
  await reach("2027-03-08", 10);
  const a = await createPayer("Jordan", "Sample", { checking: 300000 });
  const b = await createPayer("Riley", "Example", { checking: 300000 });
  await payMember(a, b, Math.min(cents, 50000));
  const journal = (await Journal.findOne({ type: JournalType.P2pTransfer }).sort({ _id: -1 }).lean())!;
  return { a, b, reference: journal.reference };
}
async function ownTransfer(cents: number) {
  await reach("2027-03-08", 10);
  const a = await createPayer("Jordan", "Sample", { checking: 300000 });
  await sendOwn(a, cents);
  return { a, reference: (await Journal.findOne({ type: JournalType.InternalTransfer }).sort({ _id: -1 }).lean())!.reference };
}
// A member with $3,000.00 in checking, for cash at the counter (D104).
async function cashMember() {
  await reach("2027-03-08", 10);
  const payer = await createPayer("Jordan", "Sample", { checking: 300000 });
  return { payer, member: await publicIdOf(payer.id), checking: payer.checking.publicId! };
}
// A $1,200.00 withdrawal waiting for a Manager (deposits post at once).
async function cashWaiting(by: SignedIn) {
  const { member, checking } = await cashMember();
  const { data } = await postCash(by, withdrawal(member, checking, 120000));
  return { id: data.request.id as string };
}
// A $60.00 bill payment past its return day, disputed by the member (E9).
async function disputed() {
  await reach("2027-03-09", 10);
  const member = await createPayer("Jordan", "Sample", { checking: 56000 });
  const { payee } = await addPayee(member, ["velmorra-electric", "4410"]);
  const sent = await payBill(member, payee.id, 6000);
  await runThrough(sent.transfer.reference, "returned");
  const journal = (await Journal.findOne({ type: JournalType.Billpay }).sort({ _id: -1 }).lean())!;
  await reach("2027-03-20", 10);
  const { data } = await submitDispute(member, { accountId: member.checking.publicId!, reference: journal.reference, reason: "not_received", amountCents: 6000, description: "The biller says it never arrived." });
  return { member, id: data.dispute.id as string };
}
const deposit = async () => {
  const member = await createPayer();
  const { deposit: made } = await submitDeposit(member, 120000);
  return { member, id: made!.id };
};

export const staffCases: Record<string, Case> = {
  // ----- Staff sign-in (1B) -----
  "POST /api/v1/staff/auth/sign-in": async (probe) => {
    const fresh = await createStaff(StaffRole.Teller);
    const freshActor = staffActor(fresh);
    // First sign-in: two-factor must be set up first.
    const { default: signIn } = await import("@/app/api/v1/staff/auth/sign-in/route").then((module) => ({ default: module.POST }));
    const post = (body: unknown, jar: CookieJar, headers: Record<string, string>) => call(signIn, "/api/v1/staff/auth/sign-in", { method: "POST", body, jar, headers });
    expect((await post({ email: fresh.email, password: STAFF_PASSWORD }, new CookieJar(), probe.as({ ...ANONYMOUS }, { session: false, by: {} }))).status).toBe(200);
    const done = await createSignedInStaff(StaffRole.Support);
    // With two-factor: the code step next; a wrong password; then locked.
    expect((await post({ email: done.email, password: STAFF_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false }))).status).toBe(200);
    expect((await post({ email: done.email, password: WRONG_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false }))).status).toBe(401);
    for (let i = 2; i < config.lockout.maxFailures; i++) await post({ email: done.email, password: WRONG_PASSWORD }, new CookieJar(), {});
    expect((await post({ email: done.email, password: WRONG_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false }))).status).toBe(401);
    void freshActor;
  },
  "POST /api/v1/staff/auth/mfa": async (probe) => {
    const staff = await createSignedInStaff(StaffRole.Teller);
    const jar = new CookieJar();
    await staffSignInWith(staff.email, STAFF_PASSWORD, jar);
    const { POST: mfa } = await import("@/app/api/v1/staff/auth/mfa/route");
    expect((await call(mfa, "/api/v1/staff/auth/mfa", { method: "POST", body: { code: wrongCode(staff.key) }, jar, headers: probe.as(ANONYMOUS, { session: false }) })).status).toBe(400);
    await forgetLastCode();
    expect((await call(mfa, "/api/v1/staff/auth/mfa", { method: "POST", body: { code: totpCode(staff.key) }, jar, headers: probe.as(staffActor(staff)) })).status).toBe(200);
    // A staff member from before Phase 6B gets a public id at sign-in (D78).
    await Staff.collection.updateOne({ email: staff.email }, { $unset: { publicId: "" } });
    const again = new CookieJar();
    await staffSignInWith(staff.email, STAFF_PASSWORD, again);
    await forgetLastCode();
    expect((await call(mfa, "/api/v1/staff/auth/mfa", { method: "POST", body: { code: staff.recoveryCodes[0] }, jar: again, headers: probe.as(staffActor(staff), { by: { [AuditAction.RecoveryCodeUsed]: ANONYMOUS } }) })).status).toBe(200);
  },
  "POST /api/v1/staff/auth/mfa-setup": async (probe) => {
    const fresh = await createStaff(StaffRole.Teller);
    const jar = new CookieJar();
    await staffSignInWith(fresh.email, STAFF_PASSWORD, jar);
    expect((await call(setupStart, "/api/v1/staff/auth/mfa-setup", { method: "POST", jar, headers: probe.as(ANONYMOUS, { session: false }) })).status).toBe(200);
  },
  "POST /api/v1/staff/auth/mfa-setup/confirm": async (probe) => {
    const fresh = await createStaff(StaffRole.Teller);
    const jar = new CookieJar();
    await staffSignInWith(fresh.email, STAFF_PASSWORD, jar);
    const { key } = (await call(setupStart, "/api/v1/staff/auth/mfa-setup", { method: "POST", jar })).body.data as { key: string };
    expect((await call(setupConfirm, "/api/v1/staff/auth/mfa-setup/confirm", { method: "POST", body: { code: wrongCode(key) }, jar, headers: probe.as(ANONYMOUS, { session: false }) })).status).toBe(400);
    // Two-factor is on before the session exists.
    expect((await call(setupConfirm, "/api/v1/staff/auth/mfa-setup/confirm", { method: "POST", body: { code: totpCode(key) }, jar, headers: probe.as(staffActor(fresh), { by: { [AuditAction.MfaEnabled]: ANONYMOUS } }) })).status).toBe(200);
  },
  "POST /api/v1/staff/auth/refresh": async (probe) => {
    const staff = await createSignedInStaff(StaffRole.Teller);
    const before = staff.jar.get("sc_staff_rt")!;
    expect((await call(staffRefresh, "/api/v1/staff/auth/refresh", { method: "POST", jar: staff.jar, headers: probe.as(staffActor(staff)) })).status).toBe(200);
    const unknown = new CookieJar();
    unknown.set("sc_staff_rt", "a".repeat(43));
    expect((await call(staffRefresh, "/api/v1/staff/auth/refresh", { method: "POST", jar: unknown, headers: probe.as(ANONYMOUS, { session: false }) })).status).toBe(401);
    await Session.collection.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });
    const stolen = new CookieJar();
    stolen.set("sc_staff_rt", before);
    expect((await call(staffRefresh, "/api/v1/staff/auth/refresh", { method: "POST", jar: stolen, headers: probe.as(staffActor(staff)) })).status).toBe(401);
    // Past its idle time.
    const idle = await createSignedInStaff(StaffRole.Teller);
    await Session.collection.updateMany({ subjectId: (await Staff.findOne({ email: idle.email }).lean())!._id }, { $set: { lastUsedAt: new Date(Date.now() - 24 * 3600_000) } });
    expect((await call(staffRefresh, "/api/v1/staff/auth/refresh", { method: "POST", jar: idle.jar, headers: probe.as(staffActor(idle)) })).status).toBe(401);
  },
  "POST /api/v1/staff/auth/sign-out": async (probe) => {
    const staff = await createSignedInStaff(StaffRole.Teller);
    expect((await call(staffSignOut, "/api/v1/staff/auth/sign-out", { method: "POST", jar: staff.jar, headers: probe.as(staffActor(staff)) })).status).toBe(200);
  },
  "GET /api/v1/staff/me": async (probe) => {
    const staff = await createSignedInStaff(StaffRole.Teller);
    expect((await read(probe, staff, staffMe, "/api/v1/staff/me")).status).toBe(200);
  },

  // ----- Check deposits (5B, D79) -----
  "GET /api/v1/staff/check-deposits": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    await deposit();
    expect((await read(probe, teller, queueRoute, "/api/v1/staff/check-deposits")).status).toBe(200);
    expect((await read(probe, support, queueRoute, "/api/v1/staff/check-deposits")).status).toBe(403);
  },
  "GET /api/v1/staff/check-deposits/waiting": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    expect((await read(probe, teller, waitingRoute, "/api/v1/staff/check-deposits/waiting")).status).toBe(200);
    expect((await read(probe, support, waitingRoute, "/api/v1/staff/check-deposits/waiting")).status).toBe(403);
  },
  "GET /api/v1/staff/check-deposits/[id]": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { id } = await deposit();
    expect((await read(probe, teller, staffDepositRoute, `/api/v1/staff/check-deposits/${id}`, { id })).status).toBe(200);
    expect((await read(probe, support, staffDepositRoute, `/api/v1/staff/check-deposits/${id}`, { id })).status).toBe(403);
  },
  "POST /api/v1/staff/check-deposits/[id]/claim": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { id } = await deposit();
    expect((await claim(teller, id, tag(probe, teller))).status).toBe(200);
    expect((await claim(other, id, tag(probe, other))).status).toBe(409);
    expect((await claim(support, id, tag(probe, support))).status).toBe(403);
  },
  "POST /api/v1/staff/check-deposits/[id]/approve": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { id } = await deposit();
    expect((await approve(teller, id, 120000, tag(probe, teller))).status).toBe(409);
    await claim(teller, id);
    expect((await approve(teller, id, 120000, tag(probe, teller))).status).toBe(200);
    expect((await approve(support, id, 120000, tag(probe, support))).status).toBe(403);
  },
  "POST /api/v1/staff/check-deposits/[id]/reject": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { id } = await deposit();
    expect((await reject(teller, id, { reason: "not_endorsed" }, tag(probe, teller))).status).toBe(409);
    await claim(teller, id);
    expect((await reject(teller, id, { reason: "other", note: STAFF_NOTE }, tag(probe, teller))).status).toBe(200);
    expect((await reject(support, id, { reason: "not_endorsed" }, tag(probe, support))).status).toBe(403);
  },

  // ----- Members, holds, locks (6A) -----
  "GET /api/v1/staff/members": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    await createPayer("Jordan", "Sample");
    expect((await search(support, { q: "Sample" }, tag(probe, support))).status).toBe(200);
    expect((await search(support, { q: "ab" }, tag(probe, support))).status).toBe(400);
  },
  "GET /api/v1/staff/members/[publicId]": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const member = await createPayer();
    expect((await overview(support, await publicIdOf(member.id), tag(probe, support))).status).toBe(200);
    expect((await overview(support, "MZZZZZZZZZZZZZZZ", madeUp(probe, support))).status).toBe(404);
  },
  "GET /api/v1/staff/members/[publicId]/accounts/[accountId]": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const member = await createPayer();
    const publicId = await publicIdOf(member.id);
    expect((await accountView(support, publicId, member.checking.publicId!, tag(probe, support))).status).toBe(200);
    expect((await accountView(support, publicId, "AZZZZZZZZZZZZZZZ", madeUp(probe, support))).status).toBe(404);
  },
  "GET /api/v1/staff/members/[publicId]/accounts/[accountId]/transactions": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const member = await createPayer();
    const publicId = await publicIdOf(member.id);
    expect((await historyView(support, publicId, member.checking.publicId!, "", tag(probe, support))).status).toBe(200);
    expect((await historyView(support, publicId, "AZZZZZZZZZZZZZZZ", "", madeUp(probe, support))).status).toBe(404);
  },
  "GET /api/v1/staff/members/[publicId]/accounts/[accountId]/statements/[period]": async (probe) => {
    await reach("2027-02-10", 10);
    const support = await createSignedInStaff(StaffRole.Support);
    const member = await createPayer();
    await reach("2027-03-08", 10);
    const publicId = await publicIdOf(member.id);
    expect((await statementView(support, publicId, member.checking.publicId!, "2027-02", tag(probe, support))).status).toBe(200);
    expect((await statementView(support, publicId, "AZZZZZZZZZZZZZZZ", "2027-02", madeUp(probe, support))).status).toBe(404);
  },
  "POST /api/v1/staff/members/[publicId]/holds": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const member = await createPayer("Jordan", "Sample", { checking: 100000 });
    const publicId = await publicIdOf(member.id);
    const body = { accountId: member.checking.publicId, amountCents: 30000, reason: "other", note: STAFF_NOTE };
    expect((await placeHold(teller, publicId, body, tag(probe, teller))).status).toBe(201);
    expect((await placeHold(teller, publicId, { ...body, amountCents: 10_000_000 }, tag(probe, teller))).status).toBe(422);
    expect((await placeHold(support, publicId, body, tag(probe, support))).status).toBe(403);
  },
  // Owner, 2026-12-25: past activity, Managers only.
  "GET /api/v1/staff/members/[publicId]/past-activity": async (probe) => {
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer("Jordan", "Sample", { checking: 0, savings: 0 });
    const publicId = await publicIdOf(member.id);
    expect((await pastActivityForm(manager, publicId, tag(probe, manager))).status).toBe(200);
    expect((await pastActivityForm(manager, "zzzzzzzzzzzzzzzz", madeUp(probe, manager))).status).toBe(404);
    expect((await pastActivityForm(teller, publicId, tag(probe, teller))).status).toBe(403);
  },
  "POST /api/v1/staff/members/[publicId]/past-activity": async (probe) => {
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer("Jordan", "Sample", { checking: 0, savings: 0 });
    const publicId = await publicIdOf(member.id);
    const body = { accountId: member.checking.publicId, direction: "credit", amountCents: 250000, date: calendarDate.addDays(calendarDate.today(), -30), description: "Payroll" };
    expect((await addPastActivity(manager, publicId, body, tag(probe, manager))).status).toBe(201);
    expect((await addPastActivity(manager, publicId, { ...body, direction: "debit", amountCents: 9_000_000 }, tag(probe, manager))).status).toBe(422);
    expect((await addPastActivity(teller, publicId, body, tag(probe, teller))).status).toBe(403);
  },
  "POST /api/v1/staff/members/[publicId]/past-activity/finish": async (probe) => {
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer("Jordan", "Sample", { checking: 0, savings: 0 });
    const publicId = await publicIdOf(member.id);
    const accountId = member.checking.publicId;
    await addPastActivity(manager, publicId, { accountId, direction: "credit", amountCents: 1000, date: calendarDate.addDays(calendarDate.today(), -10), description: "Payroll" });
    expect((await finishPastActivity(teller, publicId, { accountId }, tag(probe, teller))).status).toBe(403);
    expect((await finishPastActivity(manager, publicId, { accountId }, tag(probe, manager))).status).toBe(200);
    expect((await finishPastActivity(manager, publicId, { accountId: "zzzzzzzzzzzzzzzz" }, tag(probe, manager))).status).toBe(404);
  },
  "POST /api/v1/staff/members/[publicId]/holds/[holdId]/release": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const member = await createPayer("Jordan", "Sample", { checking: 100000 });
    const publicId = await publicIdOf(member.id);
    const placed = await placeHold(teller, publicId, { accountId: member.checking.publicId, amountCents: 30000, reason: "account_review" });
    const holdOf = placed.data!.hold.id!;
    expect((await releaseHold(teller, publicId, holdOf, { reason: "other", note: STAFF_NOTE }, tag(probe, teller))).status).toBe(200);
    expect((await releaseHold(teller, publicId, holdOf, { reason: "resolved" }, tag(probe, teller))).status).toBe(409);
    expect((await releaseHold(support, publicId, holdOf, { reason: "resolved" }, tag(probe, support))).status).toBe(403);
    // A check deposit's hold, early (D70).
    const { member: depositor, id } = await deposit();
    await claim(teller, id);
    await approve(teller, id, 120000);
    const { default: Hold } = await import("@/lib/server/hold/entity");
    const { HoldReason } = await import("@/lib/server/hold/enum");
    const holdId = (await Hold.findOne({ reason: HoldReason.CheckDeposit }).lean())!.publicId!;
    expect((await releaseHold(teller, await publicIdOf(depositor.id), holdId, { reason: "funds_verified" }, tag(probe, teller))).status).toBe(200);
  },
  "POST /api/v1/staff/members/[publicId]/lock": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer();
    const publicId = await publicIdOf(member.id);
    expect((await lockMember(support, publicId, { reason: "other", note: STAFF_NOTE }, tag(probe, support))).status).toBe(200);
    expect((await lockMember(support, publicId, { reason: "suspected_fraud" }, tag(probe, support))).status).toBe(200);
    expect((await lockMember(teller, publicId, { reason: "suspected_fraud" }, tag(probe, teller))).status).toBe(403);
    expect((await lockMember(support, "MZZZZZZZZZZZZZZZ", { reason: "suspected_fraud" }, madeUp(probe, support))).status).toBe(404);
  },
  "POST /api/v1/staff/members/[publicId]/delete": async (probe) => {
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const publicId = await publicIdOf((await createPayer("Jordan", "Sample")).id);
    // Its record names no member: the member is gone (owner, 2026-12-26).
    expect((await deleteMember(manager, publicId, { reason: "member_request" }, madeUp(probe, manager))).status).toBe(200);
    // After it: records about the member from before are emptied.
    expect((await deleteMember(teller, publicId, { reason: "member_request" }, tag(probe, teller))).status).toBe(403);
    expect((await deleteMember(manager, "MZZZZZZZZZZZZZZZ", { reason: "member_request" }, madeUp(probe, manager))).status).toBe(404);
  },
  "POST /api/v1/staff/members/[publicId]/unlock": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer();
    const publicId = await publicIdOf(member.id);
    await lockMember(support, publicId, { reason: "suspected_fraud" });
    expect((await unlockMember(support, publicId, { reason: "resolved" }, tag(probe, support))).status).toBe(200);
    expect((await unlockMember(teller, publicId, { reason: "resolved" }, tag(probe, teller))).status).toBe(403);
    expect((await unlockMember(support, "MZZZZZZZZZZZZZZZ", { reason: "resolved" }, madeUp(probe, support))).status).toBe(404);
  },
  "POST /api/v1/staff/members/[publicId]/sessions/revoke": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer();
    const publicId = await publicIdOf(member.id);
    expect((await revokeSessions(support, publicId, { reason: "member_request" }, tag(probe, support))).status).toBe(200);
    expect((await revokeSessions(teller, publicId, { reason: "member_request" }, tag(probe, teller))).status).toBe(403);
    expect((await revokeSessions(support, "MZZZZZZZZZZZZZZZ", { reason: "member_request" }, madeUp(probe, support))).status).toBe(404);
  },

  // ----- Reversals (D75) -----
  "GET /api/v1/staff/reversals/quote": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { reference } = await transferToReverse();
    expect((await quoteReversal(teller, reference, tag(probe, teller))).status).toBe(200);
    expect((await quoteReversal(teller, "JZZZZZZZZZZZ", madeUp(probe, teller))).status).toBe(404);
    expect((await quoteReversal(support, reference, tag(probe, support))).status).toBe(403);
  },
  "POST /api/v1/staff/reversals": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { reference } = await transferToReverse();
    expect((await requestReversal(teller, { reference, reason: "other", note: STAFF_NOTE }, tag(probe, teller))).status).toBe(201);
    expect((await requestReversal(teller, { reference, reason: "posted_in_error" }, tag(probe, teller))).status).toBe(409);
    expect((await requestReversal(support, { reference, reason: "posted_in_error" }, tag(probe, support))).status).toBe(403);
    const big = await ownTransfer(120000);
    expect((await requestReversal(teller, { reference: big.reference, reason: "member_request" }, tag(probe, teller))).status).toBe(202);
  },
  "GET /api/v1/staff/reversals": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    expect((await reversals(teller, {}, tag(probe, teller))).status).toBe(200);
    expect((await reversals(support, {}, tag(probe, support))).status).toBe(403);
  },
  "GET /api/v1/staff/reversals/[id]": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const big = await ownTransfer(120000);
    const { data } = await requestReversal(teller, { reference: big.reference, reason: "member_request" });
    expect((await reversalOf(teller, data.request.id, tag(probe, teller))).status).toBe(200);
    expect((await reversalOf(teller, "RZZZZZZZZZZZZZZZ", madeUp(probe, teller))).status).toBe(404);
    expect((await reversalOf(support, data.request.id, tag(probe, support))).status).toBe(403);
  },
  "POST /api/v1/staff/reversals/[id]/approve": async (probe) => {
    const first = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const second = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const big = await ownTransfer(120000);
    const { data } = await requestReversal(first, { reference: big.reference, reason: "member_request" });
    expect((await approveReversal(first, data.request.id, {}, tag(probe, first))).status).toBe(403);
    expect((await approveReversal(teller, data.request.id, {}, tag(probe, teller))).status).toBe(403);
    expect((await approveReversal(second, data.request.id, { note: STAFF_NOTE }, tag(probe, second))).status).toBe(200);
  },
  "POST /api/v1/staff/reversals/[id]/reject": async (probe) => {
    const first = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const second = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const big = await ownTransfer(150000);
    const { data } = await requestReversal(first, { reference: big.reference, reason: "member_request" });
    expect((await rejectReversal(teller, data.request.id, { reason: "not_justified" }, tag(probe, teller))).status).toBe(403);
    expect((await rejectReversal(second, data.request.id, { reason: "other", note: STAFF_NOTE }, tag(probe, second))).status).toBe(200);
    expect((await rejectReversal(second, data.request.id, { reason: "not_justified" }, tag(probe, second))).status).toBe(409);
  },
  "POST /api/v1/staff/reversals/[id]/cancel": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const big = await ownTransfer(120000);
    const { data } = await requestReversal(teller, { reference: big.reference, reason: "member_request" });
    expect((await cancelReversal(other, data.request.id, {}, tag(probe, other))).status).toBe(403);
    expect((await cancelReversal(support, data.request.id, {}, tag(probe, support))).status).toBe(403);
    expect((await cancelReversal(teller, data.request.id, {}, tag(probe, teller))).status).toBe(200);
  },

  // ----- Disputes (D77) -----
  "GET /api/v1/staff/disputes": async (probe) => {
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    await disputed();
    expect((await disputeQueue(admin, {}, tag(probe, admin))).status).toBe(200);
    expect((await disputeQueue(teller, {}, tag(probe, teller))).status).toBe(403);
  },
  "GET /api/v1/staff/disputes/[id]": async (probe) => {
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { id } = await disputed();
    expect((await staffDispute(admin, id, tag(probe, admin))).status).toBe(200);
    expect((await staffDispute(admin, "DZZZZZZZZZZZZZZZ", madeUp(probe, admin))).status).toBe(404);
    expect((await staffDispute(teller, id, tag(probe, teller))).status).toBe(403);
  },
  "POST /api/v1/staff/disputes/[id]/provisional-credit": async (probe) => {
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { id } = await disputed();
    expect((await creditDispute(admin, id, { reason: "other", note: STAFF_NOTE }, tag(probe, admin))).status).toBe(200);
    expect((await creditDispute(admin, id, { reason: "investigation_ongoing" }, tag(probe, admin))).status).toBe(409);
    expect((await creditDispute(teller, id, { reason: "investigation_ongoing" }, tag(probe, teller))).status).toBe(403);
  },
  "POST /api/v1/staff/disputes/[id]/resolve": async (probe) => {
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { id } = await disputed();
    expect((await resolveDispute(admin, id, { ...forMember, note: STAFF_NOTE }, tag(probe, admin))).status).toBe(200);
    expect((await resolveDispute(admin, id, forCreditUnion, tag(probe, admin))).status).toBe(409);
    expect((await resolveDispute(teller, id, forMember, tag(probe, teller))).status).toBe(403);
    const other = await disputed();
    expect((await resolveDispute(admin, other.id, forCreditUnion, tag(probe, admin))).status).toBe(200);
  },

  // ----- Cash at the counter (D104-D110) -----
  "GET /api/v1/staff/cash/quote": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { member } = await cashMember();
    expect((await cashQuote(teller, { member }, tag(probe, teller))).status).toBe(200);
    expect((await cashQuote(teller, { member: "zzzzzzzzzzzzzzzz" }, madeUp(probe, teller))).status).toBe(404);
    expect((await cashQuote(support, { member }, tag(probe, support))).status).toBe(403);
  },
  "POST /api/v1/staff/cash": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { member, checking } = await cashMember();
    expect((await postCash(teller, cashDeposit(member, checking, 50000, { note: STAFF_NOTE }), tag(probe, teller))).status).toBe(201);
    expect((await postCash(teller, withdrawal(member, checking, 120000), tag(probe, teller))).status).toBe(202);
    expect((await postCash(teller, withdrawal(member, checking, 900000), tag(probe, teller))).status).toBe(422);
    expect((await postCash(support, cashDeposit(member, checking, 100), tag(probe, support))).status).toBe(403);
  },
  "GET /api/v1/staff/cash": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    expect((await cashList(teller, {}, tag(probe, teller))).status).toBe(200);
    expect((await cashList(teller, { view: "queue" }, tag(probe, teller))).status).toBe(403);
    expect((await cashList(support, {}, tag(probe, support))).status).toBe(403);
  },
  "GET /api/v1/staff/cash/[id]": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { id } = await cashWaiting(teller);
    expect((await cashOf(teller, id, tag(probe, teller))).status).toBe(200);
    expect((await cashOf(teller, "zzzzzzzzzzzzzzzz", madeUp(probe, teller))).status).toBe(404);
    expect((await cashOf(support, id, tag(probe, support))).status).toBe(403);
  },
  "POST /api/v1/staff/cash/[id]/approve": async (probe) => {
    const first = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const second = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { id } = await cashWaiting(first);
    expect((await approveCash(first, id, {}, tag(probe, first))).status).toBe(403);
    expect((await approveCash(teller, id, {}, tag(probe, teller))).status).toBe(403);
    expect((await approveCash(second, id, { note: STAFF_NOTE }, tag(probe, second))).status).toBe(200);
  },
  "POST /api/v1/staff/cash/[id]/reject": async (probe) => {
    const first = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const second = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { id } = await cashWaiting(first);
    expect((await rejectCash(teller, id, { reason: "not_justified" }, tag(probe, teller))).status).toBe(403);
    expect((await rejectCash(second, id, { reason: "other", note: STAFF_NOTE }, tag(probe, second))).status).toBe(200);
    expect((await rejectCash(second, id, { reason: "not_justified" }, tag(probe, second))).status).toBe(409);
  },
  "POST /api/v1/staff/cash/[id]/cancel": async (probe) => {
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const { id } = await cashWaiting(teller);
    expect((await cancelCash(other, id, {}, tag(probe, other))).status).toBe(403);
    expect((await cancelCash(support, id, {}, tag(probe, support))).status).toBe(403);
    expect((await cancelCash(teller, id, {}, tag(probe, teller))).status).toBe(200);
  },

  // ----- The audit log viewer (D78) -----
  "GET /api/v1/staff/audit": async (probe) => {
    const support = await createSignedInStaff(StaffRole.Support);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const adminId = (await Staff.findOne({ email: admin.email }).lean())!.publicId!;
    expect((await read(probe, admin, auditPage, "/api/v1/staff/audit?outcome=success")).status).toBe(200);
    expect((await read(probe, support, auditPage, `/api/v1/staff/audit?actor=${adminId}`)).status).toBe(403);
    expect((await read(probe, teller, auditPage, "/api/v1/staff/audit")).status).toBe(403);
  },
  "GET /api/v1/staff/audit/actors": async (probe) => {
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    expect((await read(probe, admin, auditActors, "/api/v1/staff/audit/actors")).status).toBe(200);
    expect((await read(probe, teller, auditActors, "/api/v1/staff/audit/actors")).status).toBe(403);
  },
};

export { referenceOf };
