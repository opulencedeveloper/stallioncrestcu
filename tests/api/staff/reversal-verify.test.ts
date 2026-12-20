import mongoose, { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { AuditAction } from "@/lib/server/audit/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { ReversalRequest } from "@/lib/server/reversal/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { goTo } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { approveReversal, requestReversal } from "../../support/reversals";
import { createSignedInStaff } from "../../support/security";
import { createPayer, payMember, sendOwn } from "../../support/transfers";

// ledger:verify for reversals (D75, Phase 6B task 2): each mistake planted
// straight in the database and caught.

const TIMEOUT = 120_000;
const raw = (name: string) => mongoose.connection.db!.collection(name);
const journalOf = async (type: JournalType) => (await Journal.findOne({ type }).sort({ _id: -1 }).lean())!;

// Two reversals: E8's $300.00 member-to-member transfer, posted at once by
// a teller, and E18's $1,200.00 own transfer, approved by a second
// compliance_admin.
async function setUp() {
  await goTo("2027-03-08", 10);
  const a = await createPayer("Jordan", "Sample", { checking: 100000, savings: 0 });
  const b = await createPayer("Riley", "Example", { checking: 50000, savings: 0 });
  expect((await payMember(a, b, 30000)).status).toBe(201);
  const p2p = await journalOf(JournalType.P2pTransfer);
  const m = await createPayer("Morgan", "Sample", { checking: 220000, savings: 100000 });
  expect((await sendOwn(m, 120000)).status).toBe(201);
  const own = await journalOf(JournalType.InternalTransfer);
  const teller = await createSignedInStaff(StaffRole.Teller);
  const a1 = await createSignedInStaff(StaffRole.ComplianceAdmin);
  const a2 = await createSignedInStaff(StaffRole.ComplianceAdmin);
  expect((await requestReversal(teller, { reference: p2p.reference, reason: "posted_in_error" })).status).toBe(201);
  const smallRequest = (await ReversalRequest.findOne({ journalId: p2p._id }).lean())!;
  const pending = await requestReversal(a1, { reference: own.reference, reason: "member_request" });
  expect(pending.status).toBe(202);
  const bigRequest = (await ReversalRequest.findOne({ journalId: own._id }).lean())!;
  expect((await approveReversal(a2, bigRequest.publicId)).status).toBe(200);
  const small = (await Journal.findOne({ reversesJournalId: p2p._id }).lean())!;
  const big = (await Journal.findOne({ reversesJournalId: own._id }).lean())!;
  return { a, p2p, own, small, big, smallId: smallRequest._id, bigId: bigRequest._id, a1, a2 };
}
type World = Awaited<ReturnType<typeof setUp>>;
const updateRequest = (id: Types.ObjectId, set: Record<string, unknown>) => raw("reversal_requests").updateOne({ _id: id }, { $set: set });

const MISTAKES: Record<string, { plant: (world: World) => Promise<unknown>; says: string }> = {
  "a reversal whose original is missing": { plant: ({ small }) => raw("journals").updateOne({ _id: small._id }, { $set: { reversesJournalId: new Types.ObjectId() } }), says: "its original journal is missing" },
  "a reversal of a type that can't be reversed": { plant: ({ p2p }) => raw("journals").updateOne({ _id: p2p._id }, { $set: { type: JournalType.Billpay } }), says: "which can't be reversed" },
  "a reversal whose entries don't mirror the original": {
    plant: ({ small }) => raw("ledger_entries").updateOne({ journalId: small._id, side: "credit" }, { $inc: { amountCents: 1 } }),
    says: "its entries don't mirror journal",
  },
  "a reversal without a posted request": { plant: ({ smallId }) => updateRequest(smallId, { status: "rejected" }), says: "no posted reversal request" },
  "a reversal requested by no staff member": { plant: ({ smallId }) => updateRequest(smallId, { "requestedBy.staffId": new Types.ObjectId() }), says: "requested by no staff member" },
  "a reversal without its audit record": {
    plant: ({ small }) => raw("audit_logs").updateOne({ action: AuditAction.ReversalPosted, "details.reversalJournalId": String(small._id) }, { $set: { "details.reversalJournalId": "someone-else" } }),
    says: "no audit record",
  },
  "a request whose amount isn't what the journal moved": { plant: ({ smallId }) => updateRequest(smallId, { amountCents: 29999 }), says: "the request says 29999" },
  "$1,000.00 and above without a second approver": { plant: ({ bigId }) => updateRequest(bigId, { approvedBy: null }), says: "120000 without a second approver" },
  "approved by its own requester": { plant: ({ bigId, a1 }) => updateRequest(bigId, { "approvedBy.staffId": new Types.ObjectId(a1.id) }), says: "approved by its own requester" },
  "approved by someone who can't approve": { plant: ({ bigId }) => updateRequest(bigId, { "approvedBy.role": StaffRole.Teller }), says: "approved by someone who can't approve" },
  "under the threshold, yet approved": { plant: ({ smallId, a2 }) => updateRequest(smallId, { approvedBy: { staffId: new Types.ObjectId(a2.id), role: StaffRole.ComplianceAdmin } }), says: "under the threshold, yet approved" },
  "a reversal that took a member below zero available": { plant: ({ smallId }) => updateRequest(smallId, { "debits.0.availableBeforeCents": 29999 }), says: "below zero available" },
  "a reversal's debit not recorded": { plant: ({ smallId }) => updateRequest(smallId, { debits: [] }), says: "isn't recorded" },
  "a posted request without its journal": { plant: ({ smallId }) => updateRequest(smallId, { reversalJournalId: null }), says: "posted without its journal" },
  "a pending request with a journal": { plant: ({ bigId }) => updateRequest(bigId, { status: "pending" }), says: "pending with a journal" },
};

describe("ledger:verify for reversals (D75)", () => {
  it("finds nothing wrong after a reversal at once and one with a second approver", async () => {
    await setUp();
    const report = await ledgerVerifier.run();
    expect([report.problems, report.reversals]).toEqual([[], 2]);
  }, TIMEOUT);

  it("a journal reversed twice can't even be stored: the unique index refuses it", async () => {
    const { big, p2p } = await setUp();
    await expect(raw("journals").updateOne({ _id: big._id }, { $set: { reversesJournalId: p2p._id } })).rejects.toMatchObject({ code: 11000 });
  }, TIMEOUT);

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    const world = await setUp();
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant(world);
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says)), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(world.a.checking.accountNumber);
  }, TIMEOUT);
});
