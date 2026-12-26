import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GET as staffMe } from "@/app/api/v1/staff/me/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditOutcome } from "@/lib/server/audit/enum";
import { CheckDeposit } from "@/lib/server/check-deposit/entity";
import Member from "@/lib/server/member/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { approveCash, cancelCash, cashList, cashOf, cashQuote, deposit, postCash, rejectCash, withdrawal } from "../../support/cash";
import { approveDeposit, submitDeposit } from "../../support/checks";
import { goTo, link } from "../../support/external";
import { call, CookieJar } from "../../support/http";
import { createSignedInStaff, exhaust } from "../../support/security";
import { accountView, historyView, lockMember, overview, placeHold, publicIdOf, releaseHold, revokeSessions, search, statementView, unlockMember } from "../../support/staff-members";
import { createPayer, sendOwn } from "../../support/transfers";

const TIMEOUT = 120_000;
const audits = (action: AuditAction) => AuditLog.find({ action }).sort({ seq: 1 }).lean();
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

// Every field name a staff answer may carry (D68). A new field fails here
// until it is added on purpose.
const ALLOWED = new Set([
  // search
  "members", "members.id", "members.firstName", "members.lastName", "members.memberNumber", "members.maskedEmail", "members.status", "members.joinedOn", "nextCursor",
  // the member page
  "member", "member.id", "member.firstName", "member.lastName", "member.memberNumber", "member.email", "member.phone", "member.status", "member.joinedOn", "member.twoStepOn", "member.activeSessions",
  // Phase 7B (D99): exactly what the owner approved, 2026-12-21.
  "member.ssnLast4", "member.citizenship", "member.employmentStatus", "member.occupation", "member.eligibility",
  "member.address", "member.address.line1", "member.address.line2", "member.address.city", "member.address.state", "member.address.zip",
  "member.lock", "member.lock.at", "member.lock.by", "member.lock.reason", "member.lock.note",
  "accounts", "account", "cards", "checkDeposits", "schedules", "payees", "today", "interest", "statements",
  "interest.rateBps", "interest.apyBps", "interest.earnedThisMonthCents", "interest.paidThisYearCents", "interest.paidSoFarCents",
  ...["accounts", "account"].flatMap((at) =>
    ["id", "type", "maskedNumber", "status", "balanceCents", "holdsCents", "availableCents", "interestRateBps", "overdraftProtection", "openedOn", "certificate", "certificate.maturesOn", "certificate.closedOn", "holds",
      ...["id", "accountId", "kind", "fromOtherBank", "collectsOn", "status", "amountCents", "releaseOn", "releasable", "staffReason", "note", "placedBy", "placedAt", "endedAt"].map((field) => `holds.${field}`)].map((field) => `${at}.${field}`),
  ),
  "cards.id", "cards.last4", "cards.expMonth", "cards.expYear", "cards.status", "cards.lostOn", "cards.accountMaskedNumber",
  "checkDeposits.id", "checkDeposits.status", "checkDeposits.amountCents", "checkDeposits.account", "checkDeposits.account.id", "checkDeposits.account.type", "checkDeposits.account.maskedNumber", "checkDeposits.submittedAt",
  "checkDeposits.steps", "checkDeposits.steps.at", "checkDeposits.steps.status", "checkDeposits.rejectReason", "checkDeposits.firstReleaseOn", "checkDeposits.firstReleaseCents", "checkDeposits.secondReleaseOn",
  // history and statements
  "transactions", "transactions.reference", "transactions.type", "transactions.memo", "transactions.direction", "transactions.amountCents", "transactions.balanceAfterCents", "transactions.effectiveDate", "transactions.postedAt",
  // Phase 6B (D75, D76): reversed or a reversal, the dispute that counts, and whether staff may reverse it.
  "transactions.reversedBy", "transactions.reverses", "transactions.dispute", "transactions.dispute.id", "transactions.dispute.status", "transactions.reversible",
  "matchCount", "exportLimit", "types", "period", "startDate", "endDate", "openingBalanceCents", "creditsCents", "debitsCents", "closingBalanceCents", "memberName", "fee",
  "statements.period", "statements.startDate", "statements.endDate", "statements.openingBalanceCents", "statements.creditsCents", "statements.debitsCents", "statements.closingBalanceCents",
  "account.member", "member.status",
  // holds, locks, sign-outs
  "hold", ...["id", "accountId", "kind", "fromOtherBank", "collectsOn", "status", "amountCents", "releaseOn", "releasable", "staffReason", "note", "placedBy", "placedAt", "endedAt"].map((field) => `hold.${field}`), "availableCents",
  "changed", "status", "sessionsEnded",
  // /staff/me; from 6B the navigation by role (design.md), owner approved 2026-12-20
  "name", "role", "reviewsCheckDeposits", "tools", "tools.members", "tools.checkDeposits", "tools.holds", "tools.lock", "tools.revokeSessions",
  "tools.reversals", "tools.approveReversals", "tools.disputes", "tools.audit",
  // Phase 7C (D108-D110): cash at the counter, exactly these (owner, Phase 7C prompt).
  "tools.cash", "tools.approveCash",
  // Owner, 2026-12-25: past activity.
  "tools.pastActivity",
  // Owner, 2026-12-26: delete a member.
  "tools.deleteMember",
  ...["request", "requests"].flatMap((at) => [
    at,
    ...["id", "status", "direction", "amountCents", "member", "member.id", "member.name", "account", "account.id", "account.type", "account.masked", "note", "idChecked", "requestedBy", "requestedByRole", "requestedAt",
      "needsSecondApprover", "postedBeforeCents", "approvedBy", "approvalNote", "rejectedBy", "rejectReason", "rejectNote", "decidedAt", "reference", "postedOn", "canApprove", "canCancel", "isMine"].map((field) => `${at}.${field}`),
  ]),
  "count", "waiting", "today.depositedCents", "today.withdrawnCents", "today.differenceCents", "today.scope",
  "effect", "effect.availableBeforeCents", "effect.availableAfterCents", "effect.accountStatus",
  "member.name", "accounts.masked", "limits", ...["deposit", "withdrawal"].flatMap((way) => [`limits.${way}`, ...["perRequestCents", "perDayCents", "secondApproverFromCents"].map((field) => `limits.${way}.${field}`)]), "approver",
]);
// Never, under any name (D68).
const FORBIDDEN = /password|secret|totp|recovery|pin|refresh|token|session(?!s)|family|device|code|accountNumber|_id|hash/i;

function fieldsOf(value: unknown, prefix = "", out = new Set<string>()) {
  if (Array.isArray(value)) value.forEach((item) => fieldsOf(item, prefix, out));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      out.add(`${prefix}${key}`);
      fieldsOf(item, `${prefix}${key}.`, out);
    }
  }
  return out;
}

async function setUp() {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 50000 });
  const memberId = await publicIdOf(member.id);
  return { member, memberId };
}

describe("member search (STAFF-002, D67)", () => {
  it("by Member number (case, spaces, missing dash), by email (case ignored), by last name prefix with a first name; shorter refused; audited by kind and count, never the text", async () => {
    const { member, memberId } = await setUp();
    await createPayer("Riley", "Riverton");
    await createPayer("Avery", "Example");
    const teller = await createSignedInStaff(StaffRole.Teller);
    const number = member.number;
    for (const q of [number, ` ${number.toLowerCase()} `, number.replace("-", "")]) {
      const found = await search(teller, { q });
      expect(found.data!.members.map(({ id }) => id), q).toEqual([memberId]);
    }
    expect((await search(teller, { q: member.email.toUpperCase() })).data!.members.map(({ id }) => id)).toEqual([memberId]);
    expect((await search(teller, { q: "riv" })).data!.members.map(({ lastName }) => lastName)).toEqual(["Rivera", "Riverton"]);
    expect((await search(teller, { q: "Riv Jo" })).data!.members.map(({ lastName }) => lastName)).toEqual(["Rivera"]);
    expect((await search(teller, { q: "Riverton, Ri" })).data!.members.map(({ firstName }) => firstName)).toEqual(["Riley"]);
    expect((await search(teller, { q: "Nobody" })).data!.members).toEqual([]);
    const row = (await search(teller, { q: member.email })).data!.members[0];
    // Joined: the real date the membership was made, not the money clock's.
    expect(row).toEqual({ id: memberId, firstName: "Jordan", lastName: "Rivera", memberNumber: number, maskedEmail: `${member.email[0]}•••@example.com`, status: "active", joinedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    for (const q of ["Ri", "R.", "", "x".repeat(101), "a@", "Rivera; drop", "123-45-6789", "123456789"]) {
      const refused = await search(teller, { q });
      expect([refused.status, refused.body.description], q).toEqual([400, "Type at least 3 letters of a last name, a whole email address or a Member number."]);
    }
    expect((await search(teller, { q: "Rivera", page: "2" })).status).toBe(400);
    const searched = await audits(AuditAction.StaffMemberSearched);
    const done = searched.filter(({ outcome }) => outcome === AuditOutcome.Success);
    expect(done.map(({ details }) => [details!.kind, details!.results])).toEqual([
      ["member_number", 1], ["member_number", 1], ["member_number", 1], ["email", 1], ["name", 2], ["name", 1], ["name", 1], ["name", 0], ["email", 1],
    ]);
    expect(searched.filter(({ outcome }) => outcome === AuditOutcome.Failure).map(({ reason }) => reason)).toEqual(Array(9).fill("invalid_query"));
    const text = JSON.stringify(searched);
    expect(text).not.toContain(member.email);
    expect(text).not.toContain("Rivera");
    expect(text).not.toContain(number);
    // An identity number is never searched by, and never kept.
    expect(text.replace(/-/g, "")).not.toContain("123456789");
    expect(text).toContain(`${member.email[0]}•••@example.com`);
  }, TIMEOUT);

  // Phase 6B task 1a: a last name with spaces, typed whole without a comma,
  // is found as a last-name prefix too; "First Last" style and
  // "Last, First" keep working as D67 says.
  it("a last name with spaces typed whole, without a comma, finds the member; a last name then first name and Last, First still work", async () => {
    await goTo("2027-03-08", 10);
    await createPayer("Maximiliana-Josephine", "Van der Westhuizen-Okonkwo");
    await createPayer("Vanessa", "Vandermeer");
    await createPayer("Okonkwo", "Vance");
    const teller = await createSignedInStaff(StaffRole.Teller);
    const names = async (q: string) => (await search(teller, { q })).data!.members.map(({ firstName, lastName }) => `${firstName} ${lastName}`);
    expect(await names("Van der Westhuizen-Okonkwo")).toEqual(["Maximiliana-Josephine Van der Westhuizen-Okonkwo"]);
    expect(await names("van der west")).toEqual(["Maximiliana-Josephine Van der Westhuizen-Okonkwo"]);
    expect(await names("Van der Westhuizen-Okonkwo, Max")).toEqual(["Maximiliana-Josephine Van der Westhuizen-Okonkwo"]);
    // The first word as the last name, the rest as the first name (D67).
    expect(await names("Vance Okon")).toEqual(["Okonkwo Vance"]);
    expect(await names("Vandermeer Van")).toEqual(["Vanessa Vandermeer"]);
    // Either reading may match; both are listed, in the usual order.
    expect(await names("Van")).toEqual(["Maximiliana-Josephine Van der Westhuizen-Okonkwo", "Okonkwo Vance", "Vanessa Vandermeer"]);
    const searched = await audits(AuditAction.StaffMemberSearched);
    expect(JSON.stringify(searched)).not.toContain("Westhuizen");
  }, TIMEOUT);

  it("20 a page by cursor, sorted by last name then first name, case ignored; a made-up cursor is refused", async () => {
    await goTo("2027-03-08", 10);
    const names = Array.from({ length: 23 }, (_, n) => [`Name${String.fromCharCode(97 + (n % 26))}`, n % 2 ? "sampleton" : "Sampleton"]);
    for (const [first, last] of names) await createPayer(first, last);
    const support = await createSignedInStaff(StaffRole.Support);
    const first = await search(support, { q: "sampleton" });
    expect(first.data!.members).toHaveLength(20);
    const second = await search(support, { q: "sampleton", cursor: first.data!.nextCursor! });
    expect(second.data!.members).toHaveLength(3);
    expect(second.data!.nextCursor).toBeNull();
    const all = [...first.data!.members, ...second.data!.members].map(({ firstName }) => firstName);
    expect(all).toEqual([...all].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
    expect(new Set(all).size).toBe(23);
    expect((await search(support, { q: "sampleton", cursor: "bm90LWEtY3Vyc29y" })).status).toBe(400);
  }, TIMEOUT);

  it("a member without a public id (from before 6A, not signed in since) isn't listed", async () => {
    const { member } = await setUp();
    await Member.updateOne({ _id: member.id }, { $unset: { publicId: 1 } });
    const teller = await createSignedInStaff(StaffRole.Teller);
    expect((await search(teller, { q: member.email })).data!.members).toEqual([]);
  }, TIMEOUT);

  it("every role with MembersRead searches; no token and a member's token are refused; the limit isn't audited", async () => {
    const { member } = await setUp();
    for (const role of [StaffRole.Teller, StaffRole.Support, StaffRole.ComplianceAdmin]) expect((await search(await createSignedInStaff(role), { q: "Rivera" })).status).toBe(200);
    for (const jar of [member.jar, new CookieJar()]) expect((await search({ jar }, { q: "Rivera" })).status).toBe(401);
    const teller = await createSignedInStaff(StaffRole.Teller);
    await exhaust(RateLimitBucket.StaffMemberSearchAccount, sha(teller.id));
    const before = await AuditLog.countDocuments({ action: AuditAction.StaffMemberSearched });
    expect((await search(teller, { q: "Rivera" })).status).toBe(429);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffMemberSearched })).toBe(before);
  }, TIMEOUT);
});

describe("the read-only member view (STAFF-003, D68)", () => {
  it("shows the member, accounts with holds, cards, deposits, schedules and payees; audited once per open; nothing secret in any answer", async () => {
    const { member, memberId } = await setUp();
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    await link(member);
    await sendOwn(member, 100);
    const { deposit } = await submitDeposit(member, 100_00);
    await approveDeposit(admin, deposit!.id, 100_00);
    await placeHold(admin, memberId, { accountId: member.checking.publicId, amountCents: 100, reason: "other", note: "Branch asked" });

    const view = await overview(admin, memberId);
    expect(view.status).toBe(200);
    expect(view.data!.member).toMatchObject({ id: memberId, firstName: "Jordan", lastName: "Rivera", memberNumber: member.number, email: member.email, status: "active", twoStepOn: false, activeSessions: 1, lock: null });
    const checking = view.data!.accounts.find(({ id }) => id === member.checking.publicId)!;
    expect(checking.holds.map(({ kind, staffReason, note, placedBy, releasable }) => [kind, staffReason, note, placedBy, releasable]).sort()).toEqual(
      [["check_deposit", null, null, null, true], ["staff", "other", "Branch asked", "Casey P.", true]].sort(),
    );
    // A check deposit hold names the day the check is collected (D70).
    expect(checking.holds.find(({ kind }) => kind === "check_deposit")!.collectsOn).toBe((await CheckDeposit.findOne({}).lean())!.secondReleaseOn);
    expect(view.data!.cards).toHaveLength(1);
    expect(view.data!.checkDeposits).toHaveLength(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffMemberViewed, "target.id": member.id })).toBe(1);

    // Every answer, its fields against the allowed list, and no secret or
    // database id anywhere.
    type Answer = { status: number; body: { description: string; data: unknown } };
    const placed = await placeHold(admin, memberId, { accountId: member.savings.publicId, amountCents: 100, reason: "account_review" });
    const answers: Answer[] = [
      await search(admin, { q: "Rivera" }),
      view,
      await accountView(admin, memberId, member.checking.publicId!),
      await accountView(admin, memberId, member.savings.publicId!),
      await historyView(admin, memberId, member.checking.publicId!),
      placed,
    ];
    answers.push(await releaseHold(admin, memberId, placed.data!.hold.id!));
    answers.push(await revokeSessions(admin, memberId, { reason: "member_request" }));
    answers.push(await lockMember(admin, memberId, { reason: "account_review" }));
    answers.push(await overview(admin, memberId));
    answers.push(await unlockMember(admin, memberId, { reason: "resolved" }));
    answers.push(await call(staffMe, "/api/v1/staff/me", { jar: admin.jar }));
    const stored = (await Member.findById(member.id).select("+passwordHash +mfa").lean())!;
    for (const answer of answers) {
      expect(answer.status, answer.body?.description).toBeLessThan(300);
      const fields = [...fieldsOf(answer.body.data)];
      expect(fields.filter((field) => !ALLOWED.has(field)), answer.body.description).toEqual([]);
      expect(fields.filter((field) => FORBIDDEN.test(field.split(".").at(-1)!))).toEqual([]);
      const text = JSON.stringify(answer.body);
      for (const secret of [member.id, member.checking.id, member.checking.accountNumber!, member.savings.accountNumber!, stored.passwordHash]) expect(text).not.toContain(secret);
      expect(text).not.toMatch(/\b[a-f0-9]{24}\b/);
    }
  }, TIMEOUT);

  it("an account, its history with the member's own filters and paging, and a statement; each audited, filter kinds only", async () => {
    const { member, memberId } = await setUp();
    const support = await createSignedInStaff(StaffRole.Support);
    await sendOwn(member, 1234);
    const account = await accountView(support, memberId, member.checking.publicId!);
    expect(account.data!.account).toMatchObject({ id: member.checking.publicId, balanceCents: 100000 - 1234, holds: [] });
    const history = await historyView(support, memberId, member.checking.publicId!, "?search=secret%20words&minCents=1000&limit=1");
    expect(history.status).toBe(200);
    expect(history.data!.transactions).toHaveLength(0);
    const all = await historyView(support, memberId, member.checking.publicId!, "?limit=1");
    expect(all.data!.transactions[0]).toMatchObject({ amountCents: 1234, balanceAfterCents: 100000 - 1234 });
    expect(all.data!.nextCursor).not.toBeNull();
    const seen = await audits(AuditAction.StaffMemberHistoryViewed);
    expect(seen.map(({ details }) => details!.filters)).toEqual([["search", "minCents"], []]);
    expect(JSON.stringify(seen)).not.toContain("secret words");
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffMemberAccountViewed })).toBe(1);
    // A month with a statement, and one without.
    await goTo("2027-04-02", 10);
    const statement = await statementView(support, memberId, member.checking.publicId!, "2027-03");
    expect([statement.status, statement.data!.period, statement.data!.closingBalanceCents]).toEqual([200, "2027-03", 100000 - 1234]);
    expect((await statementView(support, memberId, member.checking.publicId!, "2026-01")).status).toBe(404);
    expect((await audits(AuditAction.StaffMemberStatementViewed)).map(({ outcome }) => outcome)).toEqual([AuditOutcome.Success, AuditOutcome.Failure]);
  }, TIMEOUT);

  it("a made-up id, another member's account and unknown query fields are refused and audited; a member's token is refused", async () => {
    const { member, memberId } = await setUp();
    const other = await createPayer("Riley", "Example");
    const teller = await createSignedInStaff(StaffRole.Teller);
    expect((await overview(teller, "madeupmemberid00")).status).toBe(404);
    expect((await accountView(teller, memberId, other.checking.publicId!)).status).toBe(404);
    expect((await historyView(teller, memberId, other.checking.publicId!)).status).toBe(404);
    expect((await statementView(teller, memberId, other.checking.publicId!, "2027-02")).status).toBe(404);
    expect((await call((await import("@/app/api/v1/staff/members/[publicId]/route")).GET, `/api/v1/staff/members/${memberId}?extra=1`, { jar: teller.jar, params: { publicId: memberId } })).status).toBe(400);
    const refused = await AuditLog.find({ outcome: AuditOutcome.Failure, "actor.id": teller.id }).lean();
    expect(refused.map(({ action, reason }) => [action, reason])).toEqual([
      [AuditAction.StaffMemberViewed, "not_found"],
      [AuditAction.StaffMemberAccountViewed, "not_found"],
      [AuditAction.StaffMemberHistoryViewed, "not_found"],
      [AuditAction.StaffMemberStatementViewed, "not_found"],
      [AuditAction.StaffMemberViewed, "invalid_request"],
    ]);
    for (const jar of [member.jar, new CookieJar()]) expect((await overview({ jar }, memberId)).status).toBe(401);
  }, TIMEOUT);
});

describe("the cash answers (D108-D110)", () => {
  it("every field on the allowed list, nothing secret, no database id", async () => {
    const { member, memberId } = await setUp();
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const second = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const checking = member.checking.publicId!;
    type Answer = { status: number; body: { description: string; data: unknown } };
    const posted = await postCash(teller, deposit(memberId, checking, 500, { note: "Counted" }));
    const waiting = await postCash(admin, withdrawal(memberId, checking, 100000));
    // Withdrawals: from $1,000.00 in the day they wait (deposits post at once).
    const toReject = await postCash(teller, withdrawal(memberId, checking, 100000));
    const toCancel = await postCash(teller, withdrawal(memberId, checking, 100000));
    const answers: Answer[] = [
      await cashQuote(teller, { member: memberId }),
      posted,
      waiting,
      await cashList(teller),
      await cashList(admin, { view: "queue" }),
      await cashList(admin, { view: "all" }),
      await cashOf(second, waiting.data.request.id),
      await approveCash(second, waiting.data.request.id, { note: "Seen" }),
      await rejectCash(second, toReject.data.request.id, { reason: "other", note: "Not here" }),
      await cancelCash(teller, toCancel.data.request.id),
    ];
    for (const answer of answers) {
      expect(answer.status, answer.body?.description).toBeLessThan(300);
      const fields = [...fieldsOf(answer.body.data)];
      expect(fields.filter((field) => !ALLOWED.has(field)), answer.body.description).toEqual([]);
      expect(fields.filter((field) => FORBIDDEN.test(field.split(".").at(-1)!))).toEqual([]);
      const text = JSON.stringify(answer.body);
      for (const secret of [member.id, member.checking.id, member.checking.accountNumber!, member.savings.accountNumber!]) expect(text).not.toContain(secret);
      expect(text).not.toMatch(/\b[a-f0-9]{24}\b/);
    }
  }, TIMEOUT);
});
