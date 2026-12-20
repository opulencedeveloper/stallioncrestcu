import mongoose, { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { GlCode } from "@/lib/server/account/enum";
import { Dispute } from "@/lib/server/dispute/entity";
import { DisputeStatus } from "@/lib/server/dispute/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { StaffRole } from "@/lib/server/staff/enum";
import { goTo, runThrough } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { addPayee, payBill } from "../../support/payees";
import { creditDispute, forMember, resolveDispute, submitDispute } from "../../support/reversals";
import { createSignedInStaff } from "../../support/security";
import { createPayer, sendOwn, type Payer } from "../../support/transfers";

// ledger:verify for disputes (D76, D77, Phase 6B task 3): each mistake
// planted straight in the database and caught.

const TIMEOUT = 120_000;
const raw = (name: string) => mongoose.connection.db!.collection(name);

// Three $60.00 bill payments past their return day, each disputed: d1 is
// E19 (provisional credit, part spent, resolved for the credit union: 3500
// taken back, 2500 written off), d2 provisional credit then resolved for the
// member, d3 only submitted.
async function setUp() {
  await goTo("2027-03-09", 10);
  const payers: Payer[] = [];
  const references: string[] = [];
  for (const [first, afterCents] of [["Jordan", 2000], ["Riley", 50000], ["Avery", 50000]] as const) {
    const member = await createPayer(first, "Sample", { checking: afterCents + 6000, savings: 10000 });
    const { payee } = await addPayee(member, ["velmorra-electric", "4410"]);
    const sent = await payBill(member, payee.id, 6000);
    expect(sent.status).toBe(201);
    payers.push(member);
    references.push(sent.transfer.reference);
  }
  for (const reference of references) await runThrough(reference, "returned");
  const bills = await Journal.find({ type: JournalType.Billpay }).sort({ _id: 1 }).lean();
  const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
  const ids: string[] = [];
  for (const [index, member] of payers.entries()) {
    const body = { accountId: member.checking.publicId!, reference: bills[index].reference, reason: "not_received", amountCents: 6000, description: "The biller says it never arrived." };
    const submitted = await submitDispute(member, body);
    expect(submitted.status).toBe(201);
    ids.push(submitted.data.dispute.id);
  }
  expect((await creditDispute(x, ids[0])).status).toBe(200);
  expect((await sendOwn(payers[0], 4500)).status).toBe(201);
  expect((await resolveDispute(x, ids[0], { outcome: "credit_union", reason: "transaction_authorized" })).status).toBe(200);
  expect((await creditDispute(x, ids[1])).status).toBe(200);
  expect((await resolveDispute(x, ids[1], forMember)).status).toBe(200);
  const [d1, d2, d3] = await Promise.all(ids.map(async (publicId) => (await Dispute.findOne({ publicId }).lean())!));
  return { payers, d1, d2, d3 };
}
type World = Awaited<ReturnType<typeof setUp>>;
const updateDispute = (id: Types.ObjectId, set: Record<string, unknown>) => raw("disputes").updateOne({ _id: id }, { $set: set });

const MISTAKES: Record<string, { plant: (world: World) => Promise<unknown>; says: string }> = {
  "a dispute for more than its entry": { plant: ({ d3 }) => updateDispute(d3._id, { amountCents: 6001 }), says: "6001 for an entry of 6000" },
  "a withdrawn dispute that still counts": { plant: ({ d3 }) => updateDispute(d3._id, { status: DisputeStatus.Withdrawn }), says: "withdrawn and counts" },
  "a dispute opened after 60 days": { plant: ({ d3 }) => updateDispute(d3._id, { submittedOn: "2027-06-30" }), says: "opened more than 60 days after the entry" },
  "a dispute that doesn't match its entry": { plant: ({ d3, payers }) => updateDispute(d3._id, { accountId: new Types.ObjectId(payers[2].savings.id) }), says: "doesn't match its entry" },
  "a provisional credit of another amount": { plant: ({ d2 }) => updateDispute(d2._id, { provisionalCents: 5999 }), says: "a provisional credit of 5999 for 6000" },
  "a provisional credit without its journal": { plant: ({ d2 }) => updateDispute(d2._id, { provisionalJournalId: null }), says: "the provisional credit and its journal disagree" },
  "a submitted dispute with money moved": { plant: ({ d3 }) => updateDispute(d3._id, { provisionalCents: 6000 }), says: "submitted with money moved" },
  "resolved for the member without a resolution journal": { plant: ({ d2 }) => updateDispute(d2._id, { resolutionJournalId: null }), says: "resolved_member without a resolution journal" },
  "taken back and written off not adding up": { plant: ({ d1 }) => updateDispute(d1._id, { shortfallCents: 2400 }), says: "took back 3500 and wrote off 2400 of 6000" },
  "taken back more than was available": { plant: ({ d1 }) => updateDispute(d1._id, { availableAtResolutionCents: 3400 }), says: "took back more than was available" },
  "a dispute's journal missing": { plant: ({ d2 }) => updateDispute(d2._id, { provisionalJournalId: new Types.ObjectId() }), says: "its dispute_credit journal is missing" },
  "two disputes sharing a journal": { plant: ({ d1, d2 }) => updateDispute(d2._id, { provisionalJournalId: d1.provisionalJournalId }), says: "shares journal" },
  "a dispute journal of the wrong type": {
    plant: ({ d2 }) => raw("journals").updateOne({ _id: d2.provisionalJournalId! }, { $set: { type: JournalType.DisputeResolution } }),
    says: "expected dispute_credit",
  },
  "a dispute journal that doesn't name its dispute": { plant: ({ d2 }) => raw("journals").updateOne({ _id: d2.resolutionJournalId! }, { $set: { relatedId: new Types.ObjectId() } }), says: "doesn't name its dispute" },
  "a dispute journal that moves the wrong lines": {
    plant: ({ d2 }) => raw("ledger_entries").updateOne({ journalId: d2.resolutionJournalId!, side: "credit" }, { $inc: { amountCents: 1 } }),
    says: "doesn't move what its state requires",
  },
  "a dispute journal without its dispute": { plant: ({ d2 }) => raw("disputes").deleteOne({ _id: d2._id }), says: "a dispute_credit without its dispute" },
  "DISPUTE_PROVISIONAL not the open provisional credits": { plant: ({ d3 }) => updateDispute(d3._id, { status: DisputeStatus.ProvisionalCredit }), says: `Internal account ${GlCode.DisputeProvisional}: holds 0` },
  "DISPUTE_LOSS not the member resolutions and shortfalls": {
    plant: () => raw("accounts").updateOne({ glCode: GlCode.DisputeLoss }, { $inc: { balanceCents: 1 } }),
    says: `Internal account ${GlCode.DisputeLoss}: holds 8501`,
  },
};

describe("ledger:verify for disputes (D76, D77)", () => {
  it("finds nothing wrong after a resolution for each side and an open dispute", async () => {
    await setUp();
    const report = await ledgerVerifier.run();
    expect([report.problems, report.disputes]).toEqual([[], 3]);
  }, TIMEOUT);

  it("two disputes of one entry can't even be stored: the unique index refuses it", async () => {
    const { d2, d3 } = await setUp();
    await expect(updateDispute(d3._id, { entryId: d2.entryId })).rejects.toMatchObject({ code: 11000 });
  }, TIMEOUT);

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    const world = await setUp();
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant(world);
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says)), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(world.payers[0].checking.accountNumber);
  }, TIMEOUT);
});
