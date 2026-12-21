import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CashDay, CashRequest } from "@/lib/server/cash/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { approveCash, cancelCash, deposit, postCash, rejectCash, withdrawal } from "../../support/cash";
import { goTo } from "../../support/external";
import { moneyState } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { publicIdOf } from "../../support/staff-members";
import { createPayer, freshRateLimits } from "../../support/transfers";
import { withWrites } from "../../support/writes";

// A failure after each write of the cash service (D33, D105-D107): the
// request stops after write 1, 2, 3 and so on, as if the server stopped
// there; each time nothing it wrote stays, and ledger:verify finds nothing
// wrong. Then it goes through.

const TIMEOUT = 300_000;

const everything = async () => ({
  ...(await moneyState()),
  requests: (await CashRequest.find().sort({ _id: 1 }).lean()).map((request) => JSON.stringify(request)),
  days: (await CashDay.find().sort({ _id: 1 }).lean()).map((day) => JSON.stringify(day)),
  others: await Promise.all([IdempotencyKey, Notification].map((model) => (model as typeof Notification).countDocuments())),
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

describe("a failure after each write (D33): cash at the counter", () => {
  it("posted at once, waiting for a Manager, approved, rejected and cancelled", async () => {
    await goTo("2027-03-08", 10);
    const member = await createPayer("Jordan", "Sample", { checking: 500000, savings: 0 });
    const memberId = await publicIdOf(member.id);
    const checking = member.checking.publicId!;
    const teller = await createSignedInStaff(StaffRole.Teller);
    const [a1, a2] = [await createSignedInStaff(StaffRole.ComplianceAdmin), await createSignedInStaff(StaffRole.ComplianceAdmin)];

    let key = randomUUID();
    const atOnce = await stopEverywhere(async () => (await postCash(teller, deposit(memberId, checking, 50000), { key })).status === 201);
    expect(atOnce).toEqual(new Set(["cash_requests", "accounts", "journals", "ledger_entries", "audit_logs", "cash_days", "notifications", "idempotency_keys"]));

    const pending: string[] = [];
    for (let index = 0; index < 3; index++) {
      key = randomUUID();
      await stopEverywhere(async () => {
        const answer = await postCash(a1, withdrawal(memberId, checking, 120000), { key });
        if (answer.status === 202) pending.push(answer.data.request.id);
        return answer.status === 202;
      });
    }
    const [toApprove, toReject, toCancel] = pending;
    key = randomUUID();
    await stopEverywhere(async () => (await approveCash(a2, toApprove, {}, { key })).status === 200);
    key = randomUUID();
    await stopEverywhere(async () => (await rejectCash(a2, toReject, { reason: "member_not_present" }, { key })).status === 200);
    key = randomUUID();
    await stopEverywhere(async () => (await cancelCash(a1, toCancel, {}, { key })).status === 200);
    expect((await CashRequest.find().sort({ _id: 1 }).lean()).map(({ status }) => status)).toEqual(["posted", "posted", "rejected", "cancelled"]);
    expect(await CashDay.findOne({}).lean()).toMatchObject({ depositedCents: 50000, withdrawnCents: 120000, postings: 2 });
  }, TIMEOUT);
});
