import mongoose, { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { cancel, goTo, link, OUT, plainMonday, runThrough, submit } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { addPayee, CLOSED_THERE, payBill } from "../../support/payees";
import { createPayer, type Payer } from "../../support/transfers";

// ledger:verify for bill payments (D53): one in every state, then every
// mistake planted on its own.
const raw = (name: string) => mongoose.connection.db!.collection(name);
const oid = (id: string) => new Types.ObjectId(id);
const NAMES = ["returned", "posted", "processing", "pending", "cancelled", "failed"] as const;
const refs = {} as Record<(typeof NAMES)[number], string>;
let who: Payer;
let riley: Payer;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 5_000_00 });
  riley = await createPayer("Riley", "Example");
  const [works, closed] = [(await addPayee(who)).payee.id, (await addPayee(who, CLOSED_THERE)).payee.id];
  const send = async (name: (typeof NAMES)[number], payee: string, cents: number) => {
    const answer = await payBill(who, payee, cents);
    expect(answer.status).toBe(201);
    refs[name] = answer.transfer.reference;
  };
  const monday = plainMonday();
  await goTo(monday);
  await send("returned", closed, 10_00);
  await runThrough(refs.returned, "returned");
  await goTo(businessCalendar.after(monday, 3));
  await send("posted", works, 20_00);
  await runThrough(refs.posted, "settled");
  await goTo(businessCalendar.after(monday, 4));
  await send("processing", works, 30_00);
  await send("failed", works, 40_00);
  // A payment to another bank on the same day: the two kinds stay apart.
  expect((await submit(who, OUT, (await link(who)).linked.id, 5_00)).status).toBe(201);
  await failAtCutoff(refs.failed);
  await runThrough(refs.processing, "cutoff");
  await send("pending", works, 50_00);
  await send("cancelled", works, 60_00);
  expect((await cancel(who, refs.cancelled)).status).toBe(200);
});

// The account is frozen for that one payment's cut-off only.
async function failAtCutoff(reference: string) {
  await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "frozen" } });
  const { externalTransferSteps } = await import("@/lib/server/external-transfer/steps");
  const { JobName } = await import("@/lib/server/job/enum");
  const { clock } = await import("@/lib/server/clock/service");
  const transfer = (await raw("transfers").findOne({ reference }))!;
  await clock.moveTo(businessCalendar.cutoff(transfer.businessDate));
  expect(await externalTransferSteps.run(JobName.AchCutoff, String(transfer._id))).toBe(true);
  await Account.collection.updateOne({ _id: who.checking._id }, { $set: { status: "open" } });
}

const transferNamed = async (name: keyof typeof refs) => (await raw("transfers").findOne({ reference: refs[name] }))!;
const change = (name: keyof typeof refs, $set: object) => raw("transfers").updateOne({ reference: refs[name] }, { $set });
const holdOf = async (name: keyof typeof refs) => ({ _id: (await transferNamed(name)).holdId as Types.ObjectId });
const journal = async (name: keyof typeof refs, index: number) => ({ _id: (await transferNamed(name)).journalIds[index] as Types.ObjectId });
const on = (name: keyof typeof refs, text: string) => () => `Transfer ${refs[name]}: ${text}`;

const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "a changed amount": { plant: () => change("posted", { amountCents: 1 }), says: on("posted", "1 cents, its billpay journal moved 2000") },
  "the settlement missing": { plant: async () => change("posted", { journalIds: (await transferNamed("posted")).journalIds.slice(0, 1) }), says: () => "a billpay_settlement without its transfer" },
  "a payment journal without its payment": { plant: () => raw("transfers").deleteOne({ reference: refs.processing }), says: () => `Journal ${refs.processing}: a billpay without its transfer` },
  "a return journal without its payment": { plant: () => raw("transfers").deleteOne({ reference: refs.returned }), says: () => "a billpay_return without its transfer" },
  "a journal of the other kind": { plant: async () => raw("journals").updateOne(await journal("posted", 1), { $set: { type: "ach_settlement" } }), says: on("posted", "its journal is ach_settlement, expected billpay_settlement") },
  "through the clearing account of other banks": {
    plant: async () => {
      const ach = (await raw("accounts").findOne({ glCode: "ACH_CLEARING" }))!;
      const entry = (await raw("ledger_entries").findOne({ journalId: (await journal("processing", 0))._id, side: "credit" }))!;
      await raw("ledger_entries").updateOne({ _id: entry._id }, { $set: { accountId: ach._id } });
    },
    says: on("processing", "its billpay journal is on other accounts"),
  },
  "a pending payment without its hold": { plant: () => change("pending", { holdId: null }), says: on("pending", "its hold is missing") },
  "a hold for another reason": { plant: async () => raw("holds").updateOne(await holdOf("pending"), { $set: { reason: "ach_pending" } }), says: on("pending", "its hold is for ach_pending") },
  "a hold without its payment": { plant: () => raw("transfers").deleteOne({ reference: refs.pending }), says: () => "A hold for a transfer with another bank has no transfer (it names one)" },
  "a cancelled payment's hold still active": { plant: async () => raw("holds").updateOne(await holdOf("cancelled"), { $set: { status: "active" } }), says: on("cancelled", "its hold is active, expected released") },
  "a failed payment's hold used up": { plant: async () => raw("holds").updateOne(await holdOf("failed"), { $set: { status: "consumed" } }), says: on("failed", "its hold is consumed, expected released") },
  "paid from savings": { plant: () => change("posted", { fromAccountId: oid(who.savings.id) }), says: on("posted", "pays a bill from an account that isn't checking") },
  "someone else's account": { plant: () => change("posted", { fromAccountId: oid(riley.checking.id) }), says: on("posted", "the account here isn't the member's") },
  "a step without its audit record": { plant: async () => raw("audit_logs").deleteOne({ action: "transfer.billpay.processing", "target.id": String((await transferNamed("posted"))._id) }), says: on("posted", "no audit record for processing") },
  "audited as a transfer to another bank": {
    plant: async () => raw("audit_logs").updateOne({ action: "transfer.billpay.pending", "target.id": String((await transferNamed("pending"))._id) }, { $set: { action: "transfer.external.pending" } }),
    says: on("pending", "no audit record for pending"),
  },
  "a wrong Delivered by date": { plant: () => change("posted", { settlesOn: "2020-01-01" }), says: on("posted", "its settlesOn is 2020-01-01") },
  "a day for the end of a hold it doesn't have": { plant: () => change("posted", { availableOn: "2020-01-01" }), says: on("posted", "its availableOn is 2020-01-01") },
  "a failure on one that didn't fail": { plant: () => change("posted", { failure: "payee_gone" }), says: on("posted", "its failure doesn't fit its state") },
  "a payee that is gone too early": { plant: async () => raw("payees").deleteOne({ _id: (await transferNamed("pending")).payeeId }), says: on("pending", "isn't finished, and its payee is gone") },
  "a wrong count of uses": { plant: async () => raw("payees").updateOne({ _id: (await transferNamed("pending")).payeeId }, { $set: { uses: 99 } }), says: () => "A payee was used 99 times, and has 5 transfers and schedules" },
  "a wrong clearing balance": { plant: () => raw("accounts").updateOne({ glCode: "BILLPAY_CLEARING" }, { $inc: { balanceCents: 5 } }), says: () => "Internal account BILLPAY_CLEARING: -2995 cents, the transfers add up to -3000" },
  "a limit that still counts a cancelled payment": {
    plant: async () => raw("transfer_usage").updateOne({ kind: "billpay", date: (await transferNamed("cancelled")).effectiveDate }, { $inc: { sentCents: 60_00, count: 1 } }),
    says: () => "cents in 4, the transfers add up to",
  },
};

describe("ledger:verify for bill payments (D53)", () => {
  it("finds nothing wrong in any state", async () => {
    const statuses = await Promise.all(NAMES.map(async (name) => (await transferNamed(name)).status));
    expect(statuses).toEqual(["returned", "posted", "processing", "pending", "cancelled", "failed"]);
    expect(await ledgerVerifier.run()).toMatchObject({ transfers: 7, problems: [] });
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    const { plant, says } = MISTAKES[name];
    await plant();
    const problems = (await ledgerVerifier.run()).problems;
    expect(problems.some((problem) => problem.includes(says())), `${says()}\n\n${problems.join("\n")}`).toBe(true);
    for (const secret of [who.email, who.id, who.number, "Jordan", "Velmorra", "Ombrevale"]) expect(problems.join("\n")).not.toContain(secret);
  });
});
