import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditOutcome } from "@/lib/server/audit/enum";
import { JournalClaim } from "@/lib/server/ledger/claim";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { ReversalRequest } from "@/lib/server/reversal/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Staff from "@/lib/server/staff/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { goTo } from "../../support/external";
import { CookieJar } from "../../support/http";
import { account } from "../../support/ledger";
import { approveReversal, cancelReversal, quoteReversal, rejectReversal, requestReversal, reversalOf, reversals } from "../../support/reversals";
import { createSignedInStaff, exhaust } from "../../support/security";
import { historyView, placeHold, publicIdOf } from "../../support/staff-members";
import { createPayer, payMember, rowsOf, sendOwn, setBalance } from "../../support/transfers";

const TIMEOUT = 120_000;
const actions = async (action: AuditAction) => (await AuditLog.find({ action }).sort({ seq: 1 }).lean()).map(({ reason, outcome }) => [reason, outcome]);
const journalOf = async (type: JournalType) => (await Journal.findOne({ type }).sort({ _id: -1 }).lean())!;

// E8's people: Jordan S. pays Riley E. $300.00. After it CA holds 70000,
// CB 80000, no holds.
async function e8(moveClock = true) {
  if (moveClock) await goTo("2027-03-08", 10);
  const a = await createPayer("Jordan", "Sample", { checking: 100000, savings: 0 });
  const b = await createPayer("Riley", "Example", { checking: 50000, savings: 0 });
  expect((await payMember(a, b, 30000)).status).toBe(201);
  const journal = await journalOf(JournalType.P2pTransfer);
  return { a, b, journal, reference: journal.reference };
}

// E18's: an own transfer of $1,200.00. After it C holds 100000, S 220000.
async function e18(moveClock = true) {
  if (moveClock) await goTo("2027-03-08", 10);
  const m = await createPayer("Morgan", "Sample", { checking: 220000, savings: 100000 });
  expect((await sendOwn(m, 120000)).status).toBe(201);
  const journal = await journalOf(JournalType.InternalTransfer);
  return { m, journal, reference: journal.reference };
}

describe("E8: a teller reverses a member-to-member transfer of $300.00 (D75), field by field", () => {
  it("quotes, posts at once under $1,000.00, and writes the journal, the request, the audit records and the notifications", async () => {
    const { a, b, journal, reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    const before = (await historyView(teller, await publicIdOf(b.id), b.checking.publicId!)).data!.transactions as unknown as { reference: string; reversible: boolean }[];
    expect(before[0]).toMatchObject({ reference, reversible: true });

    const quote = await quoteReversal(teller, reference);
    expect(quote.status).toBe(200);
    expect(quote.data).toEqual({
      journal: { reference, type: "p2p_transfer", effectiveDate: "2027-03-08", postedAt: expect.any(String), totalCents: 30000 },
      entries: [
        { account: expect.stringMatching(/^Checking ••••\d{4}$/), owner: "Jordan S.", side: "debit", amountCents: 30000, availableBeforeCents: null, availableAfterCents: null },
        { account: expect.stringMatching(/^Checking ••••\d{4}$/), owner: "Riley E.", side: "credit", amountCents: 30000, availableBeforeCents: null, availableAfterCents: null },
      ],
      effect: [
        { account: expect.stringMatching(/^Checking ••••\d{4}$/), owner: "Jordan S.", side: "credit", amountCents: 30000, availableBeforeCents: 70000, availableAfterCents: 100000 },
        { account: expect.stringMatching(/^Checking ••••\d{4}$/), owner: "Riley E.", side: "debit", amountCents: 30000, availableBeforeCents: 80000, availableAfterCents: 50000 },
      ],
      reversible: true,
      why: null,
      refusal: null,
      needsSecondApprover: false,
      request: null,
      reversedBy: null,
    });
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffJournalViewed, "target.id": String(journal._id) })).toBe(1);

    const key = randomUUID();
    const posted = await requestReversal(teller, { reference, reason: "posted_in_error", note: "Sent twice, member called" }, { key });
    expect(posted.status).toBe(201);
    expect(posted.body.description).toBe("The transaction was reversed.");
    const reversal = await journalOf(JournalType.Reversal);
    const stored = (await ReversalRequest.findOne({}).lean())!;
    expect(stored).toMatchObject({
      status: "posted",
      active: true,
      journalId: journal._id,
      journalReference: reference,
      journalType: "p2p_transfer",
      amountCents: 30000,
      reason: "posted_in_error",
      note: "Sent twice, member called",
      requiresSecondApprover: false,
      requestedBy: { staffId: new mongoose.Types.ObjectId(teller.id), role: "teller" },
      approvedBy: null,
      reversalJournalId: reversal._id,
      debits: [{ accountId: new mongoose.Types.ObjectId(b.checking.id), amountCents: 30000, availableBeforeCents: 80000 }],
      revision: 1,
    });
    expect(stored.memberIds.map(String).sort()).toEqual([a.id, b.id].sort());
    expect(posted.data.request).toMatchObject({ id: stored.publicId, status: "posted", reversalReference: reversal.reference, needsSecondApprover: false, canApprove: false, canCancel: false, members: ["Jordan S.", "Riley E."] });

    expect(reversal).toMatchObject({ type: "reversal", memo: "Reversal", idempotencyKey: `reversal:${journal._id}`, reversesJournalId: journal._id, relatedId: stored._id, effectiveDate: "2027-03-08", entryCount: 2 });
    const entries = await LedgerEntry.find({ journalId: reversal._id }).sort({ _id: 1 }).lean();
    const byAccount = new Map(entries.map((entry) => [String(entry.accountId), entry]));
    expect(byAccount.get(b.checking.id)).toMatchObject({ side: "debit", amountCents: 30000, balanceAfterCents: 50000, description: expect.stringMatching(/^Reversal · From Jordan S\./) });
    expect(byAccount.get(a.checking.id)).toMatchObject({ side: "credit", amountCents: 30000, balanceAfterCents: 100000, description: expect.stringMatching(/^Reversal · To Riley E\./) });
    expect([(await account(a.checking.id)).balanceCents, (await account(b.checking.id)).balanceCents]).toEqual([100000, 50000]);
    expect((await JournalClaim.findById(journal._id).lean())?.writes).toBe(1);

    const audit = (await AuditLog.findOne({ action: AuditAction.ReversalPosted }).lean())!;
    expect(audit).toMatchObject({
      actor: { type: "staff", id: teller.id, role: "teller" },
      outcome: "success",
      target: { type: "journal", id: String(journal._id) },
      reason: "posted_in_error",
      details: { request: stored.publicId, reference, type: "p2p_transfer", amountCents: 30000, reversalJournalId: String(reversal._id) },
    });
    expect(JSON.stringify(audit)).not.toContain("Sent twice");
    expect(await AuditLog.countDocuments({ action: AuditAction.JournalPosted, "target.id": String(reversal._id) })).toBe(1);

    const notes = await Notification.find({ kind: NotificationKind.TransactionReversed }).lean();
    const toA = notes.find((note) => String(note.subjectId) === a.id)!;
    const toB = notes.find((note) => String(note.subjectId) === b.id)!;
    expect(toA).toMatchObject({ title: "Transaction reversed", journalId: reversal._id });
    expect(toA.body).toMatch(new RegExp(`^\\$300\\.00 came back to your checking ••••\\d{4}: the transfer ${reference} of Mar 8, 2027 was reversed by Tavren Holt\\.$`));
    expect(toB.body).toMatch(new RegExp(`^\\$300\\.00 was taken from your checking ••••\\d{4}: the transfer ${reference} of Mar 8, 2027 was reversed by Tavren Holt\\.$`));
    for (const note of notes) expect(JSON.stringify(note)).not.toMatch(/Sent twice|posted_in_error/);

    // Both histories: J's row says reversed, the reversal's row links back (E8).
    for (const [who, id, balance] of [[a, a.checking.publicId!, 100000], [b, b.checking.publicId!, 50000]] as const) {
      const [newest, older] = await rowsOf(who, id);
      expect(newest).toMatchObject({ reference: reversal.reference, type: "reversal", reverses: reference, reversedBy: null, balanceAfterCents: balance, disputable: false });
      expect(older).toMatchObject({ reference, reversedBy: reversal.reference, reverses: null });
    }
    const staffRows = (await historyView(teller, await publicIdOf(b.id), b.checking.publicId!)).data!.transactions as unknown as { reference: string; reversible: boolean }[];
    expect(staffRows.slice(0, 2).map(({ reference: ref }) => ref)).toEqual([reversal.reference, reference]);
    // A reversal, the reversed transfer and opening deposits: none reversible.
    expect(staffRows.every(({ reversible }) => reversible === false)).toBe(true);

    // The same key: the first answer, nothing moves. Any other key: refused.
    const again = await requestReversal(teller, { reference, reason: "posted_in_error", note: "Sent twice, member called" }, { key });
    expect([again.status, again.body]).toEqual([201, posted.body]);
    const other = await requestReversal(teller, { reference, reason: "duplicate" });
    expect([other.status, other.reason]).toEqual([409, "already_reversed"]);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(1);
    expect(await actions(AuditAction.ReversalRefused)).toEqual([["already_reversed", AuditOutcome.Failure]]);
    // The quote says so too.
    expect((await quoteReversal(teller, reference)).data).toMatchObject({ reversible: false, refusal: "already_reversed", reversedBy: reversal.reference });
  }, TIMEOUT);

  it("refuses when the debited account hasn't enough available (a staff hold counted): nothing stored, audited", async () => {
    const { b, reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    expect((await placeHold(teller, await publicIdOf(b.id), { accountId: b.checking.publicId, amountCents: 60000, reason: "account_review" })).status).toBe(201);
    const refused = await requestReversal(teller, { reference, reason: "posted_in_error" });
    expect([refused.status, refused.reason, refused.data.availableCents]).toEqual([422, "insufficient_funds", 20000]);
    expect(refused.body.description).toMatch(/^Checking ••••\d{4} has only \$200\.00 available\. Place a hold or contact the member\. Nothing moved\.$/);
    expect(await ReversalRequest.countDocuments({})).toBe(0);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(0);
    expect(await actions(AuditAction.ReversalRefused)).toEqual([["insufficient_funds", AuditOutcome.Failure]]);
    expect((await quoteReversal(teller, reference)).data).toMatchObject({ reversible: false, refusal: "insufficient_funds" });
  }, TIMEOUT);

  it("never gives back the day's limit and leaves the transfer posted", async () => {
    const { a, b, reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    const { TransferUsage, Transfer } = await import("@/lib/server/transfer/entity");
    const usageBefore = await TransferUsage.find({}).lean();
    expect((await requestReversal(teller, { reference, reason: "member_request" })).status).toBe(201);
    expect(await TransferUsage.find({}).lean()).toEqual(usageBefore);
    expect((await Transfer.findOne({}).lean())!.status).toBe("posted");
    expect([(await account(a.checking.id)).balanceCents, (await account(b.checking.id)).balanceCents]).toEqual([100000, 50000]);
  }, TIMEOUT);
});

describe("E18: a $1,200.00 own transfer reversed with a second approver (D75), field by field", () => {
  it("waits as pending, refuses the requester and a teller, and posts once a second compliance_admin approves", async () => {
    const { m, journal, reference } = await e18();
    const a1 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const a2 = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);

    const pending = await requestReversal(a1, { reference, reason: "member_request", note: "Member moved it by mistake" });
    expect(pending.status).toBe(202);
    expect(pending.body.description).toBe("The reversal is waiting for a second approver. Nothing moves until then.");
    const stored = (await ReversalRequest.findOne({}).lean())!;
    expect(stored).toMatchObject({ status: "pending", active: true, requiresSecondApprover: true, requestedBy: { role: "compliance_admin" }, amountCents: 120000, revision: 0, reversalJournalId: null, debits: [] });
    expect(stored.memberIds.map(String)).toEqual([m.id]);
    expect(pending.data.request).toMatchObject({ status: "pending", canApprove: false, canCancel: true });
    expect(await actions(AuditAction.ReversalRequested)).toEqual([["member_request", AuditOutcome.Success]]);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(0);
    expect(await Notification.countDocuments({ kind: NotificationKind.TransactionReversed })).toBe(0);
    expect([(await account(m.checking.id)).balanceCents, (await account(m.savings.id)).balanceCents]).toEqual([100000, 220000]);

    const own = await approveReversal(a1, stored.publicId);
    expect([own.status, own.reason, own.body.description]).toEqual([403, "requester_cannot_approve", "You requested this reversal, so someone else must approve it."]);
    expect((await approveReversal(teller, stored.publicId)).status).toBe(403);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPermissionDenied })).toBe(1);
    expect((await reversalOf(a2, stored.publicId)).data.request).toMatchObject({ canApprove: true, canCancel: false });

    const approved = await approveReversal(a2, stored.publicId, { note: "Checked with the member" });
    expect(approved.status).toBe(200);
    const reversal = await journalOf(JournalType.Reversal);
    expect(reversal).toMatchObject({ memo: "Reversal", idempotencyKey: `reversal:${journal._id}`, reversesJournalId: journal._id, relatedId: stored._id, initiator: { type: "staff", id: a2.id } });
    const entries = new Map((await LedgerEntry.find({ journalId: reversal._id }).lean()).map((entry) => [String(entry.accountId), entry]));
    expect(entries.get(m.savings.id)).toMatchObject({ side: "debit", amountCents: 120000, balanceAfterCents: 100000, description: expect.stringMatching(/^Reversal · /) });
    expect(entries.get(m.checking.id)).toMatchObject({ side: "credit", amountCents: 120000, balanceAfterCents: 220000 });
    expect((await ReversalRequest.findById(stored._id).lean())!).toMatchObject({
      status: "posted",
      approvedBy: { staffId: new mongoose.Types.ObjectId(a2.id), role: "compliance_admin" },
      approvalNote: "Checked with the member",
      decidedAt: expect.any(Date),
      reversalJournalId: reversal._id,
      debits: [{ accountId: new mongoose.Types.ObjectId(m.savings.id), amountCents: 120000, availableBeforeCents: 220000 }],
      revision: 1,
    });
    const audit = (await AuditLog.findOne({ action: AuditAction.ReversalApproved }).lean())!;
    expect(audit.actor).toMatchObject({ type: "staff", id: a2.id, role: "compliance_admin" });
    expect(await Notification.countDocuments({ kind: NotificationKind.TransactionReversed, subjectId: m.id })).toBe(1);
    const twice = await approveReversal(a2, stored.publicId);
    expect([twice.status, twice.reason]).toEqual([409, "request_not_pending"]);
  }, TIMEOUT);

  it("refuses an approval when the debited account is short, and the request stays pending at revision 0", async () => {
    const { m, reference } = await e18();
    const [a1, a2] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];
    const pending = await requestReversal(a1, { reference, reason: "member_request" });
    expect((await sendOwn(m, 120000, { from: m.savings.publicId, to: m.checking.publicId })).status).toBe(201);
    const refused = await approveReversal(a2, pending.data.request.id);
    expect([refused.status, refused.reason]).toEqual([422, "insufficient_funds"]);
    expect(refused.body.description).toMatch(/has only \$1,000\.00 available/);
    expect((await ReversalRequest.findOne({}).lean())!).toMatchObject({ status: "pending", revision: 0, active: true });
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(0);
  }, TIMEOUT);

  it("rejects with a reason (the journal may be requested again) and lets only the requester cancel", async () => {
    const { reference } = await e18();
    const [a1, a2] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];
    const first = await requestReversal(a1, { reference, reason: "member_request" });
    expect((await rejectReversal(a2, first.data.request.id, { reason: "other" })).status).toBe(400);
    const rejected = await rejectReversal(a2, first.data.request.id, { reason: "not_justified", note: "The member meant it" });
    expect(rejected.status).toBe(200);
    expect((await ReversalRequest.findOne({ publicId: first.data.request.id }).lean())!).toMatchObject({ status: "rejected", rejectedBy: { role: "compliance_admin" }, rejectReason: "not_justified", rejectNote: "The member meant it", decidedAt: expect.any(Date) });
    expect((await ReversalRequest.findOne({ publicId: first.data.request.id }).lean())!.active).toBeUndefined();
    expect(await actions(AuditAction.ReversalRejected)).toEqual([["not_justified", AuditOutcome.Success]]);

    const second = await requestReversal(a1, { reference, reason: "duplicate" });
    expect(second.status).toBe(202);
    const notMine = await cancelReversal(a2, second.data.request.id);
    expect([notMine.status, notMine.reason]).toEqual([403, "not_requester"]);
    expect((await cancelReversal(a1, second.data.request.id)).status).toBe(200);
    expect((await ReversalRequest.findOne({ publicId: second.data.request.id }).lean())!).toMatchObject({ status: "cancelled", cancelledAt: expect.any(Date) });
    expect(await actions(AuditAction.ReversalCancelled)).toEqual([[null, AuditOutcome.Success]]);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(0);
  }, TIMEOUT);
});

describe("reversals: what can be reversed (D75)", () => {
  it("refuses every type that isn't internal_transfer, p2p_transfer, fee or cash (7C), with its reason", async () => {
    await goTo("2027-03-08", 10);
    const m = await createPayer("Morgan", "Sample");
    await setBalance(m.checking.id, 90000);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const opening = await journalOf(JournalType.OpeningDeposit);
    const refused = await requestReversal(teller, { reference: opening.reference, reason: "posted_in_error" });
    expect([refused.status, refused.reason, refused.data.type]).toEqual([422, "not_reversible", "opening_deposit"]);
    expect(refused.body.description).toMatch(/starting funds/i);
    const quote = await quoteReversal(teller, opening.reference);
    expect(quote.data).toMatchObject({ reversible: false, refusal: "not_reversible" });
    const { NOT_REVERSIBLE, REVERSIBLE_TYPES } = await import("@/lib/server/reversal/constant");
    expect([...REVERSIBLE_TYPES].sort()).toEqual(["cash_deposit", "cash_withdrawal", "fee", "internal_transfer", "p2p_transfer"]);
    for (const type of Object.values(JournalType)) {
      if (!REVERSIBLE_TYPES.includes(type)) expect(NOT_REVERSIBLE[type], type).toEqual(expect.any(String));
    }
  }, TIMEOUT);

  it("a reversal itself can't be reversed", async () => {
    const { reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    await requestReversal(teller, { reference, reason: "posted_in_error" });
    const reversal = await journalOf(JournalType.Reversal);
    const refused = await requestReversal(teller, { reference: reversal.reference, reason: "posted_in_error" });
    expect([refused.status, refused.reason]).toEqual([422, "not_reversible"]);
  }, TIMEOUT);
});

describe("reversals: who may, and the guards (D75)", () => {
  it("teller and compliance_admin request; support is refused; members, no token, CSRF and origin are refused", async () => {
    const { a, reference } = await e8();
    const support = await createSignedInStaff(StaffRole.Support);
    const teller = await createSignedInStaff(StaffRole.Teller);
    expect((await requestReversal(support, { reference, reason: "posted_in_error" })).status).toBe(403);
    expect((await quoteReversal(support, reference)).status).toBe(403);
    expect((await reversals(support)).status).toBe(403);
    for (const jar of [a.jar, new CookieJar()]) {
      expect((await requestReversal({ jar }, { reference, reason: "posted_in_error" })).status).toBe(401);
      expect((await quoteReversal({ jar }, reference)).status).toBe(401);
    }
    expect((await requestReversal(teller, { reference, reason: "posted_in_error" }, { csrf: "missing" })).status).toBe(403);
    expect((await requestReversal(teller, { reference, reason: "posted_in_error" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(0);
  }, TIMEOUT);

  it("refuses unknown fields, bad reasons and notes, a missing or reused key, made-up references and ids, each audited", async () => {
    const { reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    for (const body of [
      { reference, reason: "posted_in_error", amountCents: 100 },
      { reference, reason: "posted_in_error", balanceCents: 0 },
      { reference, reason: "because" },
      { reference, reason: "other" },
      { reference, reason: "other", note: "  " },
      { reference, reason: "posted_in_error", note: "x".repeat(501) },
      { reference: "nope", reason: "posted_in_error" },
      { reason: "posted_in_error" },
    ]) {
      expect((await requestReversal(teller, body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    expect((await requestReversal(teller, { reference, reason: "posted_in_error" }, { key: null })).status).toBe(400);
    const unknown = await requestReversal(teller, { reference: "ABCDEFGHJKMN", reason: "posted_in_error" });
    expect(unknown.status).toBe(404);
    expect((await reversalOf(teller, "x".repeat(16))).status).toBe(404);
    expect((await approveReversal(teller, "../../etc")).status).toBe(403);
    const key = randomUUID();
    expect((await requestReversal(teller, { reference, reason: "other", note: "Asked by the branch" }, { key })).status).toBe(201);
    const reused = await requestReversal(teller, { reference, reason: "duplicate" }, { key });
    expect([reused.status, reused.reason]).toEqual([422, "key_mismatch"]);
    const reasons = (await actions(AuditAction.ReversalRefused)).map(([reason]) => reason);
    expect(reasons).toEqual([...Array(8).fill("invalid_request"), "invalid_key", "not_found", "not_found", "key_mismatch"]);
  }, TIMEOUT);

  it("is rate limited per address and per staff member", async () => {
    const { reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    await exhaust(RateLimitBucket.StaffReversals, "198.51.100.10");
    expect((await requestReversal(teller, { reference, reason: "posted_in_error" })).status).toBe(429);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(0);
  }, TIMEOUT);

  it("a teller sees their own requests; a compliance_admin the queue (oldest first, with the count) and all", async () => {
    const { reference: small } = await e8();
    const { reference: large } = await e18(false);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const otherTeller = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    await requestReversal(teller, { reference: small, reason: "posted_in_error" });
    await requestReversal(otherTeller, { reference: large, reason: "member_request" });
    expect((await reversals(teller)).data.requests.map((request: { journal: { reference: string } }) => request.journal.reference)).toEqual([small]);
    expect((await reversals(teller, { view: "queue" })).status).toBe(403);
    const queue = await reversals(admin, { view: "queue" });
    expect([queue.data.count, queue.data.requests.map((request: { status: string }) => request.status)]).toEqual([1, ["pending"]]);
    expect((await reversals(admin, { view: "all" })).data.requests).toHaveLength(2);
    // The refused queue is a refusal, not a list.
    expect(await AuditLog.countDocuments({ action: AuditAction.ReversalsListed })).toBe(3);
  }, TIMEOUT);
});

describe("reversals: races (D75)", () => {
  it("two requests for one journal at once: exactly one reversal", async () => {
    const { a, b, reference } = await e8();
    const [t1, t2] = [await createSignedInStaff(StaffRole.Teller), await createSignedInStaff(StaffRole.Teller)];
    const results = await Promise.all([requestReversal(t1, { reference, reason: "posted_in_error" }), requestReversal(t2, { reference, reason: "duplicate" })]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await Journal.countDocuments({ type: JournalType.Reversal })).toBe(1);
    expect([(await account(a.checking.id)).balanceCents, (await account(b.checking.id)).balanceCents]).toEqual([100000, 50000]);
  }, TIMEOUT);

  it("approve twice, approve against reject, approve against the requester's cancel: exactly one wins", async () => {
    await goTo("2027-03-08", 10);
    for (const other of ["approve", "reject", "cancel"] as const) {
      const { m, reference } = await e18(false);
      const [a1, a2, a3] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];
      const id = (await requestReversal(a1, { reference, reason: "member_request" })).data.request.id;
      const second = { approve: () => approveReversal(a3, id), reject: () => rejectReversal(a3, id), cancel: () => cancelReversal(a1, id) }[other];
      const results = await Promise.all([approveReversal(a2, id), second()]);
      expect(results.map(({ status }) => status).sort(), other).toEqual([200, 409]);
      expect(results.find(({ status }) => status === 409)!.reason).toBe("request_not_pending");
      const posted = await Journal.countDocuments({ type: JournalType.Reversal, reversesJournalId: (await ReversalRequest.findOne({ publicId: id }).lean())!.journalId });
      expect(posted).toBe(other === "approve" || results[0].status === 200 ? 1 : 0);
      expect((await account(m.checking.id)).balanceCents + (await account(m.savings.id)).balanceCents).toBe(320000);
    }
  }, TIMEOUT * 2);

  it("approve against a role change, the approver's or the requester's: never approved by someone who can't approve", async () => {
    await goTo("2027-03-08", 10);
    for (const whose of ["approver", "requester"] as const) {
      for (let round = 0; round < 3; round++) {
        const { m, reference } = await e18(false);
        const [a1, a2] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];
        const id = (await requestReversal(a1, { reference, reason: "member_request" })).data.request.id;
        const demoted = whose === "approver" ? a2 : a1;
        const [approved] = await Promise.all([approveReversal(a2, id), Staff.updateOne({ _id: demoted.id }, { $set: { role: StaffRole.Teller } })]);
        const stored = (await ReversalRequest.findOne({ publicId: id }).lean())!;
        if (whose === "requester") {
          // The requester's role doesn't decide an approval.
          expect(approved.status).toBe(200);
        } else {
          expect([200, 403]).toContain(approved.status);
          expect(stored.status).toBe(approved.status === 200 ? "posted" : "pending");
        }
        if (approved.status === 200) expect(stored.approvedBy).toMatchObject({ role: StaffRole.ComplianceAdmin });
        expect((await account(m.checking.id)).balanceCents + (await account(m.savings.id)).balanceCents).toBe(320000);
        // Once demoted, the approver is refused.
        if (whose === "approver" && approved.status === 403) expect((await approveReversal(a2, id)).status).toBe(403);
      }
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT * 2);

  it("a reversal against the member spending the debited money at the same moment: never below zero", async () => {
    const { b, reference } = await e8();
    const teller = await createSignedInStaff(StaffRole.Teller);
    const results = await Promise.all([requestReversal(teller, { reference, reason: "posted_in_error" }), sendOwn(b, 60000)]);
    const [reversal, spend] = results.map(({ status }) => status);
    expect([[201, 201].join(), [201, 422].join(), [422, 201].join()]).toContain([reversal, spend].join());
    expect(reversal === 201 && spend === 201).toBe(false);
    const checking = await account(b.checking.id);
    expect(checking.balanceCents - checking.holdsCents).toBeGreaterThanOrEqual(0);
  }, TIMEOUT);
});
