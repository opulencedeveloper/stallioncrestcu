import mongoose, { Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { ledgerCheck } from "../../support/ledger";
import { createPayer, payMember, protect, sendOwn, type Payer } from "../../support/transfers";

const raw = (name: string) => mongoose.connection.db!.collection(name);
const oid = (id: string) => new Types.ObjectId(id);
let jordan: Payer;
let riley: Payer;
let own: string;
let paid: string;
let covered: string;

// One own transfer, one to a member, and one with overdraft protection.
beforeEach(async () => {
  jordan = await createPayer("Jordan", "Sample", { checking: 100_00, savings: 1_000_00 });
  riley = await createPayer("Riley", "Example");
  own = (await sendOwn(jordan, 10_00)).transfer!.reference;
  paid = (await payMember(jordan, riley, 20_00, { note: "Private words" })).transfer!.reference;
  await protect(jordan);
  covered = (await payMember(jordan, riley, 100_00)).transfer!.reference;
});

const transferNamed = async (reference: string) => (await raw("transfers").findOne({ reference }))!;
const journalNamed = async (reference: string) => (await raw("journals").findOne({ reference }))!;
const change = (reference: string, $set: object) => raw("transfers").updateOne({ reference }, { $set });

const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "a transfer whose amount was changed": { plant: () => change(paid, { amountCents: 1 }), says: () => `Transfer ${paid}: 1 cents, its p2p_transfer journal moved 2000` },
  "a transfer without its journal": { plant: async () => change(own, { journalIds: [new Types.ObjectId()] }), says: () => `Transfer ${own}: its internal_transfer journal is missing` },
  "a transfer with no journal at all": { plant: async () => change(own, { journalIds: [] }), says: () => `Transfer ${own}: 0 journals, expected 1` },
  "an own-account journal without its transfer": { plant: () => raw("transfers").deleteOne({ reference: own }), says: () => `Journal ${own}: a internal_transfer without its transfer` },
  "a member-to-member journal without its transfer": { plant: () => raw("transfers").deleteOne({ reference: paid }), says: () => `Journal ${paid}: a p2p_transfer without its transfer` },
  "an overdraft journal its transfer doesn't know": {
    plant: async () => change(covered, { overdraftCents: 0, journalIds: [(await transferNamed(covered)).journalIds[1]] }),
    says: () => "a overdraft_protection without its transfer",
  },
  "a wrong overdraft amount": { plant: () => change(covered, { overdraftCents: 5 }), says: () => `Transfer ${covered}: 5 cents, its overdraft_protection journal moved 3000` },
  "overdraft money from someone else's savings": {
    plant: async () => {
      const [cover] = (await transferNamed(covered)).journalIds;
      await raw("ledger_entries").updateOne({ journalId: cover, side: "debit" }, { $set: { accountId: oid(riley.savings.id) } });
    },
    says: () => `Transfer ${covered}: the overdraft money isn't from the sender's savings`,
  },
  "money that left someone else's account": { plant: () => change(paid, { memberId: new Types.ObjectId() }), says: () => `Transfer ${paid}: the account it left isn't the sender's` },
  "money that reached someone else's account": { plant: () => change(paid, { recipientMemberId: new Types.ObjectId() }), says: () => `Transfer ${paid}: the account it reached isn't the recipient's` },
  "a transfer on other accounts than its journal": { plant: () => change(own, { fromAccountId: oid(jordan.savings.id), toAccountId: oid(jordan.checking.id) }), says: () => `Transfer ${own}: its internal_transfer journal is on other accounts` },
  "the same account on both sides": { plant: () => change(own, { toAccountId: oid(jordan.checking.id) }), says: () => `Transfer ${own}: both sides are the same` },
  "two transfers for one journal": {
    plant: async () => raw("transfers").insertOne({ ...(await transferNamed(own)), _id: new Types.ObjectId(), reference: "PLANTED", idempotencyKey: "planted" }),
    says: () => `Journal ${own}: belongs to more than one transfer`,
  },
  "a journal of the wrong type": { plant: () => raw("journals").updateOne({ reference: paid }, { $set: { type: "internal_transfer" } }), says: () => `Transfer ${paid}: its journal is internal_transfer, expected p2p_transfer` },
  "a journal that names another transfer": { plant: async () => raw("journals").updateOne({ reference: paid }, { $set: { relatedId: (await journalNamed(own)).relatedId } }), says: () => `Journal ${paid}: doesn't name its transfer` },
  "another reference": { plant: () => change(own, { reference: "PLANTED" }), says: () => "Transfer PLANTED: its journal has another reference" },
  "another date": { plant: () => change(own, { effectiveDate: "2020-01-01" }), says: () => `Transfer ${own}: dated 2020-01-01` },
  "no audit record": { plant: async () => raw("audit_logs").deleteOne({ action: "transfer.posted", "target.id": String((await transferNamed(own))._id) }), says: () => `Transfer ${own}: no audit record` },
  "a day's usage that is too low": { plant: () => raw("transfer_usage").updateOne({}, { $set: { sentCents: 1 } }), says: () => "1 cents in 2, the transfers add up to 12000 in 2" },
  "a day's wrong count": { plant: () => raw("transfer_usage").updateOne({}, { $set: { count: 9 } }), says: () => "12000 cents in 9, the transfers add up to 12000 in 2" },
  "a day's usage that is missing": { plant: () => raw("transfer_usage").deleteOne({}), says: () => "no record for 12000 cents sent" },
  "a day's usage without transfers": { plant: () => raw("transfer_usage").insertOne({ memberId: oid(riley.id), kind: "p2p", date: "2026-01-01", sentCents: 5, count: 1 }), says: () => "Limit usage on 2026-01-01: 5 cents in 1, the transfers add up to 0 in 0" },
  "a wrong total for the first 24 hours": { plant: () => raw("p2p_recipients").updateOne({}, { $set: { firstDayCents: 1 } }), says: () => "The first 24 hours to a new recipient: 1 cents, the transfers add up to 12000" },
  "first 24 hours that start at another time": {
    plant: () => raw("p2p_recipients").updateOne({}, [{ $set: { createdAt: { $subtract: ["$createdAt", 3600_000] } } }]),
    says: () => "The first 24 hours to a new recipient don't start at the first transfer",
  },
  "a first transfer that isn't the first": {
    plant: async () => raw("p2p_recipients").updateOne({}, { $set: { firstTransferId: (await transferNamed(covered))._id } }),
    says: () => "The first 24 hours to a new recipient don't start at the first transfer",
  },
  "a recipient still counted as new": { plant: () => raw("p2p_recipients").deleteOne({}), says: () => "1 recipient(s) were sent money and still count as new" },
  "a recipient counted as known without a transfer": { plant: () => raw("p2p_recipients").insertOne({ memberId: oid(riley.id), recipientMemberId: oid(jordan.id) }), says: () => "A recipient counts as known without a transfer to them" },
};

describe("ledger:verify for transfers and limits", () => {
  it("finds nothing wrong, and counts what it read", async () => {
    expect(await ledgerVerifier.run()).toMatchObject({ transfers: 3, usageRecords: 1, problems: [] });
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant();
    const problems = (await ledgerVerifier.run()).problems;
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says())), problems.join("\n")).toBe(true);
    // Names nobody and no full account number.
    for (const secret of [jordan.email, riley.email, jordan.id, riley.id, jordan.number, "Riley", "Private"]) expect(problems.join("\n")).not.toContain(secret);
    expect(problems.join("\n")).not.toMatch(/SC\d{10}/);
  });
});
