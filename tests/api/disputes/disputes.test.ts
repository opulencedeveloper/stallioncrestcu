import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { Dispute } from "@/lib/server/dispute/entity";
import { JournalClaim } from "@/lib/server/ledger/claim";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { StaffRole } from "@/lib/server/staff/enum";
import { glBalance, goTo, runThrough } from "../../support/external";
import { CookieJar } from "../../support/http";
import { account } from "../../support/ledger";
import { addPayee, payBill } from "../../support/payees";
import {
  creditDispute,
  disputeQueue,
  forCreditUnion,
  forMember,
  myDispute,
  myDisputes,
  quoteDispute,
  requestReversal,
  resolveDispute,
  staffDispute,
  submitDispute,
  withdrawDispute,
} from "../../support/reversals";
import { createSignedInStaff } from "../../support/security";
import { placeHold, publicIdOf } from "../../support/staff-members";
import { createPayer, payMember, rowsOf, sendOwn, type Payer } from "../../support/transfers";

const TIMEOUT = 120_000;
const journalOf = async (type: JournalType) => (await Journal.findOne({ type }).sort({ _id: -1 }).lean())!;
const refusals = async () => (await AuditLog.find({ action: AuditAction.DisputeRefused }).sort({ seq: 1 }).lean()).map(({ reason }) => reason);
const gl = async () => ({ provisional: await glBalance(GlCode.DisputeProvisional), loss: await glBalance(GlCode.DisputeLoss) });
const notes = async (member: Payer, kind: NotificationKind) => Notification.find({ subjectId: member.id, kind }).lean();

// E9's payment: $60.00 to Velmorra Electric on 2027-03-09, delivered and
// past its return day. `afterCents`: what C holds after it.
async function paidBill(afterCents = 50000) {
  await goTo("2027-03-09", 10);
  const member = await createPayer("Jordan", "Sample", { checking: afterCents + 6000, savings: 10000 });
  const { payee } = await addPayee(member, ["velmorra-electric", "4410"]);
  const sent = await payBill(member, payee.id, 6000);
  expect(sent.status).toBe(201);
  await runThrough(sent.transfer.reference, "returned");
  const journal = await journalOf(JournalType.Billpay);
  return { member, journal, reference: journal.reference, body: { accountId: member.checking.publicId!, reference: journal.reference, reason: "not_received", amountCents: 6000, description: "The biller says it never arrived." } };
}

describe("E9: a member disputes a $60.00 bill payment; staff post provisional credit and resolve it (D76, D77), field by field", () => {
  it("submits on 2027-03-20 without moving money, then provisional credit, then resolved for the member", async () => {
    const { member, journal, reference, body } = await paidBill();
    await goTo("2027-03-20", 10);
    expect((await account(member.checking.id)).balanceCents).toBe(50000);
    const quote = await quoteDispute(member, member.checking.publicId!, reference);
    expect(quote.data).toMatchObject({ transaction: { reference, type: "billpay", date: "2027-03-09", amountCents: 6000 }, disputable: true, why: null, maxCents: 6000, dispute: null });
    expect((await rowsOf(member, member.checking.publicId!)).find((each) => each.reference === reference)).toMatchObject({ disputable: true, dispute: null });

    const key = randomUUID();
    const submitted = await submitDispute(member, body, { key });
    expect([submitted.status, submitted.body.description]).toEqual([201, "Your dispute was received."]);
    const stored = (await Dispute.findOne({}).lean())!;
    expect(stored).toMatchObject({
      status: "submitted",
      slot: 1,
      counts: true,
      amountCents: 6000,
      entryAmountCents: 6000,
      entryDate: "2027-03-09",
      submittedOn: "2027-03-20",
      reason: "not_received",
      description: "The biller says it never arrived.",
      journalId: journal._id,
      journalType: "billpay",
      provisionalCents: 0,
      provisionalJournalId: null,
      resolutionJournalId: null,
      revision: 0,
    });
    const reference8 = `DSP-${stored.publicId.slice(0, 8).toUpperCase()}`;
    expect(submitted.data.dispute).toEqual({
      id: stored.publicId,
      reference: reference8,
      status: "submitted",
      amountCents: 6000,
      entryAmountCents: 6000,
      account: { id: member.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      transaction: { reference, type: "billpay", date: "2027-03-09", text: expect.stringMatching(/^To Velmorra Electric/) },
      reason: "not_received",
      description: "The biller says it never arrived.",
      submittedAt: expect.any(String),
      provisionalCents: 0,
      takenBackCents: null,
      resolvedAt: null,
      steps: [{ action: "submitted", at: expect.any(String) }],
      canWithdraw: true,
    });
    expect((await JournalClaim.findById(journal._id).lean())?.writes).toBe(1);
    const audit = (await AuditLog.findOne({ action: AuditAction.DisputeSubmitted }).lean())!;
    expect(audit).toMatchObject({ actor: { type: "member", id: member.id }, outcome: "success", target: { type: "dispute", id: String(stored._id) }, reason: "not_received", details: { dispute: stored.publicId, reference, amountCents: 6000 } });
    expect(JSON.stringify(audit)).not.toContain("never arrived");
    const [received] = await notes(member, NotificationKind.DisputeReceived);
    expect(received.body).toBe(`We received your dispute ${reference8} about $60.00 to Velmorra Electric ${received.body.match(/••••\d{4}/)![0]}. We'll tell you what we decide.`);
    expect((await account(member.checking.id)).balanceCents).toBe(50000);
    expect(await gl()).toEqual({ provisional: 0, loss: 0 });
    // C's row of P says disputed, with the dispute (E9).
    const row = (await rowsOf(member, member.checking.publicId!)).find((each) => each.reference === reference)!;
    expect(row).toMatchObject({ dispute: { id: stored.publicId, status: "submitted" }, disputable: false });
    // The same key: the first answer.
    expect((await submitDispute(member, body, { key })).body).toEqual(submitted.body);
    // A second dispute of the same entry.
    const twice = await submitDispute(member, body);
    expect([twice.status, twice.reason]).toEqual([409, "already_disputed"]);

    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const credited = await creditDispute(x, stored.publicId, { reason: "investigation_ongoing", note: "Biller asked" });
    expect(credited.status).toBe(200);
    const credit = await journalOf(JournalType.DisputeCredit);
    expect(credit).toMatchObject({ memo: "Provisional credit", idempotencyKey: `dispute-credit:${stored._id}`, relatedId: stored._id, entryCount: 2 });
    const creditEntries = await LedgerEntry.find({ journalId: credit._id }).lean();
    expect(creditEntries.find((entry) => String(entry.accountId) === member.checking.id)).toMatchObject({ side: "credit", amountCents: 6000, balanceAfterCents: 56000, description: `Provisional credit · dispute ${reference8}` });
    expect(await gl()).toEqual({ provisional: 6000, loss: 0 });
    expect((await Dispute.findById(stored._id).lean())!).toMatchObject({ status: "provisional_credit", provisionalCents: 6000, provisionalJournalId: credit._id, revision: 1 });
    const [creditNote] = await notes(member, NotificationKind.DisputeProvisionalCredit);
    expect(creditNote).toMatchObject({ title: "Provisional credit for your dispute", journalId: credit._id });
    expect(creditNote.body).toMatch(new RegExp(`^\\$60\\.00 is in your checking ••••\\d{4} while we look into dispute ${reference8}\\.$`));
    // Twice: refused, nothing moves; the member can't withdraw any more.
    const again = await creditDispute(x, stored.publicId);
    expect([again.status, again.reason]).toEqual([409, "already_credited"]);
    expect((await withdrawDispute(member, stored.publicId)).status).toBe(409);

    const resolved = await resolveDispute(x, stored.publicId, forMember);
    expect(resolved.status).toBe(200);
    const resolution = await journalOf(JournalType.DisputeResolution);
    expect(resolution).toMatchObject({ memo: "Dispute resolved", idempotencyKey: `dispute-resolve:${stored._id}`, relatedId: stored._id });
    expect((await account(member.checking.id)).balanceCents).toBe(56000);
    expect(await gl()).toEqual({ provisional: 0, loss: 6000 });
    const after = (await Dispute.findById(stored._id).lean())!;
    expect(after).toMatchObject({ status: "resolved_member", resolutionJournalId: resolution._id, counts: true, resolvedAt: expect.any(Date) });
    expect(after.slot).toBeUndefined();
    const [final] = await notes(member, NotificationKind.DisputeResolvedForMember);
    expect(final.body).toBe(`The $60.00 credit for dispute ${reference8} is now final.`);
    for (const note of await Notification.find({ subjectId: member.id }).lean()) expect(JSON.stringify(note)).not.toMatch(/Biller asked|investigation_ongoing|claim_confirmed/);
    // The member's view never has a staff note.
    expect(JSON.stringify((await myDispute(member, stored.publicId)).data)).not.toContain("Biller asked");
    // Still one per entry, for good (owner, 2026-12-20).
    expect((await submitDispute(member, body)).reason).toBe("already_disputed");
    expect(await AuditLog.countDocuments({ action: AuditAction.DisputeResolved })).toBe(1);
  }, TIMEOUT);

  it("resolved for the member without provisional credit credits C; for the credit union without it moves nothing", async () => {
    const { member, body } = await paidBill();
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await submitDispute(member, body)).data.dispute.id;
    expect((await resolveDispute(x, id, forMember)).status).toBe(200);
    const resolution = await journalOf(JournalType.DisputeResolution);
    const entries = await LedgerEntry.find({ journalId: resolution._id }).lean();
    expect(entries.find((entry) => String(entry.accountId) === member.checking.id)).toMatchObject({ side: "credit", amountCents: 6000, description: expect.stringMatching(/^Dispute credit · DSP-/) });
    expect((await account(member.checking.id)).balanceCents).toBe(56000);
    expect(await gl()).toEqual({ provisional: 0, loss: 6000 });

    const other = await paidBillFor(member);
    const second = (await submitDispute(member, { ...body, reference: other })).data.dispute.id;
    expect((await resolveDispute(x, second, forCreditUnion)).status).toBe(200);
    expect(await Journal.countDocuments({ type: JournalType.DisputeReversal })).toBe(0);
    expect((await Dispute.findOne({ publicId: second }).lean())!).toMatchObject({ status: "resolved_bank", resolutionJournalId: null });
    const [closed] = await notes(member, NotificationKind.DisputeClosed);
    expect(closed.body).toMatch(/^We reviewed dispute DSP-\w{8} and found the payment correct\. Nothing changes in your account\.$/);
  }, TIMEOUT);

  it("withdrawn while submitted: nothing moves, and the entry may be disputed again", async () => {
    const { member, body } = await paidBill();
    const id = (await submitDispute(member, body)).data.dispute.id;
    const withdrawn = await withdrawDispute(member, id);
    expect([withdrawn.status, withdrawn.data.dispute.status]).toEqual([200, "withdrawn"]);
    const stored = (await Dispute.findOne({ publicId: id }).lean())!;
    expect([stored.slot, stored.counts]).toEqual([undefined, undefined]);
    expect(await AuditLog.countDocuments({ action: AuditAction.DisputeWithdrawn })).toBe(1);
    expect((await submitDispute(member, body)).status).toBe(201);
    expect((await myDisputes(member)).data.disputes.map((dispute: { status: string }) => dispute.status)).toEqual(["submitted", "withdrawn"]);
  }, TIMEOUT);
});

// Another paid bill for the same member, a business day later each time.
async function paidBillFor(member: Payer) {
  const { payee } = await addPayee(member, ["tolvane-water", "2093"]);
  const sent = await payBill(member, payee.id, 6000);
  await runThrough(sent.transfer.reference, "returned");
  return (await journalOf(JournalType.Billpay)).reference;
}

describe("E19: provisional credit taken back after the member spent part of it (D77), field by field", () => {
  it("takes back what is available, writes the shortfall off to DISPUTE_LOSS, never below zero", async () => {
    const { member, body } = await paidBill(2000);
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await submitDispute(member, body)).data.dispute.id;
    await creditDispute(x, id);
    expect((await account(member.checking.id)).balanceCents).toBe(8000);
    expect((await sendOwn(member, 4500)).status).toBe(201);
    const resolved = await resolveDispute(x, id, { outcome: "credit_union", reason: "transaction_authorized" });
    expect(resolved.status).toBe(200);
    const dispute = (await Dispute.findOne({ publicId: id }).lean())!;
    const taken = await journalOf(JournalType.DisputeReversal);
    expect(taken).toMatchObject({ memo: "Provisional credit taken back", idempotencyKey: `dispute-resolve:${dispute._id}`, relatedId: dispute._id, entryCount: 3 });
    const entries = await LedgerEntry.find({ journalId: taken._id }).lean();
    expect(entries.find((entry) => String(entry.accountId) === member.checking.id)).toMatchObject({ side: "debit", amountCents: 3500, balanceAfterCents: 0, description: expect.stringMatching(/^Provisional credit taken back · DSP-/) });
    expect(entries.map(({ side, amountCents }) => [side, amountCents]).sort()).toEqual([["credit", 6000], ["debit", 2500], ["debit", 3500]]);
    expect(dispute).toMatchObject({ status: "resolved_bank", takenBackCents: 3500, shortfallCents: 2500, availableAtResolutionCents: 3500 });
    expect(dispute.slot).toBeUndefined();
    expect((await account(member.checking.id)).balanceCents).toBe(0);
    expect(await gl()).toEqual({ provisional: 0, loss: 2500 });
    expect((await AuditLog.findOne({ action: AuditAction.DisputeResolved }).lean())!.details).toMatchObject({ outcome: "credit_union", takenBackCents: 3500, shortfallCents: 2500 });
    const [closed] = await notes(member, NotificationKind.DisputeClosed);
    expect(closed.body).toMatch(/^We reviewed dispute DSP-\w{8} and found the payment correct\. We took back \$35\.00 of the \$60\.00 provisional credit from your checking ••••\d{4}\.$/);
    expect((await staffDispute(x, id)).data.dispute).toMatchObject({ takenBackCents: 3500, shortfallCents: 2500 });
  }, TIMEOUT);

  it.each([
    [1000, 2500],
    [3500, 0],
  ])("with a staff hold of %i takes back %i and writes the rest off", async (holdCents, takenBack) => {
    const { member, body } = await paidBill(2000);
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await submitDispute(member, body)).data.dispute.id;
    await creditDispute(x, id);
    await sendOwn(member, 4500);
    expect((await placeHold(x, await publicIdOf(member.id), { accountId: member.checking.publicId, amountCents: holdCents, reason: "account_review" })).status).toBe(201);
    expect((await resolveDispute(x, id, forCreditUnion)).status).toBe(200);
    const dispute = (await Dispute.findOne({ publicId: id }).lean())!;
    expect([dispute.takenBackCents, dispute.shortfallCents]).toEqual([takenBack, 6000 - takenBack]);
    const entries = await LedgerEntry.find({ journalId: dispute.resolutionJournalId }).lean();
    expect(entries.some((entry) => String(entry.accountId) === member.checking.id)).toBe(takenBack > 0);
    const checking = await account(member.checking.id);
    expect(checking.balanceCents - checking.holdsCents).toBe(0);
    expect(await gl()).toEqual({ provisional: 0, loss: 6000 - takenBack });
  }, TIMEOUT);
});

describe("disputes: what can be disputed (D76)", () => {
  it("only debits of p2p sent, ach_out, billpay and fee; not credits, own transfers, opening deposits, or another member's account", async () => {
    await goTo("2027-03-08", 10);
    const a = await createPayer("Jordan", "Sample", { checking: 100000, savings: 10000 });
    const b = await createPayer("Riley", "Example", { checking: 50000 });
    await payMember(a, b, 2000);
    const p2p = await journalOf(JournalType.P2pTransfer);
    await sendOwn(a, 1000);
    const own = await journalOf(JournalType.InternalTransfer);
    const opening = await journalOf(JournalType.OpeningDeposit);
    const ask = (who: Payer, accountId: string, reference: string) => submitDispute(who, { accountId, reference, reason: "not_authorized", amountCents: 1000, description: "Not me" });
    expect((await ask(b, b.checking.publicId!, p2p.reference)).reason).toBe("not_disputable");
    expect((await ask(a, a.checking.publicId!, own.reference)).reason).toBe("not_disputable");
    expect((await ask(a, a.checking.publicId!, opening.reference)).status).toBeGreaterThanOrEqual(404);
    expect((await ask(b, a.checking.publicId!, p2p.reference)).status).toBe(404);
    expect((await ask(a, a.checking.publicId!, p2p.reference)).status).toBe(201);
    const { DISPUTABLE_TYPES } = await import("@/lib/server/dispute/service");
    expect([...DISPUTABLE_TYPES].sort()).toEqual(["ach_out", "billpay", "fee", "p2p_transfer"]);
  }, TIMEOUT);

  it("not yet while a bill payment can still come back; not after 60 days; not more than the entry; at most 10 open", async () => {
    await goTo("2027-03-09", 10);
    const member = await createPayer("Jordan", "Sample", { checking: 100000 });
    const { payee } = await addPayee(member, ["velmorra-electric", "4410"]);
    const sent = await payBill(member, payee.id, 6000);
    await runThrough(sent.transfer.reference, "cutoff");
    const journal = await journalOf(JournalType.Billpay);
    const body = { accountId: member.checking.publicId!, reference: journal.reference, reason: "not_received", amountCents: 6000, description: "Never arrived" };
    expect((await submitDispute(member, body)).reason).toBe("not_yet");
    await runThrough(sent.transfer.reference, "returned");
    expect((await submitDispute(member, { ...body, amountCents: 6001 })).reason).toBe("amount_too_large");
    // 60 calendar days after 2027-03-09 is 2027-05-08, the last day.
    await goTo("2027-05-08", 23, 59);
    expect((await quoteDispute(member, member.checking.publicId!, journal.reference)).data.disputable).toBe(true);
    await goTo("2027-05-09", 0, 1);
    expect((await submitDispute(member, body)).reason).toBe("too_late");
    expect(await refusals()).toEqual(["not_yet", "amount_too_large", "too_late"]);
  }, TIMEOUT);

  it("at most 10 open disputes at a time", async () => {
    await goTo("2027-03-08", 10);
    const a = await createPayer("Jordan", "Sample", { checking: 100000 });
    const b = await createPayer("Riley", "Example", { checking: 0 });
    const references: string[] = [];
    for (let i = 0; i < 11; i++) {
      expect((await payMember(a, b, 100)).status).toBe(201);
      references.push((await journalOf(JournalType.P2pTransfer)).reference);
    }
    for (const reference of references.slice(0, 10)) expect((await submitDispute(a, { accountId: a.checking.publicId!, reference, reason: "duplicate", amountCents: 100, description: "Twice" })).status).toBe(201);
    const eleventh = await submitDispute(a, { accountId: a.checking.publicId!, reference: references[10], reason: "duplicate", amountCents: 100, description: "Twice" });
    expect([eleventh.status, eleventh.reason]).toEqual([422, "too_many_open"]);
    expect(new Set((await Dispute.find({}).lean()).map(({ slot }) => slot)).size).toBe(10);
  }, TIMEOUT);

  it("a reversed transaction can't be disputed, and a disputed one can't be reversed (owner, 2026-12-20)", async () => {
    await goTo("2027-03-08", 10);
    const a = await createPayer("Jordan", "Sample", { checking: 100000 });
    const b = await createPayer("Riley", "Example", { checking: 50000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    await payMember(a, b, 2000);
    const first = await journalOf(JournalType.P2pTransfer);
    await payMember(a, b, 3000);
    const second = await journalOf(JournalType.P2pTransfer);
    expect((await requestReversal(teller, { reference: first.reference, reason: "posted_in_error" })).status).toBe(201);
    const body = (reference: string) => ({ accountId: a.checking.publicId!, reference, reason: "not_authorized", amountCents: 1000, description: "Not me" });
    expect((await submitDispute(a, body(first.reference))).reason).toBe("reversed");
    const id = (await submitDispute(a, body(second.reference))).data.dispute.id;
    expect((await requestReversal(teller, { reference: second.reference, reason: "posted_in_error" })).reason).toBe("dispute_open");
    await withdrawDispute(a, id);
    expect((await requestReversal(teller, { reference: second.reference, reason: "posted_in_error" })).status).toBe(201);
  }, TIMEOUT);
});

describe("disputes: who may, and the guards (D76, D77)", () => {
  it("only compliance_admin resolves; members and staff are kept to their own routes; CSRF and origin refused", async () => {
    const { member, body } = await paidBill();
    const other = await createPayer("Riley", "Example");
    const id = (await submitDispute(member, body)).data.dispute.id;
    const teller = await createSignedInStaff(StaffRole.Teller);
    const support = await createSignedInStaff(StaffRole.Support);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    for (const staff of [teller, support]) {
      expect((await disputeQueue(staff)).status).toBe(403);
      expect((await creditDispute(staff, id)).status).toBe(403);
      expect((await resolveDispute(staff, id, forMember)).status).toBe(403);
    }
    for (const jar of [member.jar, new CookieJar()]) {
      expect((await disputeQueue({ jar })).status).toBe(401);
      expect((await creditDispute({ jar }, id)).status).toBe(401);
    }
    for (const jar of [admin.jar, new CookieJar()]) {
      expect((await submitDispute({ jar }, body)).status).toBe(401);
      expect((await myDisputes({ jar })).status).toBe(401);
    }
    expect((await myDispute(other, id)).status).toBe(404);
    expect((await withdrawDispute(other, id)).status).toBe(404);
    expect((await creditDispute(admin, id, undefined, { csrf: "missing" })).status).toBe(403);
    expect((await submitDispute(member, body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await creditDispute(admin, "x".repeat(16))).status).toBe(404);
    expect((await disputeQueue(admin)).data).toMatchObject({ count: 1, disputes: [{ id, status: "submitted", amountCents: 6000, type: "billpay", member: { name: "Jordan S.", memberNumber: expect.stringMatching(/^••••-[A-Z0-9]{4}$/) } }] });
    expect(await gl()).toEqual({ provisional: 0, loss: 0 });
  }, TIMEOUT);

  it("refuses unknown fields, bad amounts, reasons by outcome, notes, a missing or reused key", async () => {
    const { member, body } = await paidBill();
    for (const bad of [
      { ...body, balanceCents: 0 },
      { ...body, amountCents: "6000" },
      { ...body, amountCents: 0 },
      { ...body, amountCents: 10.5 },
      { ...body, reason: "because" },
      { ...body, description: "" },
      { ...body, description: "x".repeat(501) },
      { ...body, accountId: "nope" },
    ]) {
      expect((await submitDispute(member, bad)).status, JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    expect((await submitDispute(member, body, { key: null })).status).toBe(400);
    const key = randomUUID();
    const id = (await submitDispute(member, body, { key })).data.dispute.id;
    expect((await submitDispute(member, { ...body, amountCents: 100 }, { key })).reason).toBe("key_mismatch");
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    for (const bad of [{ outcome: "member", reason: "no_error_found" }, { outcome: "credit_union", reason: "goodwill" }, { outcome: "member", reason: "other" }, { outcome: "nobody", reason: "goodwill" }, { ...forMember, amountCents: 1 }]) {
      expect((await resolveDispute(admin, id, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await creditDispute(admin, id, { reason: "investigation_ongoing", amountCents: 1 })).status).toBe(400);
    expect((await resolveDispute(admin, id, { outcome: "member", reason: "other", note: "Biller confirmed" })).status).toBe(200);
  }, TIMEOUT);
});

describe("disputes: races (D76, D77)", () => {
  it("two disputes of one entry at once: exactly one", async () => {
    const { member, body } = await paidBill();
    const results = await Promise.all([submitDispute(member, body), submitDispute(member, { ...body, reason: "wrong_amount" })]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await Dispute.countDocuments({ counts: true })).toBe(1);
  }, TIMEOUT);

  it("provisional credit twice, resolve twice, for the member against for the credit union: exactly one each", async () => {
    const { member, body } = await paidBill();
    const [x, y] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];
    const id = (await submitDispute(member, body)).data.dispute.id;
    const credits = await Promise.all([creditDispute(x, id), creditDispute(y, id)]);
    expect(credits.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await Journal.countDocuments({ type: JournalType.DisputeCredit })).toBe(1);
    const resolutions = await Promise.all([resolveDispute(x, id, forMember), resolveDispute(y, id, forCreditUnion)]);
    expect(resolutions.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await Journal.countDocuments({ type: mongoose.trusted({ $in: [JournalType.DisputeResolution, JournalType.DisputeReversal] }) as never })).toBe(1);
    expect(((await resolveDispute(x, id, forMember)).reason)).toBe("not_open");
  }, TIMEOUT);

  it("withdraw against provisional credit: exactly one", async () => {
    const { member, body } = await paidBill();
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await submitDispute(member, body)).data.dispute.id;
    const [withdrawn, credited] = await Promise.all([withdrawDispute(member, id), creditDispute(x, id)]);
    expect([withdrawn.status, credited.status].sort()).toEqual([200, 409]);
    const stored = (await Dispute.findOne({ publicId: id }).lean())!;
    expect(stored.status === "withdrawn" ? 0 : 6000).toBe(stored.provisionalCents);
  }, TIMEOUT);

  it("for the credit union against the member spending the credit: never below zero", async () => {
    const { member, body } = await paidBill(2000);
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await submitDispute(member, body)).data.dispute.id;
    await creditDispute(x, id);
    const [resolved] = await Promise.all([resolveDispute(x, id, forCreditUnion), sendOwn(member, 7000)]);
    expect(resolved.status).toBe(200);
    const checking = await account(member.checking.id);
    expect(checking.balanceCents - checking.holdsCents).toBeGreaterThanOrEqual(0);
    const stored = (await Dispute.findOne({ publicId: id }).lean())!;
    expect(stored.takenBackCents! + stored.shortfallCents!).toBe(6000);
  }, TIMEOUT);

  it("provisional credit against the member's own transfer at the same moment: both, or the transfer refused; never below zero", async () => {
    const { member, body } = await paidBill(0);
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const id = (await submitDispute(member, body)).data.dispute.id;
    const [credit, spend] = await Promise.all([creditDispute(x, id), sendOwn(member, 5000)]);
    expect(credit.status).toBe(200);
    expect([201, 422]).toContain(spend.status);
    const checking = await account(member.checking.id);
    expect(checking.balanceCents).toBe(spend.status === 201 ? 1000 : 6000);
    expect(checking.balanceCents - checking.holdsCents).toBeGreaterThanOrEqual(0);
    expect(await gl()).toEqual({ provisional: 6000, loss: 0 });
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("a reversal against a new dispute of the same journal at the same moment: one of them", async () => {
    await goTo("2027-03-08", 10);
    const a = await createPayer("Jordan", "Sample", { checking: 100000 });
    const b = await createPayer("Riley", "Example", { checking: 50000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    await payMember(a, b, 2000);
    const { reference } = await journalOf(JournalType.P2pTransfer);
    const [reversal, dispute] = await Promise.all([
      requestReversal(teller, { reference, reason: "posted_in_error" }),
      submitDispute(a, { accountId: a.checking.publicId!, reference, reason: "not_authorized", amountCents: 2000, description: "Not me" }),
    ]);
    expect([reversal.status, dispute.status].sort()).toEqual([201, 409]);
    expect((await Journal.countDocuments({ type: JournalType.Reversal })) + (await Dispute.countDocuments({}))).toBe(1);
  }, TIMEOUT);
});
