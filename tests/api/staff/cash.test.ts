import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { GET as exportCsv } from "@/app/api/v1/accounts/[id]/transactions/export/route";
import { GET as getStatement } from "@/app/api/v1/accounts/[id]/statements/[period]/route";
import { GET as staffMe } from "@/app/api/v1/staff/me/route";
import Account from "@/lib/server/account/entity";
import { GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditOutcome } from "@/lib/server/audit/enum";
import { CashDay, CashRequest } from "@/lib/server/cash/entity";
import EmailOutbox from "@/lib/server/email/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Member from "@/lib/server/member/entity";
import { MemberStatus } from "@/lib/server/member/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { StaffRole } from "@/lib/server/staff/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { hashMoney } from "../../../scripts/money-snapshot";
import { approveCash, cancelCash, cashList, cashOf, cashQuote, deposit, postCash, rejectCash, withdrawal } from "../../support/cash";
import { openCertificate } from "../../support/certificates";
import { parseCsv } from "../../support/csv";
import { goTo } from "../../support/external";
import { call, CookieJar, makeRequest } from "../../support/http";
import { account, ledgerCheck } from "../../support/ledger";
import { emailsTo } from "../../support/members";
import { quoteDispute, quoteReversal, requestReversal } from "../../support/reversals";
import { createSignedInStaff, exhaust } from "../../support/security";
import { lockMember, placeHold, publicIdOf } from "../../support/staff-members";
import { createPayer, rowsOf, sendOwn } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

const TIMEOUT = 120_000;
const NOTE = "Counted twice with the member at the window";
const refusals = async () => (await AuditLog.find({ action: AuditAction.CashRefused }).sort({ seq: 1 }).lean()).map(({ reason }) => reason);
const tellerCash = async () => (await Account.findOne({ glCode: GlCode.TellerCash }).lean())!;
const verify = async () => expect((await ledgerVerifier.run()).problems).toEqual([]);

async function setUp(money: { checking?: number; savings?: number } = { checking: 100000, savings: 0 }) {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Avila", money);
  return { member, memberId: await publicIdOf(member.id), masked: `••••${member.checking.accountNumber!.slice(-4)}` };
}

describe("E20: a teller's $500.00 cash deposit to checking (D104-D107), field by field", () => {
  it("posts at once, writes the journal, the request, the day, the audit records, the notification and email, and the member sees it", async () => {
    const { member, memberId, masked } = await setUp();
    const teller = await createSignedInStaff(StaffRole.Teller);

    const quote = await cashQuote(teller, { member: memberId });
    expect(quote.status).toBe(200);
    expect(quote.data).toEqual({
      member: { id: memberId, name: "Jordan Avila", status: "active" },
      accounts: [
        { id: member.checking.publicId, type: "checking", masked, availableCents: 100000 },
        { id: member.savings.publicId, type: "savings", masked: `••••${member.savings.accountNumber!.slice(-4)}`, availableCents: 0 },
      ],
      today: { depositedCents: 0, withdrawnCents: 0 },
      limits: {
        deposit: { perRequestCents: 1_000_000, perDayCents: 1_000_000, secondApproverFromCents: null },
        withdrawal: { perRequestCents: 1_000_000, perDayCents: 1_000_000, secondApproverFromCents: 100_000 },
      },
      approver: false,
    });

    const key = randomUUID();
    const posted = await postCash(teller, deposit(memberId, member.checking.publicId!, 50000), { key });
    expect(posted.status).toBe(201);
    expect(posted.body.description).toBe("The cash was posted.");
    const stored = (await CashRequest.findOne({}).lean())!;
    const journal = (await Journal.findOne({ type: JournalType.CashDeposit }).lean())!;
    expect(stored).toMatchObject({
      memberId: new mongoose.Types.ObjectId(member.id),
      accountId: new mongoose.Types.ObjectId(member.checking.id),
      direction: "deposit",
      amountCents: 50000,
      note: null,
      idChecked: null,
      requestedBy: { staffId: new mongoose.Types.ObjectId(teller.id), role: "teller" },
      requestedOn: "2027-03-08",
      postedBeforeCents: 0,
      requiresSecondApprover: false,
      status: "posted",
      approvedBy: null,
      journalId: journal._id,
      postedOn: "2027-03-08",
      availableBeforeCents: 100000,
      revision: 1,
    });
    expect(stored.publicId).toMatch(/^[a-z2-9]{16}$/);
    expect(posted.data).toEqual({
      request: {
        id: stored.publicId,
        status: "posted",
        direction: "deposit",
        amountCents: 50000,
        member: { id: memberId, name: "Jordan A." },
        account: { id: member.checking.publicId, type: "checking", masked },
        note: null,
        idChecked: null,
        requestedBy: "Casey P.",
        requestedByRole: "teller",
        requestedAt: expect.any(String),
        needsSecondApprover: false,
        postedBeforeCents: 0,
        approvedBy: null,
        approvalNote: null,
        rejectedBy: null,
        rejectReason: null,
        rejectNote: null,
        decidedAt: expect.any(String),
        reference: journal.reference,
        postedOn: "2027-03-08",
        canApprove: false,
        canCancel: false,
        isMine: true,
      },
      availableCents: 150000,
    });

    // The journal: TELLER_CASH debit, the member's checking credit.
    const cash = await tellerCash();
    expect(journal).toMatchObject({ type: "cash_deposit", memo: "Cash deposit", idempotencyKey: `cash:${stored._id}`, relatedId: stored._id, effectiveDate: "2027-03-08", entryCount: 2, initiator: { type: "staff", id: teller.id } });
    const entries = new Map((await LedgerEntry.find({ journalId: journal._id }).lean()).map((entry) => [String(entry.accountId), entry]));
    expect(entries.get(String(cash._id))).toMatchObject({ side: "debit", amountCents: 50000, balanceAfterCents: 50000 });
    expect(entries.get(member.checking.id)).toMatchObject({ side: "credit", amountCents: 50000, balanceAfterCents: 150000, description: "Cash deposit" });
    expect(cash).toMatchObject({ balanceCents: 50000, normalSide: "debit", kind: "internal" });
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 150000, holdsCents: 0 });
    expect(await CashDay.findOne({}).lean()).toMatchObject({ memberId: new mongoose.Types.ObjectId(member.id), date: "2027-03-08", depositedCents: 50000, withdrawnCents: 0, postings: 1 });

    // Audit: the request is the target; never the note.
    const audit = (await AuditLog.findOne({ action: AuditAction.CashPosted }).lean())!;
    expect(audit).toMatchObject({
      actor: { type: "staff", id: teller.id, role: "teller" },
      outcome: AuditOutcome.Success,
      target: { type: "cash_request", id: String(stored._id) },
      details: { request: stored.publicId, direction: "deposit", amountCents: 50000, account: masked, journalId: String(journal._id) },
    });
    expect(audit.sessionId).toBeTruthy();
    expect(await AuditLog.countDocuments({ action: AuditAction.JournalPosted, "target.id": String(journal._id) })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.CashQuoted, "target.id": member.id })).toBe(1);

    // The member: a notification and its email; history, Home's balance, CSV and statement.
    const notice = (await Notification.findOne({ kind: NotificationKind.CashDeposit }).lean())!;
    expect([notice.title, notice.body, String(notice.journalId)]).toEqual(["Cash deposit", `$500.00 was deposited in cash to your checking ${masked}.`, String(journal._id)]);
    const emails = (await emailsTo(member.email)).filter(({ subject }) => subject?.includes("Cash deposit"));
    expect(emails).toHaveLength(1);
    const [row] = await rowsOf(member, member.checking.publicId!);
    expect(row).toMatchObject({ reference: journal.reference, type: "cash_deposit", memo: "Cash deposit", direction: "credit", amountCents: 50000, balanceAfterCents: 150000 });
    expect(row).toMatchObject({ disputable: false });
    const id = member.checking.publicId!;
    const csv = parseCsv(await (await exportCsv(makeRequest(`/api/v1/accounts/${id}/transactions/export`, { jar: member.jar, ip: member.ip }), { params: Promise.resolve({ id }) } as never)).text());
    expect(csv.find((line) => line.includes(journal.reference))).toEqual(expect.arrayContaining(["Cash deposit", journal.reference, "500.00"]));

    // The same key again: the first answer, nothing moves.
    const again = await postCash(teller, deposit(memberId, member.checking.publicId!, 50000), { key });
    expect([again.status, again.body]).toEqual([201, posted.body]);
    expect(await Journal.countDocuments({ type: JournalType.CashDeposit })).toBe(1);
    expect(await IdempotencyKey.countDocuments({ scope: `staff:${teller.id}` })).toBe(1);
    // The same key with another body: refused, nothing moves.
    const other = await postCash(teller, deposit(memberId, member.checking.publicId!, 50100), { key });
    expect([other.status, other.reason]).toEqual([422, "key_mismatch"]);
    expect(await Journal.countDocuments({ type: JournalType.CashDeposit })).toBe(1);
    expect(JSON.stringify(await AuditLog.find({}).lean())).not.toContain(NOTE);
    // The March statement shows it in the same words.
    await goTo("2027-04-02", 10);
    const statement = await call(getStatement, "/api/v1/accounts/x/statements/y", { jar: member.jar, ip: member.ip, params: { id, period: "2027-03" } });
    expect((statement.body.data as { transactions: { reference: string; type: string; memo: string }[] }).transactions.find(({ reference }) => reference === journal.reference)).toMatchObject({ type: "cash_deposit", memo: "Cash deposit" });
    await verify();
  }, TIMEOUT);
});

describe("E21: a Manager's $1,200.00 cash withdrawal, approved by a second Manager (D104-D107)", () => {
  it("waits, refuses the requester and a teller, and posts once another Manager approves", async () => {
    const { member, memberId, masked } = await setUp({ checking: 300000 });
    const a1 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const a2 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const checking = member.checking.publicId!;

    // The ID check is required for a withdrawal.
    const noId = await postCash(a1, { ...withdrawal(memberId, checking, 120000), idChecked: undefined });
    expect(noId.status).toBe(400);
    expect(noId.body.description).toMatch(/ID/);
    expect((await postCash(a1, withdrawal(memberId, checking, 120000, { idChecked: false }))).status).toBe(400);
    expect((await postCash(a1, deposit(memberId, checking, 100, { idChecked: true }))).status).toBe(400);

    const pending = await postCash(a1, withdrawal(memberId, checking, 120000, { note: "Member is buying a car" }));
    expect(pending.status).toBe(202);
    expect(pending.body.description).toBe("Waiting for a Manager to approve. Nothing moves until then.");
    const stored = (await CashRequest.findOne({}).lean())!;
    expect(stored).toMatchObject({ status: "pending", direction: "withdrawal", amountCents: 120000, idChecked: true, note: "Member is buying a car", requiresSecondApprover: true, postedBeforeCents: 0, requestedBy: { role: "compliance_admin" }, journalId: null, revision: 0 });
    expect(pending.data.request).toMatchObject({ status: "pending", canApprove: false, canCancel: true, isMine: true, needsSecondApprover: true });
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 300000, holdsCents: 0 });
    expect(await Journal.countDocuments({ type: JournalType.CashWithdrawal })).toBe(0);
    expect(await CashDay.countDocuments({})).toBe(0);
    // The member sees nothing of it.
    expect(await Notification.countDocuments({ kind: NotificationKind.CashWithdrawal })).toBe(0);
    expect((await rowsOf(member, checking)).some(({ type }) => type === "cash_withdrawal")).toBe(false);

    const own = await approveCash(a1, stored.publicId);
    expect([own.status, own.reason, own.body.description]).toEqual([403, "requester_cannot_approve", "You asked for this, so another Manager must approve it."]);
    expect((await approveCash(teller, stored.publicId)).status).toBe(403);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPermissionDenied })).toBe(1);
    expect((await cashOf(a1, stored.publicId)).data.request).toMatchObject({ canApprove: false, canCancel: true });
    const seen = await cashOf(a2, stored.publicId);
    expect(seen.data).toEqual({ request: expect.objectContaining({ canApprove: true, canCancel: false, isMine: false }), effect: { availableBeforeCents: 300000, availableAfterCents: 180000, accountStatus: "open" } });

    const approved = await approveCash(a2, stored.publicId, { note: "Saw the ID too" });
    expect(approved.status).toBe(200);
    expect(approved.body.description).toBe("The cash was approved and posted.");
    expect(approved.data.availableCents).toBe(180000);
    const after = (await CashRequest.findOne({}).lean())!;
    const journal = (await Journal.findOne({ type: JournalType.CashWithdrawal }).lean())!;
    expect(after).toMatchObject({ status: "posted", approvedBy: { staffId: new mongoose.Types.ObjectId(a2.id), role: "compliance_admin" }, approvalNote: "Saw the ID too", journalId: journal._id, postedOn: "2027-03-08", availableBeforeCents: 300000, revision: 1 });
    const cash = await tellerCash();
    const entries = new Map((await LedgerEntry.find({ journalId: journal._id }).lean()).map((entry) => [String(entry.accountId), entry]));
    expect(entries.get(String(cash._id))).toMatchObject({ side: "credit", amountCents: 120000, balanceAfterCents: -120000 });
    expect(entries.get(member.checking.id)).toMatchObject({ side: "debit", amountCents: 120000, balanceAfterCents: 180000, description: "Cash withdrawal" });
    expect(cash.balanceCents).toBe(-120000);
    expect(await CashDay.findOne({}).lean()).toMatchObject({ depositedCents: 0, withdrawnCents: 120000, postings: 1 });
    const notice = (await Notification.findOne({ kind: NotificationKind.CashWithdrawal }).lean())!;
    expect(notice.body).toBe(`$1,200.00 was withdrawn in cash from your checking ${masked}.`);
    for (const text of [JSON.stringify(notice), JSON.stringify(await EmailOutbox.find({}).lean()), JSON.stringify(await rowsOf(member, checking))]) {
      expect(text).not.toContain("buying a car");
      expect(text).not.toContain("Saw the ID");
    }
    expect((await AuditLog.find({ action: AuditAction.CashApproved }).lean()).map(({ actor, target }) => [actor.id, target?.type])).toEqual([[a2.id, "cash_request"]]);
    expect(await refusals()).toEqual(["invalid_request", "invalid_request", "invalid_request", "requester_cannot_approve"]);

    // Once posted it can't be approved, rejected or cancelled.
    expect((await approveCash(a2, stored.publicId)).reason).toBe("request_not_pending");
    expect((await rejectCash(a2, stored.publicId)).reason).toBe("request_not_pending");
    expect((await cancelCash(a1, stored.publicId)).reason).toBe("request_not_pending");
    await verify();
  }, TIMEOUT);

  it("refused at approval when the member spent the money meanwhile, or was locked; the request stays pending", async () => {
    const { member, memberId } = await setUp({ checking: 300000, savings: 0 });
    const a1 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const a2 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const { data } = await postCash(a1, withdrawal(memberId, member.checking.publicId!, 120000));
    expect((await sendOwn(member, 200000)).status).toBe(201);
    const refused = await approveCash(a2, data.request.id);
    expect([refused.status, refused.reason, refused.data.availableCents, refused.body.description]).toEqual([422, "insufficient_funds", 100000, "This account has only $1,000.00 available. Nothing moved."]);
    expect(await CashRequest.findOne({}).lean()).toMatchObject({ status: "pending", revision: 0 });
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 100000 });

    expect((await sendOwn(member, 200000, { from: member.savings.publicId, to: member.checking.publicId })).status).toBe(201);
    expect((await lockMember(a1, memberId, { reason: "account_review" })).status).toBe(200);
    const locked = await approveCash(a2, data.request.id);
    expect([locked.status, locked.reason]).toEqual([409, "member_locked"]);
    expect(await Journal.countDocuments({ type: JournalType.CashWithdrawal })).toBe(0);
    expect(await refusals()).toEqual(["insufficient_funds", "member_locked"]);
    await verify();
  }, TIMEOUT);
});

// Deposits post at once (owner, 2026-12-25): only withdrawals wait.
describe("E22: two withdrawals the same day, $600.00 posts at once and $500.00 waits (D106)", () => {
  it("counts the day per member and per direction, from the day record, and starts again the next day", async () => {
    const { member, memberId } = await setUp({ checking: 100000, savings: 200000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const first = await postCash(teller, withdrawal(memberId, member.savings.publicId!, 60000));
    expect(first.status).toBe(201);
    expect(await account(member.savings.id)).toMatchObject({ balanceCents: 140000 });
    expect(await CashDay.findOne({}).lean()).toMatchObject({ withdrawnCents: 60000, postings: 1 });
    expect((await cashQuote(other, { member: memberId })).data.today).toEqual({ depositedCents: 0, withdrawnCents: 60000 });

    // From checking this time: the day is per member, not per account.
    const second = await postCash(other, withdrawal(memberId, member.checking.publicId!, 50000));
    expect(second.status).toBe(202);
    expect(await CashRequest.findOne({ publicId: second.data.request.id }).lean()).toMatchObject({ postedBeforeCents: 60000, requiresSecondApprover: true, status: "pending" });
    expect((await approveCash(admin, second.data.request.id)).status).toBe(200);
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 50000 });
    expect(await CashDay.findOne({}).lean()).toMatchObject({ depositedCents: 0, withdrawnCents: 110000, postings: 2 });

    // A deposit the same day counts apart, and posts at once whatever the amount.
    expect((await postCash(teller, deposit(memberId, member.savings.publicId!, 150000))).status).toBe(201);
    expect(await CashDay.findOne({}).lean()).toMatchObject({ depositedCents: 150000, withdrawnCents: 110000, postings: 3 });

    // A reversal of the $600.00 doesn't give the day back.
    const reference = first.data.request.reference;
    expect((await requestReversal(other, { reference, reason: "posted_in_error" })).status).toBe(201);
    expect(await CashDay.findOne({}).lean()).toMatchObject({ withdrawnCents: 110000 });
    expect((await postCash(teller, withdrawal(memberId, member.savings.publicId!, 100))).status).toBe(202);

    // The next New York day starts again at 0.
    await goTo("2027-03-09", 10);
    expect((await postCash(teller, withdrawal(memberId, member.savings.publicId!, 60000))).status).toBe(201);
    expect(await CashDay.findOne({ date: "2027-03-09" }).lean()).toMatchObject({ withdrawnCents: 60000, postings: 1 });
    expect((await tellerCash()).balanceCents).toBe(-60000 + 60000 - 50000 + 150000 - 60000);
    await verify();
  }, TIMEOUT);

  it("$10,000.00 each way a day: the rest is refused naming what is left", async () => {
    const { member, memberId } = await setUp({ checking: 0 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    expect((await postCash(teller, deposit(memberId, member.checking.publicId!, 90000))).status).toBe(201);
    const over = await postCash(teller, deposit(memberId, member.checking.publicId!, 1_000_000));
    expect([over.status, over.reason, over.data.leftCents, over.body.description]).toEqual([422, "over_daily_limit", 910000, "That amount is too large. Nothing moved."]);
    expect((await postCash(teller, deposit(memberId, member.checking.publicId!, 910000))).status).toBe(201);
    expect((await postCash(teller, deposit(memberId, member.checking.publicId!, 1))).reason).toBe("over_daily_limit");
    // Withdrawals have their own $10,000.00.
    expect((await postCash(admin, withdrawal(memberId, member.checking.publicId!, 50000))).status).toBe(201);
    expect(await CashRequest.countDocuments({})).toBe(3);
    await verify();
  }, TIMEOUT);
});

describe("cash rules (D104-D109)", () => {
  it("refuses bad amounts, unknown and balance fields, an account that isn't the member's, a certificate, and a closed membership; each audited", async () => {
    const { member, memberId } = await setUp({ checking: 100000, savings: 200000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const someone = await createPayer("Riley", "Example", { checking: 100000 });
    const checking = member.checking.publicId!;
    const cases: unknown[] = [
      deposit(memberId, checking, 0),
      deposit(memberId, checking, -100),
      deposit(memberId, checking, 1_000_001),
      deposit(memberId, checking, 12.5),
      deposit(memberId, checking, "500" as never),
      deposit(memberId, checking, "five" as never),
      { ...deposit(memberId, checking, 100), balanceCents: 999999 },
      { ...deposit(memberId, checking, 100), availableCents: 1 },
      { ...deposit(memberId, checking, 100), extra: true },
      { ...deposit(memberId, checking, 100), direction: "transfer" },
      { member: memberId, accountId: checking, direction: "deposit" },
    ];
    for (const body of cases) {
      const answer = await postCash(teller, body);
      expect(answer.status, JSON.stringify(body)).toBe(400);
    }
    expect((await postCash(teller, deposit(memberId, someone.checking.publicId!, 100))).status).toBe(404);
    expect((await postCash(teller, deposit("zzzzzzzzzzzzzzzz", checking, 100))).status).toBe(404);
    expect((await postCash(teller, deposit(memberId, checking, 100), { key: null })).status).toBe(400);

    const certificate = await openCertificate(member, 50000);
    expect(certificate.status).toBe(201);
    const refused = await postCash(teller, deposit(memberId, certificate.certificate!.id, 100));
    expect([refused.status, refused.reason]).toEqual([422, "account_not_allowed"]);
    expect((await cashQuote(teller, { member: memberId })).data.accounts.map(({ type }: { type: string }) => type)).toEqual(["checking", "savings"]);

    await Member.updateOne({ _id: member.id }, { $set: { status: MemberStatus.Closed } });
    expect((await postCash(teller, deposit(memberId, checking, 100))).reason).toBe("member_not_active");
    expect(await CashRequest.countDocuments({})).toBe(0);
    expect(await refusals()).toEqual([...Array(cases.length).fill("invalid_request"), "account_not_allowed", "not_found", "invalid_key", "account_not_allowed", "member_not_active"]);
  }, TIMEOUT);

  it("a withdrawal: at most what is available, holds counted, no overdraft protection; locked members may deposit but not withdraw", async () => {
    const { member, memberId } = await setUp({ checking: 100000, savings: 500000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const checking = member.checking.publicId!;
    expect((await placeHold(teller, memberId, { accountId: checking, amountCents: 30000, reason: "account_review" })).status).toBe(201);
    const over = await postCash(teller, withdrawal(memberId, checking, 70001));
    expect([over.status, over.reason, over.data.availableCents]).toEqual([422, "insufficient_funds", 70000]);
    expect((await postCash(teller, withdrawal(memberId, checking, 70000))).status).toBe(201);
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 30000, holdsCents: 30000 });
    expect(await account(member.savings.id)).toMatchObject({ balanceCents: 500000 });

    expect((await lockMember(teller, memberId, { reason: "account_review" })).status).toBe(403);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    expect((await lockMember(admin, memberId, { reason: "account_review" })).status).toBe(200);
    expect((await postCash(teller, deposit(memberId, member.savings.publicId!, 10000))).status).toBe(201);
    const locked = await postCash(teller, withdrawal(memberId, member.savings.publicId!, 100));
    expect([locked.status, locked.reason, locked.body.description]).toEqual([409, "member_locked", "This member's online banking is locked, so cash can't be withdrawn. A deposit is possible."]);
    await verify();
  }, TIMEOUT);

  it("reject with a reason (a note for Other), cancel by the requester only; nothing moves", async () => {
    const { member, memberId } = await setUp({ checking: 300000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const one = (await postCash(teller, withdrawal(memberId, member.checking.publicId!, 150000))).data.request.id;
    const two = (await postCash(teller, withdrawal(memberId, member.checking.publicId!, 150000))).data.request.id;

    expect((await rejectCash(admin, one, { reason: "other" })).status).toBe(400);
    expect((await rejectCash(admin, one, { reason: "made_up" })).status).toBe(400);
    expect((await rejectCash(teller, one, { reason: "not_justified" })).status).toBe(403);
    const rejected = await rejectCash(admin, one, { reason: "other", note: NOTE });
    expect(rejected.status).toBe(200);
    expect(rejected.data.request).toMatchObject({ status: "rejected", rejectReason: "other", rejectNote: NOTE, rejectedBy: "Casey P." });
    expect((await cancelCash(teller, one)).reason).toBe("request_not_pending");

    expect((await cancelCash(other, two)).reason).toBe("not_requester");
    expect((await cancelCash(admin, two)).reason).toBe("not_requester");
    const cancelled = await cancelCash(teller, two);
    expect([cancelled.status, cancelled.data.request.status]).toEqual([200, "cancelled"]);
    expect((await approveCash(admin, two)).reason).toBe("request_not_pending");

    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 300000 });
    expect(await Journal.countDocuments({ type: mongoose.trusted({ $in: [JournalType.CashDeposit, JournalType.CashWithdrawal] }) })).toBe(0);
    expect(await CashDay.countDocuments({})).toBe(0);
    expect(await Notification.countDocuments({ kind: mongoose.trusted({ $in: [NotificationKind.CashDeposit, NotificationKind.CashWithdrawal] }) })).toBe(0);
    expect((await AuditLog.find({ action: mongoose.trusted({ $in: [AuditAction.CashRejected, AuditAction.CashCancelled] }) }).sort({ seq: 1 }).lean()).map(({ action, reason }) => [action, reason])).toEqual([
      [AuditAction.CashRejected, "other"],
      [AuditAction.CashCancelled, null],
    ]);
    expect(JSON.stringify(await AuditLog.find({}).lean())).not.toContain(NOTE);
    await verify();
  }, TIMEOUT);

  it("a cash journal is reversed by someone else, never by its requester, and the member can't dispute it", async () => {
    const { member, memberId } = await setUp({ checking: 100000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const posted = await postCash(teller, withdrawal(memberId, member.checking.publicId!, 20000));
    const reference = posted.data.request.reference;

    const dispute = await quoteDispute(member, member.checking.publicId!, reference);
    expect(dispute.data).toMatchObject({ disputable: false, refusal: "not_disputable" });

    expect((await quoteReversal(teller, reference)).data).toMatchObject({ reversible: false, refusal: "cash_requester" });
    const own = await requestReversal(teller, { reference, reason: "posted_in_error" });
    expect([own.status, own.reason, own.body.description]).toEqual([403, "cash_requester", "You asked for this cash, so someone else must reverse it."]);
    expect((await quoteReversal(other, reference)).data).toMatchObject({ reversible: true, needsSecondApprover: false });
    expect((await requestReversal(other, { reference, reason: "posted_in_error" })).status).toBe(201);
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 100000 });
    expect((await tellerCash()).balanceCents).toBe(0);
    const note = (await Notification.findOne({ kind: NotificationKind.TransactionReversed }).lean())!;
    expect(note.body).toMatch(/the cash withdrawal .* was reversed by Tavren Holt\.$/);

    // A $1,500.00 deposit (posted at once) reversed with a second approver: its requester can't approve that reversal either.
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const admin2 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const big = await postCash(admin, deposit(memberId, member.checking.publicId!, 150000));
    expect(big.status).toBe(201);
    const bigRef = (await CashRequest.findOne({ publicId: big.data.request.id }).lean())!.journalId;
    const bigReference = (await Journal.findById(bigRef).lean())!.reference;
    const asked = await requestReversal(admin2, { reference: bigReference, reason: "posted_in_error" });
    expect(asked.status).toBe(202);
    const { approveReversal } = await import("../../support/reversals");
    expect((await approveReversal(admin, asked.data.request.id)).reason).toBe("cash_requester");
    expect(await account(member.checking.id)).toMatchObject({ balanceCents: 250000 });
    await verify();
  }, TIMEOUT);
});

describe("the cash lists and today's totals (D110)", () => {
  it("a teller sees only their own requests and totals; Managers the waiting ones oldest first, all, and everyone's totals; support nothing", async () => {
    const { member, memberId } = await setUp({ checking: 500000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const other = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const support = await createSignedInStaff(StaffRole.Support);
    const checking = member.checking.publicId!;
    await postCash(teller, deposit(memberId, checking, 30000));
    await postCash(other, withdrawal(memberId, checking, 20000));
    const waiting1 = (await postCash(teller, withdrawal(memberId, checking, 100000))).data.request.id;
    const waiting2 = (await postCash(other, withdrawal(memberId, checking, 100000))).data.request.id;

    const mine = await cashList(teller);
    expect(mine.data.requests.map(({ id }: { id: string }) => id)).toHaveLength(2);
    expect(mine.data).toMatchObject({ count: 2, waiting: null, today: { depositedCents: 30000, withdrawnCents: 0, differenceCents: 30000, scope: "mine" } });
    expect((await cashList(teller, { view: "queue" })).reason).toBe("view_not_allowed");
    expect((await cashOf(teller, waiting2)).status).toBe(404);

    const queue = await cashList(admin, { view: "queue" });
    expect(queue.data.requests.map(({ id }: { id: string }) => id)).toEqual([waiting1, waiting2]);
    expect(queue.data).toMatchObject({ count: 2, waiting: 2, today: { depositedCents: 30000, withdrawnCents: 20000, differenceCents: 10000, scope: "everyone" } });
    expect((await cashList(admin, { view: "all" })).data.count).toBe(4);
    expect((await cashList(admin, { view: "everything" })).status).toBe(400);

    expect((await cashList(support)).status).toBe(403);
    expect((await cashQuote(support, { member: memberId })).status).toBe(403);
    expect((await postCash(support, deposit(memberId, checking, 100))).status).toBe(403);

    const tools = async (who: { jar: CookieJar }) => ((await call(staffMe, "/api/v1/staff/me", { jar: who.jar })).body.data as { tools: Record<string, boolean> }).tools;
    expect(await tools(teller)).toMatchObject({ cash: true, approveCash: false });
    expect(await tools(admin)).toMatchObject({ cash: true, approveCash: true });
    expect(await tools(support)).toMatchObject({ cash: false, approveCash: false });
    // The teller's own, the queue and all; refusals are cash.refused.
    expect(await AuditLog.countDocuments({ action: AuditAction.CashListed })).toBe(3);
  }, TIMEOUT);
});

describe("every cash route's guards", () => {
  it("not signed in, a member's token, CSRF, origin, made-up ids, a missing key: refused; nothing moves", async () => {
    const { member, memberId } = await setUp({ checking: 300000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await postCash(teller, withdrawal(memberId, member.checking.publicId!, 120000))).data.request.id;
    const body = deposit(memberId, member.checking.publicId!, 100);
    for (const jar of [member.jar, new CookieJar()]) {
      const who = { jar };
      for (const answer of [await postCash(who, body), await cashList(who), await cashQuote(who, { member: memberId }), await cashOf(who, id), await approveCash(who, id), await rejectCash(who, id), await cancelCash(who, id)]) {
        expect(answer.status).toBe(401);
      }
    }
    for (const extra of [{ csrf: "missing" as const }, { csrf: "wrong" as const }, { origin: "https://evil.example" }]) {
      expect((await postCash(teller, body, extra)).status).toBe(403);
      expect((await approveCash(admin, id, {}, extra)).status).toBe(403);
      expect((await rejectCash(admin, id, undefined, extra)).status).toBe(403);
      expect((await cancelCash(teller, id, {}, extra)).status).toBe(403);
    }
    for (const madeUp of ["zzzzzzzzzzzzzzzz", "not-an-id", "x".repeat(80)]) {
      expect((await cashOf(admin, madeUp)).status).toBe(404);
      expect((await approveCash(admin, madeUp)).status).toBe(404);
      expect((await rejectCash(admin, madeUp)).status).toBe(404);
      expect((await cancelCash(teller, madeUp)).status).toBe(404);
    }
    expect((await approveCash(admin, id, {}, { key: null })).status).toBe(400);
    expect((await approveCash(admin, id, { amountCents: 1 })).status).toBe(400);
    expect((await approveCash(admin, id, { balanceCents: 1 })).status).toBe(400);
    expect((await cancelCash(teller, id, { reason: "x" })).status).toBe(400);
    expect((await cashOf(admin, id, { headers: {} })).status).toBe(200);
    expect(await CashRequest.findOne({}).lean()).toMatchObject({ status: "pending", revision: 0 });

    // The same key twice on approve: one posting, the first answer again;
    // the same key on another request: refused.
    const key = randomUUID();
    const first = await approveCash(admin, id, {}, { key });
    expect((await approveCash(admin, id, {}, { key })).body).toEqual(first.body);
    expect((await approveCash(admin, id, { note: "other" }, { key })).reason).toBe("key_mismatch");
    expect(await Journal.countDocuments({ type: JournalType.CashWithdrawal })).toBe(1);
    await verify();
  }, TIMEOUT);

  it("over the rate limits: refused and not audited (D45)", async () => {
    const { member, memberId } = await setUp({ checking: 300000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    await exhaust(RateLimitBucket.StaffCashAccount, createHash("sha256").update(teller.id).digest("hex"));
    expect((await postCash(teller, deposit(memberId, member.checking.publicId!, 100))).status).toBe(429);
    const other = await createSignedInStaff(StaffRole.Teller);
    await exhaust(RateLimitBucket.StaffCash, "198.51.100.77");
    expect((await postCash({ ...other, ip: "198.51.100.77" }, deposit(memberId, member.checking.publicId!, 100))).status).toBe(429);
    expect(await AuditLog.countDocuments({ action: AuditAction.CashRefused })).toBe(0);
    expect(await CashRequest.countDocuments({})).toBe(0);
  }, TIMEOUT);
});

describe("the money snapshot covers cash (Phase 7C)", () => {
  it("changes with a cash deposit, a withdrawal, and any field of a cash request or a cash day", async () => {
    const { member, memberId } = await setUp({ checking: 100000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const db = mongoose.connection.db!;
    const seen = new Set([await hashMoney(db)]);
    expect((await postCash(teller, deposit(memberId, member.checking.publicId!, 500))).status).toBe(201);
    seen.add(await hashMoney(db));
    expect((await postCash(teller, withdrawal(memberId, member.checking.publicId!, 300))).status).toBe(201);
    seen.add(await hashMoney(db));
    ledgerCheck.skipNext = true;
    for (const [name, $set] of [["cash_requests", { note: "x" }], ["cash_days", { postings: 9 }]] as const) {
      await db.collection(name).updateOne({}, { $set });
      seen.add(await hashMoney(db));
    }
    expect(seen.size).toBe(5);
  }, TIMEOUT);
});
