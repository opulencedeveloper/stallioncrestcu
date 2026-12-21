import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { Check, CheckDeposit } from "@/lib/server/check-deposit/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { approveDeposit, claim, makeCheck, reject, runCheckJobs, submitDeposit } from "../../support/checks";
import { goTo } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { createPayer } from "../../support/transfers";

const raw = (name: string) => mongoose.connection.db!.collection(name);
let approved: string;
let collected: string;
let rejected: string;
let waiting: string;
let unused: string;
const byId = async (publicId: string) => (await CheckDeposit.findOne({ publicId }).lean())!;

// Four deposits: one approved and collected (2027-03-09 → 03-11), one
// approved on 03-10 and not collected yet, one rejected, one waiting; and a
// check nobody deposited, made on 03-11.
beforeEach(async () => {
  await goTo("2027-03-09", 10);
  const payer = await createPayer("Avery", "Sample");
  const teller = await createSignedInStaff();
  collected = (await submitDeposit(payer, 1_200_00)).deposit!.id;
  await approveDeposit(teller, collected, 1_200_00);
  rejected = (await submitDeposit(payer, 300_00)).deposit!.id;
  await claim(teller, rejected);
  await reject(teller, rejected, { reason: "not_endorsed" });
  waiting = (await submitDeposit(payer, 400_00)).deposit!.id;
  await goTo("2027-03-10", 10);
  approved = (await submitDeposit(payer, 500_00)).deposit!.id;
  await approveDeposit(teller, approved, 500_00);
  await goTo("2027-03-11", 10);
  await runCheckJobs();
  unused = (await makeCheck(payer, 600_00)).check!.id;
});

const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: (id: string) => string; on: () => string }> = {
  "an approved deposit's journal gone from it": {
    plant: async () => raw("check_deposits").updateOne({ publicId: approved }, { $set: { journalId: null } }),
    on: () => approved,
    says: (id) => `Check deposit ${id}: its check_deposit journal is missing`,
  },
  "a hold with the wrong release date": {
    plant: async () => raw("holds").updateOne({ relatedId: (await byId(approved))._id, amountCents: 225_00 }, { $set: { releaseOn: "2027-03-20" } }),
    on: () => approved,
    says: (id) => `Check deposit ${id}: holds 22500 2027-03-20, 27500 2027-03-11`,
  },
  "a banking day that doesn't follow the rule": {
    plant: async () => raw("check_deposits").updateOne({ publicId: approved }, { $set: { bankingDay: "2027-03-11" } }),
    on: () => approved,
    says: (id) => `Check deposit ${id}: banking day 2027-03-11`,
  },
  "a rejected deposit with a hold": {
    plant: async () => {
      const deposit = await byId(rejected);
      const hold = (await raw("holds").findOne({ relatedId: (await byId(approved))._id }))!;
      return raw("holds").updateOne({ _id: hold._id }, { $set: { relatedId: deposit._id } });
    },
    on: () => rejected,
    says: (id) => `Check deposit ${id}: rejected with a journal or a hold`,
  },
  "a collection gone from its deposit": {
    plant: async () => raw("check_deposits").updateOne({ publicId: collected }, { $set: { collectionJournalId: null } }),
    on: () => collected,
    says: () => "Internal account CHECK_CLEARING: 50000 cents, the approved deposits not collected add up to 170000",
  },
  "a collection journal without its deposit": {
    plant: async () => raw("journals").updateOne({ type: JournalType.CheckCollection }, { $set: { relatedId: (await byId(approved))._id } }),
    on: () => collected,
    says: (id) => `Check deposit ${id}: its check_collection journal is missing`,
  },
  "a rejection not given back to the day's limit": {
    // 1,200 approved and 400 waiting count on 03-09; the 300 rejected was given back.
    plant: async () => raw("transfer_usage").updateOne({ date: "2027-03-09" }, { $inc: { sentCents: 300_00, count: 1 } }),
    on: () => rejected,
    says: () => "Limit usage on 2027-03-09: 190000 cents in 3, the transfers add up to 160000 in 2",
  },
  "a deposit whose check is gone": {
    plant: async () => raw("checks").deleteOne({ _id: (await byId(waiting)).checkId }),
    on: () => waiting,
    says: (id) => `Check deposit ${id}: has no check of the member's own`,
  },
  "a deposit with another member's check": {
    plant: async () => raw("checks").updateOne({ _id: (await byId(rejected)).checkId }, { $set: { memberId: new mongoose.Types.ObjectId() } }),
    on: () => rejected,
    says: (id) => `Check deposit ${id}: has no check of the member's own`,
  },
  "an approved deposit for another amount than its check": {
    plant: async () => raw("checks").updateOne({ _id: (await byId(approved)).checkId }, { $set: { amountCents: 500_01 } }),
    on: () => approved,
    says: (id) => `Check deposit ${id}: approved for 50000, its check says 50001`,
  },
  "a deposited check marked to be deleted": {
    plant: async () => raw("checks").updateOne({ _id: (await byId(waiting)).checkId }, { $set: { deleteAfter: new Date("2027-03-12T00:00:00Z") } }),
    on: () => waiting,
    says: (id) => `Check deposit ${id}: its check is marked to be deleted`,
  },
  "one check in two deposits at once": {
    plant: async () => {
      await raw("check_deposits").dropIndex("one_live_deposit_per_check");
      await raw("check_deposits").updateOne({ publicId: waiting }, { $set: { checkId: (await byId(approved)).checkId } });
    },
    on: () => waiting,
    says: () => "in 2 deposits at once",
  },
  "a rejected deposit that still holds its check": {
    plant: async () => raw("check_deposits").updateOne({ publicId: rejected }, { $set: { holdsCheck: true } }),
    on: () => rejected,
    says: (id) => `Check deposit ${id}: rejected, and its check says otherwise`,
  },
  "an unused check kept too long": {
    plant: async () => goTo("2027-03-13", 11),
    on: () => unused,
    says: (id) => `Check ${id}: in no deposit, kept past its deletion date`,
  },
  "an unused check kept for good": {
    plant: async () => raw("checks").updateOne({ publicId: unused }, { $set: { deleteAfter: null } }),
    on: () => unused,
    says: (id) => `Check ${id}: in no deposit, kept until never`,
  },
  "a check on a routing number that could be a bank's": {
    plant: async () => raw("checks").updateOne({ publicId: unused }, { $set: { routingNumber: "011000015" } }),
    on: () => unused,
    says: (id) => `Check ${id}: a routing number that could be a bank's`,
  },
};

describe("ledger:verify for check deposits (MOV-013, STAFF-005, D63-D66, D101)", () => {
  it("finds nothing wrong, and counts the deposits", async () => {
    const report = await ledgerVerifier.run();
    expect(report.problems).toEqual([]);
    expect(report.checkDeposits).toBe(4);
    expect(await Check.countDocuments()).toBe(5);
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant();
    const { problems } = await ledgerVerifier.run();
    if (name === "one check in two deposits at once") {
      await raw("check_deposits").deleteMany({});
      await CheckDeposit.createIndexes();
    }
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says(MISTAKES[name].on()))), problems.join("\n")).toBe(true);
  });
});
