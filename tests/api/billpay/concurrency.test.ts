import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clock } from "@/lib/server/clock/service";
import { externalTransferSteps } from "@/lib/server/external-transfer/steps";
import Hold from "@/lib/server/hold/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import Payee from "@/lib/server/payee/entity";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { TransferStatus } from "@/lib/server/transfer/enum";
import { at, cancel, goTo, link, money, OUT, plainMonday, runJobs, stored, submit } from "../../support/external";
import { moneyState } from "../../support/ledger";
import { emailsTo } from "../../support/members";
import { addPayee, CLOSED_THERE, payBill, removePayee } from "../../support/payees";
import { createPayer, freshRateLimits, setBalance, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

// Bill payments at the same time as each other, the jobs, cancelling and
// removing the payee (D53, LED-008).

const TIMEOUT = 180_000;
let who: Payer;
let payee: string;
let monday: string;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 100_00 });
  payee = (await addPayee(who)).payee.id;
  monday = plainMonday();
  await goTo(monday);
});

const tally = (answers: { status: number; refused: { reason?: string } }[]) => {
  const counts: Record<string, number> = {};
  for (const { status, refused } of answers) counts[refused?.reason ?? status] = (counts[refused?.reason ?? status] ?? 0) + 1;
  return counts;
};

describe("at the same time (LED-008, D53)", () => {
  it("the same key 20 times: one payment, one hold, and 20 answers that agree", async () => {
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 20 }, () => payBill(who, payee, 50_00, { key })));
    expect(answers.map(({ status }) => status)).toEqual(Array(20).fill(201));
    expect(new Set(answers.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect([await Transfer.countDocuments(), await Hold.countDocuments()]).toEqual([1, 1]);
    expect((await TransferUsage.findOne().lean())!).toMatchObject({ sentCents: 50_00, count: 1 });
    expect((await Payee.findOne().lean())!.uses).toBe(1);
  }, TIMEOUT);

  it("20 different keys with money for one: exactly one hold", async () => {
    const answers = await Promise.all(Array.from({ length: 20 }, () => payBill(who, payee, 100_00)));
    expect(tally(answers)).toEqual({ 201: 1, insufficient_funds: 19 });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 100_00, availableCents: 0 });
  }, TIMEOUT);

  it("a bill payment while a transfer to another bank takes the same money: one of them", async () => {
    const linked = (await link(who)).linked.id;
    const seen = new Set<string>();
    for (let round = 0; round < 6; round++) {
      await freshRateLimits();
      const [bill, out] = await Promise.all([payBill(who, payee, 100_00), submit(who, OUT, linked, 100_00)]);
      expect([bill.status, out.status].sort()).toEqual([201, 422]);
      const winner = bill.status === 201 ? bill : out;
      seen.add(bill.status === 201 ? "bill" : "out");
      expect((await cancel(who, winner.transfer.reference)).status).toBe(200);
      expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 0, availableCents: 100_00 });
    }
    expect(seen.size).toBeGreaterThan(0);
  }, TIMEOUT);

  it("cancelling at the moment of the cut-off job: exactly one of them wins", async () => {
    await setBalance(who.checking.id, 1_000_00);
    const outcomes = new Set<string>();
    for (let round = 0; round < 8; round++) {
      const { transfer } = await payBill(who, payee, 10_00);
      const cutoff = at(monday, 16).getTime();
      // The member's request reads 3:59:59.999 PM and the job 4:00 PM.
      const inCancel = vi.spyOn(clock, "now").mockImplementation(() => new Date(new Error().stack!.includes("steps.ts") ? cutoff : cutoff - 1));
      const id = String((await stored(transfer.reference))._id);
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const [cancelled, moved] = await Promise.all([
        // Each one gets a head start in half the rounds: the request passes
        // the whole route first, so it needs a longer one.
        wait(round >= 4 ? 10 : 0).then(() => cancel(who, transfer.reference)),
        wait(round < 4 ? 100 : 0).then(() => externalTransferSteps.run(JobName.AchCutoff, id)),
      ]);
      inCancel.mockRestore();
      expect(cancelled.status === 200, `round ${round}`).toBe(!moved);
      const { status, journalIds } = await stored(transfer.reference);
      expect([status, journalIds.length]).toEqual(moved ? ["processing", 1] : ["cancelled", 0]);
      outcomes.add(status);
    }
    expect([...outcomes].sort()).toEqual(["cancelled", "processing"]);
    // A cancel gives the limit back; what reached the cut-off keeps it.
    const processing = await Transfer.countDocuments({ status: TransferStatus.Processing });
    expect((await TransferUsage.findOne().lean())!).toMatchObject({ sentCents: processing * 10_00, count: processing });
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("removing the payee while paying it: either the payment and a refusal, or the removal and a 404", async () => {
    await setBalance(who.checking.id, 1_000_00);
    const outcomes = new Set<string>();
    for (let round = 0; round < 6; round++) {
      await freshRateLimits();
      const id = (await addPayee(who, ["brackenlit-fiber", round % 2 ? "7731" : "7748"])).payee?.id ?? (await Payee.findOne({ sampleId: round % 2 ? "7731" : "7748" }).lean())!.publicId;
      const [paid, removed] = await Promise.all([payBill(who, id, 10_00), removePayee(who, id)]);
      if (paid.status === 201) {
        expect([removed.status, (removed.body.data as { reason: string }).reason]).toEqual([409, "in_use"]);
        expect(removed.body.description).toContain(paid.transfer.reference);
        expect((await cancel(who, paid.transfer.reference)).status).toBe(200);
        outcomes.add("paid");
      } else {
        expect([paid.status, removed.status]).toEqual([404, 200]);
        outcomes.add("removed");
      }
    }
    expect(outcomes.size).toBeGreaterThan(0);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("two job runs at once write one alert and send one email", async () => {
    const bad = (await addPayee(who, CLOSED_THERE)).payee.id;
    const { transfer } = await payBill(who, bad, 10_00);
    await goTo((await stored(transfer.reference)).returnsOn!);
    await Promise.all([runJobs(), runJobs(), runJobs()]);
    expect((await stored(transfer.reference)).status).toBe("returned");
    expect(await Notification.countDocuments({ kind: NotificationKind.BillPaymentReturned })).toBe(1);
    expect((await emailsTo(who.email)).filter(({ subject }) => /returned/.test(subject ?? ""))).toHaveLength(1);
  }, TIMEOUT);
});

describe("a failure after each write (D33, D49)", () => {
  const everything = async () => ({
    ...(await moneyState()),
    transfers: (await Transfer.find().sort({ _id: 1 }).lean()).map((transfer) => JSON.stringify(transfer)),
    others: await Promise.all([TransferUsage, IdempotencyKey, Notification].map((model) => (model as typeof TransferUsage).countDocuments())),
    payees: (await Payee.find().lean()).map(({ uses }) => uses),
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
  const job = (name: JobName) => async () => {
    await JobLock.deleteMany({});
    const [{ done, failed }] = await runJobs([name]);
    expect(done + failed).toBe(1);
    return failed === 0;
  };

  it("submit, cancel, cut-off, settlement and return", async () => {
    const key = randomUUID();
    const submitted = await stopEverywhere(async () => (await payBill(who, payee, 20_00, { key })).status === 201);
    expect(submitted).toEqual(new Set(["payees", "transfer_usage", "transfers", "audit_logs", "idempotency_keys", "accounts", "holds"]));
    const first = (await Transfer.findOne().lean())!;
    await stopEverywhere(async () => (await cancel(who, first.reference)).status === 200);

    const bad = (await addPayee(who, CLOSED_THERE)).payee.id;
    const { transfer } = await payBill(who, bad, 50_00);
    const { settlesOn, returnsOn } = await stored(transfer.reference);
    await goTo(monday, 16);
    expect(await stopEverywhere(job(JobName.AchCutoff))).toEqual(new Set(["holds", "accounts", "journals", "ledger_entries", "audit_logs", "transfers"]));
    await goTo(settlesOn!);
    await stopEverywhere(job(JobName.AchSettlement));
    await goTo(returnsOn!);
    expect((await stopEverywhere(job(JobName.AchReturns))).has("notifications")).toBe(true);
    expect(await stored(transfer.reference)).toMatchObject({ status: "returned", journalIds: { length: 3 } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 0, availableCents: 100_00 });
  }, TIMEOUT);
});
