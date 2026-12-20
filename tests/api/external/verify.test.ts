import mongoose, { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { cancel, CLOSED, goTo, IN, link, NO_MONEY, OUT, plainMonday, runThrough, submit } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { createPayer, type Payer } from "../../support/transfers";

// ledger:verify for transfers with other banks (D50, task 7): one transfer
// in every state, then every mistake planted on its own.
const raw = (name: string) => mongoose.connection.db!.collection(name);
const oid = (id: string) => new Types.ObjectId(id);
const NAMES = ["outReturned", "inReturned", "inFinished", "outPosted", "inPosted", "outProcessing", "outPending", "inPending", "outCancelled"] as const;
const refs = {} as Record<(typeof NAMES)[number], string>;
let who: Payer;
let riley: Payer;
let third: string;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 5_000_00 });
  riley = await createPayer("Riley", "Example");
  const [works, closed, poor] = [(await link(who)).linked.id, (await link(who, CLOSED)).linked.id, (await link(who, NO_MONEY)).linked.id];
  const send = async (name: (typeof NAMES)[number], kind: typeof OUT | typeof IN, to: string, cents: number) => {
    const answer = await submit(who, kind, to, cents);
    expect(answer.status).toBe(201);
    refs[name] = answer.transfer.reference;
  };
  const monday = plainMonday();
  const day = (count: number) => businessCalendar.after(monday, count);
  await goTo(monday);
  await send("outReturned", OUT, closed, 10_00);
  await send("inReturned", IN, poor, 20_00);
  await send("inFinished", IN, works, 30_00);
  await runThrough(refs.inFinished, "available");
  third = day(3); // Thursday
  await goTo(third);
  await send("outPosted", OUT, works, 40_00);
  await send("inPosted", IN, works, 50_00);
  await runThrough(refs.outPosted, "settled");
  await goTo(day(4));
  await send("outProcessing", OUT, works, 60_00);
  await runThrough(refs.outProcessing, "cutoff");
  await send("outPending", OUT, works, 70_00);
  await send("inPending", IN, works, 80_00);
  await send("outCancelled", OUT, works, 90_00);
  expect((await cancel(who, refs.outCancelled)).status).toBe(200);
});

const transferNamed = async (name: keyof typeof refs) => (await raw("transfers").findOne({ reference: refs[name] }))!;
const change = (name: keyof typeof refs, $set: object) => raw("transfers").updateOne({ reference: refs[name] }, { $set });
const holdOf = async (name: keyof typeof refs) => ({ _id: (await transferNamed(name)).holdId as Types.ObjectId });
const journal = async (name: keyof typeof refs, index: number) => ({ _id: (await transferNamed(name)).journalIds[index] as Types.ObjectId });
const on = (name: keyof typeof refs, text: string) => () => `Transfer ${refs[name]}: ${text}`;

const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "a changed amount": { plant: () => change("outPosted", { amountCents: 1 }), says: on("outPosted", "1 cents, its ach_out journal moved 4000") },
  "a changed amount against its hold": { plant: () => change("outPending", { amountCents: 1 }), says: on("outPending", "1 cents, its hold 7000") },
  "the first journal gone from the list": { plant: async () => change("outPosted", { journalIds: (await transferNamed("outPosted")).journalIds.slice(1) }), says: on("outPosted", "1 journals, expected 2") },
  "the settlement missing": { plant: async () => change("outPosted", { journalIds: (await transferNamed("outPosted")).journalIds.slice(0, 1) }), says: () => "a ach_settlement without its transfer" },
  "a journal that doesn't exist": { plant: async () => change("outProcessing", { journalIds: [new Types.ObjectId()] }), says: on("outProcessing", "its ach_out journal is missing") },
  "a return on a transfer that was never returned": {
    plant: async () => change("outPosted", { journalIds: [...(await transferNamed("outPosted")).journalIds, (await journal("outReturned", 2))._id] }),
    says: on("outPosted", "3 journals, expected 2"),
  },
  "a return journal without its transfer": { plant: async () => raw("transfers").deleteOne({ reference: refs.inReturned }), says: () => "a ach_return without its transfer" },
  "money brought in without its transfer": { plant: async () => raw("transfers").deleteOne({ reference: refs.inFinished }), says: () => `Journal ${refs.inFinished}: a ach_in without its transfer` },
  "money sent out without its transfer": { plant: async () => raw("transfers").deleteOne({ reference: refs.outProcessing }), says: () => `Journal ${refs.outProcessing}: a ach_out without its transfer` },
  "a hold without its transfer": { plant: () => raw("transfers").deleteOne({ reference: refs.outPending }), says: () => "A hold for a transfer with another bank has no transfer (it names one)" },
  "a hold that names nothing": {
    plant: async () => raw("holds").insertOne({ ...(await raw("holds").findOne(await holdOf("inFinished")))!, _id: new Types.ObjectId(), publicId: undefined, relatedId: null }),
    says: () => "A hold for a transfer with another bank has no transfer (it names none)",
  },
  "a pending transfer out without its hold": { plant: () => change("outPending", { holdId: null }), says: on("outPending", "its hold is missing") },
  "a pending transfer in with a hold": { plant: async () => change("inPending", { holdId: (await holdOf("inFinished"))._id }), says: on("inPending", "has a hold, and shouldn't") },
  "a hold still active after the money left": { plant: async () => raw("holds").updateOne(await holdOf("outProcessing"), { $set: { status: "active" } }), says: on("outProcessing", "its hold is active, expected consumed") },
  "a cancelled transfer's hold still active": { plant: async () => raw("holds").updateOne(await holdOf("outCancelled"), { $set: { status: "active" } }), says: on("outCancelled", "its hold is active, expected released") },
  "a hold on money brought in that ended too early": { plant: async () => raw("holds").updateOne(await holdOf("inPosted"), { $set: { status: "released" } }), says: on("inPosted", "its hold is released, expected active") },
  "a hold on another account": { plant: async () => raw("holds").updateOne(await holdOf("outPending"), { $set: { accountId: oid(who.savings.id) } }), says: on("outPending", "its hold is on another account") },
  "a hold that names another transfer": { plant: async () => raw("holds").updateOne(await holdOf("outPending"), { $set: { relatedId: new Types.ObjectId() } }), says: on("outPending", "its hold doesn't name it") },
  "a hold with the wrong last day": { plant: async () => raw("holds").updateOne(await holdOf("inPosted"), { $set: { releaseOn: "2020-01-01" } }), says: on("inPosted", "its hold ends on 2020-01-01") },
  "a hold that ended on another day": { plant: async () => raw("holds").updateOne(await holdOf("outPosted"), { $set: { endedAt: new Date("2020-01-01T17:00:00Z") } }), says: on("outPosted", "its hold ended on 2020-01-01") },
  "an active hold with an end": { plant: async () => raw("holds").updateOne(await holdOf("outPending"), { $set: { endedAt: new Date() } }), says: on("outPending", "its hold is active and has an end") },
  "a journal on another date": { plant: async () => raw("journals").updateOne(await journal("outPosted", 0), { $set: { effectiveDate: "2020-01-01" } }), says: on("outPosted", "dated") },
  "a journal of another type": { plant: async () => raw("journals").updateOne(await journal("outPosted", 1), { $set: { type: "ach_out" } }), says: on("outPosted", "its journal is ach_out, expected ach_settlement") },
  "a journal that names another transfer": { plant: async () => raw("journals").updateOne(await journal("outPosted", 1), { $set: { relatedId: new Types.ObjectId() } }), says: () => "doesn't name its transfer" },
  "a journal the wrong way round": {
    plant: async () => {
      const { _id } = await journal("outPosted", 1);
      const [one, two] = await raw("ledger_entries").find({ journalId: _id }).toArray();
      await raw("ledger_entries").updateOne({ _id: one._id }, { $set: { side: two.side } });
      await raw("ledger_entries").updateOne({ _id: two._id }, { $set: { side: one.side } });
    },
    says: on("outPosted", "its ach_settlement journal is on other accounts"),
  },
  "two transfers for one journal": { plant: async () => change("inPosted", { journalIds: (await transferNamed("outPosted")).journalIds }), says: () => "belongs to more than one transfer" },
  "another reference": { plant: () => change("outPosted", { reference: "PLANTED" }), says: () => "Transfer PLANTED: its journal has another reference" },
  "someone else's account here": { plant: () => change("outPosted", { fromAccountId: oid(riley.checking.id) }), says: on("outPosted", "the account here isn't the member's") },
  "a second account here": { plant: () => change("outPosted", { toAccountId: oid(who.savings.id) }), says: on("outPosted", "names a second account here") },
  "a state its steps don't have": { plant: () => change("outProcessing", { status: "posted" }), says: on("outProcessing", "is posted, but its last step is processing") },
  "a step left out": { plant: async () => change("outPosted", { history: (await transferNamed("outPosted")).history.filter(({ status }: { status: string }) => status !== "processing") }), says: on("outPosted", "went through pending, posted") },
  "no steps at all": { plant: () => change("outPosted", { history: [] }), says: on("outPosted", "went through nothing") },
  "steps out of order": { plant: () => change("outPosted", { "history.2.at": new Date("2020-01-01T17:00:00Z") }), says: on("outPosted", "its steps are out of order") },
  "a step without its audit record": { plant: async () => raw("audit_logs").deleteOne({ action: "transfer.external.processing", "target.id": String((await transferNamed("outPosted"))._id) }), says: on("outPosted", "no audit record for processing") },
  "another day of submitting": { plant: () => change("outPosted", { effectiveDate: "2020-01-01" }), says: on("outPosted", "dated 2020-01-01") },
  "a wrong business day": { plant: () => change("outPending", { businessDate: "2020-01-01" }), says: on("outPending", "its businessDate is 2020-01-01") },
  "a wrong settlement day": { plant: () => change("outPosted", { settlesOn: "2020-01-01" }), says: on("outPosted", "its settlesOn is 2020-01-01") },
  "a wrong return day": { plant: () => change("outPosted", { returnsOn: "2020-01-01" }), says: on("outPosted", "its returnsOn is 2020-01-01") },
  "a wrong day for the end of the hold": { plant: () => change("inPosted", { availableOn: "2020-01-01" }), says: on("inPosted", "its availableOn is 2020-01-01") },
  "finished while it is on its way": { plant: () => change("outProcessing", { completedAt: new Date() }), says: on("outProcessing", "is processing and finished") },
  "returned and not finished": { plant: () => change("outReturned", { completedAt: null }), says: on("outReturned", "is returned and not finished") },
  "a return code on one that wasn't returned": { plant: () => change("outPosted", { returnCode: "R02" }), says: on("outPosted", "its return code doesn't fit its state") },
  "a return without its code": { plant: () => change("outReturned", { returnCode: null }), says: on("outReturned", "its return code doesn't fit its state") },
  "a failure on one that didn't fail": { plant: () => change("outPosted", { failure: "account_not_open" }), says: on("outPosted", "its failure doesn't fit its state") },
  "a linked account that is gone too early": { plant: async () => raw("linked_accounts").deleteOne({ _id: (await transferNamed("outPending")).linkedAccountId }), says: on("outPending", "isn't finished, and its linked account is gone") },
  "a wrong count of uses": { plant: async () => raw("linked_accounts").updateOne({ _id: (await transferNamed("outPending")).linkedAccountId }, { $set: { uses: 99 } }), says: () => "A linked account was used 99 times, and has 7 transfers" },
  "a wrong clearing balance": { plant: () => raw("accounts").updateOne({ glCode: "ACH_CLEARING" }, { $inc: { balanceCents: 5 } }), says: () => "Internal account ACH_CLEARING: -5995 cents, the transfers add up to -6000" },
  "a wrong balance of the other banks": { plant: () => raw("accounts").updateOne({ glCode: "EXTERNAL_SETTLEMENT_SIM" }, { $inc: { balanceCents: 5 } }), says: () => "Internal account EXTERNAL_SETTLEMENT_SIM: 4005 cents, the transfers add up to 4000" },
  "a limit that still counts a cancelled transfer": { plant: () => raw("transfer_usage").updateOne({ kind: "external_out", sentCents: 130_00 }, { $inc: { sentCents: 90_00, count: 1 } }), says: () => "22000 cents in 3, the transfers add up to 13000 in 2" },
  "a limit record that is missing": { plant: () => raw("transfer_usage").deleteOne({ kind: "external_in", date: third }), says: () => `Limit usage on ${third}: no record for 5000 cents sent` },
};

describe("ledger:verify for transfers with other banks", () => {
  it("finds nothing wrong in any state", async () => {
    const statuses = await Promise.all(NAMES.map(async (name) => (await transferNamed(name)).status));
    expect(statuses).toEqual(["returned", "returned", "posted", "posted", "posted", "processing", "pending", "pending", "cancelled"]);
    expect(await ledgerVerifier.run()).toMatchObject({ transfers: 9, problems: [] });
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    const { plant, says } = MISTAKES[name];
    await plant();
    const problems = (await ledgerVerifier.run()).problems;
    expect(problems.some((problem) => problem.includes(says())), `${says()}\n\n${problems.join("\n")}`).toBe(true);
    for (const secret of [who.email, who.id, who.number, "Jordan", "Larkmoor"]) expect(problems.join("\n")).not.toContain(secret);
  });

  it("reads only", async () => {
    const all = async () => JSON.stringify(await Promise.all(["transfers", "holds", "journals", "ledger_entries", "linked_accounts", "transfer_usage", "accounts"].map((name) => raw(name).find().sort({ _id: 1 }).toArray())));
    const before = await all();
    await ledgerVerifier.run();
    expect(await all()).toBe(before);
  });
});
