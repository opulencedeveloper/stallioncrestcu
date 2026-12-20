import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Dispute } from "@/lib/server/dispute/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { JournalClaim } from "@/lib/server/ledger/claim";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { ReversalRequest } from "@/lib/server/reversal/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { goTo, runThrough } from "../../support/external";
import { moneyState } from "../../support/ledger";
import { addPayee, payBill } from "../../support/payees";
import { approveReversal, cancelReversal, creditDispute, forCreditUnion, forMember, rejectReversal, requestReversal, resolveDispute, submitDispute, withdrawDispute } from "../../support/reversals";
import { createSignedInStaff } from "../../support/security";
import { createPayer, freshRateLimits, payMember, sendOwn } from "../../support/transfers";
import { withWrites } from "../../support/writes";

// A failure after each write of the reversal and dispute services (D33,
// D75, D76, D77): the request stops after write 1, 2, 3 and so on, as if
// the server stopped there; each time nothing it wrote stays, and
// ledger:verify finds nothing wrong. Then it goes through.

const TIMEOUT = 300_000;

const everything = async () => ({
  ...(await moneyState()),
  requests: (await ReversalRequest.find().sort({ _id: 1 }).lean()).map((request) => JSON.stringify(request)),
  disputes: (await Dispute.find().sort({ _id: 1 }).lean()).map((dispute) => JSON.stringify(dispute)),
  others: await Promise.all([IdempotencyKey, Notification, JournalClaim].map((model) => (model as typeof Notification).countDocuments())),
});

async function stopEverywhere(work: () => Promise<boolean>) {
  const before = await everything();
  for (let failAfter = 1; ; failAfter++) {
    await freshRateLimits();
    const { result, seen } = await withWrites(failAfter, work);
    if (result) return new Set(seen);
    expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }
}

const latest = async (type: JournalType) => (await Journal.findOne({ type }).sort({ _id: -1 }).lean())!.reference;

describe("a failure after each write (D33): reversals (D75)", () => {
  it("posted at once, requested for a second approver, approved, rejected and cancelled", async () => {
    await goTo("2027-03-08", 10);
    const a = await createPayer("Jordan", "Sample", { checking: 100000 });
    const b = await createPayer("Riley", "Example", { checking: 50000 });
    const m = await createPayer("Morgan", "Sample", { checking: 500000, savings: 100000 });
    const teller = await createSignedInStaff(StaffRole.Teller);
    const [a1, a2] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];

    await payMember(a, b, 30000);
    const small = await latest(JournalType.P2pTransfer);
    let key = randomUUID();
    const atOnce = await stopEverywhere(async () => (await requestReversal(teller, { reference: small, reason: "posted_in_error" }, { key })).status === 201);
    expect(atOnce).toEqual(new Set(["journal_claims", "reversal_requests", "accounts", "journals", "ledger_entries", "audit_logs", "notifications", "idempotency_keys"]));

    const pendingIds: string[] = [];
    for (let index = 0; index < 3; index++) {
      await sendOwn(m, 120000);
      const reference = await latest(JournalType.InternalTransfer);
      key = randomUUID();
      await stopEverywhere(async () => {
        const answer = await requestReversal(a1, { reference, reason: "member_request" }, { key });
        if (answer.status === 202) pendingIds.push(answer.data.request.id);
        return answer.status === 202;
      });
    }
    const [toApprove, toReject, toCancel] = pendingIds;
    key = randomUUID();
    await stopEverywhere(async () => (await approveReversal(a2, toApprove, {}, { key })).status === 200);
    key = randomUUID();
    await stopEverywhere(async () => (await rejectReversal(a2, toReject, { reason: "not_justified" }, { key })).status === 200);
    key = randomUUID();
    await stopEverywhere(async () => (await cancelReversal(a1, toCancel, {}, { key })).status === 200);
    expect((await ReversalRequest.find().sort({ _id: 1 }).lean()).map(({ status }) => status)).toEqual(["posted", "posted", "rejected", "cancelled"]);
  }, TIMEOUT);
});

describe("a failure after each write (D33): disputes (D76, D77)", () => {
  // A $60.00 bill payment past its return day; `afterCents` is what C holds after it.
  async function paid(first: string, afterCents: number) {
    const member = await createPayer(first, "Sample", { checking: afterCents + 6000, savings: 10000 });
    const { payee } = await addPayee(member, ["velmorra-electric", "4410"]);
    const sent = await payBill(member, payee.id, 6000);
    return { member, reference: sent.transfer.reference as string };
  }

  it("submitted, withdrawn, provisional credit, resolved for the member and for the credit union with a shortfall", async () => {
    await goTo("2027-03-09", 10);
    const people = [await paid("Jordan", 50000), await paid("Riley", 50000), await paid("Avery", 2000)];
    for (const { reference } of people) await runThrough(reference, "returned");
    const bills = await Journal.find({ type: JournalType.Billpay }).sort({ _id: 1 }).lean();
    const x = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const ids: string[] = [];
    for (const [index, { member }] of people.entries()) {
      const body = { accountId: member.checking.publicId!, reference: bills[index].reference, reason: "not_received", amountCents: 6000, description: "The biller says it never arrived." };
      const key = randomUUID();
      await stopEverywhere(async () => {
        const answer = await submitDispute(member, body, { key });
        if (answer.status === 201) ids.push(answer.data.dispute.id);
        return answer.status === 201;
      });
    }
    let key = randomUUID();
    await stopEverywhere(async () => (await withdrawDispute(people[0].member, ids[0], {}, { key })).status === 200);
    key = randomUUID();
    await stopEverywhere(async () => (await creditDispute(x, ids[1], { reason: "investigation_ongoing" }, { key })).status === 200);
    key = randomUUID();
    await stopEverywhere(async () => (await resolveDispute(x, ids[1], forMember, { key })).status === 200);
    await creditDispute(x, ids[2]);
    expect((await sendOwn(people[2].member, 4500)).status).toBe(201);
    key = randomUUID();
    await stopEverywhere(async () => (await resolveDispute(x, ids[2], forCreditUnion, { key })).status === 200);
    expect((await Dispute.find().sort({ _id: 1 }).lean()).map(({ status, takenBackCents, shortfallCents }) => [status, takenBackCents, shortfallCents])).toEqual([
      ["withdrawn", null, null],
      ["resolved_member", null, null],
      ["resolved_bank", 3500, 2500],
    ]);
  }, TIMEOUT);
});
