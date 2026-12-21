import mongoose, { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { CashRequest } from "@/lib/server/cash/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { ReversalRequest } from "@/lib/server/reversal/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { approveCash, deposit, postCash, withdrawal } from "../../support/cash";
import { goTo } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { requestReversal } from "../../support/reversals";
import { createSignedInStaff } from "../../support/security";
import { publicIdOf } from "../../support/staff-members";
import { createPayer } from "../../support/transfers";

// ledger:verify for cash at the counter (D105-D109, Phase 7C task 3): each
// mistake planted straight in the database and caught.

const TIMEOUT = 120_000;
const raw = (name: string) => mongoose.connection.db!.collection(name);

// A teller's $500.00 deposit (posted at once, then reversed by another
// teller), a Manager's $1,200.00 withdrawal approved by a second Manager,
// and the next day a $200.00 withdrawal posted at once.
async function setUp() {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Avila", { checking: 300000, savings: 0 });
  const memberId = await publicIdOf(member.id);
  const checking = member.checking.publicId!;
  const teller = await createSignedInStaff(StaffRole.Teller);
  const other = await createSignedInStaff(StaffRole.Teller);
  const a1 = await createSignedInStaff(StaffRole.ComplianceAdmin);
  const a2 = await createSignedInStaff(StaffRole.ComplianceAdmin);
  const small = await postCash(teller, deposit(memberId, checking, 50000));
  expect(small.status).toBe(201);
  expect((await requestReversal(other, { reference: small.data.request.reference, reason: "posted_in_error" })).status).toBe(201);
  const big = await postCash(a1, withdrawal(memberId, checking, 120000));
  expect((await approveCash(a2, big.data.request.id)).status).toBe(200);
  // The next day: the $1,200.00 doesn't count towards it.
  await goTo("2027-03-09", 10);
  const out = await postCash(teller, withdrawal(memberId, checking, 20000));
  expect(out.status).toBe(201);
  const id = async (publicId: string) => (await CashRequest.findOne({ publicId }).lean())!;
  const smallRequest = await id(small.data.request.id);
  return { member, teller, a1, small: smallRequest, big: await id(big.data.request.id), out: await id(out.data.request.id) };
}
type World = Awaited<ReturnType<typeof setUp>>;
const updateRequest = (id: Types.ObjectId, set: Record<string, unknown>) => raw("cash_requests").updateOne({ _id: id }, { $set: set });

const MISTAKES: Record<string, { plant: (world: World) => Promise<unknown>; says: string }> = {
  "a cash journal without its request": { plant: ({ big }) => raw("journals").updateOne({ _id: big.journalId! }, { $set: { relatedId: new Types.ObjectId() } }), says: "no cash request" },
  "a posted request without its journal": { plant: ({ out }) => raw("journals").updateOne({ _id: out.journalId! }, { $set: { relatedId: new Types.ObjectId() } }), says: "posted without its journal" },
  "a rejected request with a journal": { plant: ({ out }) => updateRequest(out._id, { status: "rejected" }), says: "rejected with a journal" },
  "a request whose amount isn't what the journal moved": { plant: ({ out }) => updateRequest(out._id, { amountCents: 19999 }), says: "the member's entry doesn't match" },
  "a request on another account than the journal's": { plant: ({ out, member }) => updateRequest(out._id, { accountId: new Types.ObjectId(member.savings.id) }), says: "the member's entry doesn't match" },
  "a deposit's journal kept as a withdrawal": { plant: ({ out }) => updateRequest(out._id, { direction: "deposit" }), says: "a cash_withdrawal for a deposit" },
  "TELLER_CASH not the deposits less the withdrawals": { plant: ({ big }) => updateRequest(big._id, { amountCents: 120001 }), says: "Internal account TELLER_CASH: holds" },
  "$1,000.00 or more in a day without a second person": { plant: ({ big }) => updateRequest(big._id, { approvedBy: null, requiresSecondApprover: false, postedBeforeCents: 0 }), says: "without a second person" },
  "a threshold that doesn't follow from its numbers": { plant: ({ out }) => updateRequest(out._id, { requiresSecondApprover: true }), says: "its threshold doesn't follow" },
  "approved by its own requester": { plant: ({ big, a1 }) => updateRequest(big._id, { "approvedBy.staffId": new Types.ObjectId(a1.id) }), says: "approved by its own requester" },
  "approved by someone who isn't a Manager": { plant: ({ big }) => updateRequest(big._id, { "approvedBy.role": StaffRole.Teller }), says: "approved by someone who isn't a Manager" },
  "requested by no staff member": { plant: ({ out }) => updateRequest(out._id, { "requestedBy.staffId": new Types.ObjectId() }), says: "requested by no staff member" },
  "a withdrawal over the available balance": { plant: ({ out }) => updateRequest(out._id, { availableBeforeCents: 19999 }), says: "more than the available balance" },
  "a withdrawal without the ID check": { plant: ({ out }) => updateRequest(out._id, { idChecked: null }), says: "without the ID check" },
  "a day record that isn't the day's postings": { plant: () => raw("cash_days").updateOne({}, { $inc: { depositedCents: 1 } }), says: "the record doesn't equal that day's postings" },
  "postings without a day record": { plant: () => raw("cash_days").deleteMany({}), says: "postings without a record" },
  "reversed by the staff member who asked for the cash": {
    plant: async ({ small, teller }) => raw("reversal_requests").updateOne({ journalId: small.journalId! }, { $set: { "requestedBy.staffId": new Types.ObjectId(teller.id) } }),
    says: "reversed by the staff member who asked for it",
  },
};

describe("ledger:verify for cash at the counter (D105-D109)", () => {
  it("finds nothing wrong after cash posted at once, approved by a second Manager and reversed", async () => {
    await setUp();
    const report = await ledgerVerifier.run();
    expect([report.problems, report.cashRequests]).toEqual([[], 3]);
    expect(await ReversalRequest.countDocuments({})).toBe(1);
  }, TIMEOUT);

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    const world = await setUp();
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant(world);
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says)), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(world.member.checking.accountNumber);
  }, TIMEOUT);
});
