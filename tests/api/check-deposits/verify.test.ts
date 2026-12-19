import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { CheckDeposit, CheckImage } from "@/lib/server/check-deposit/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { approveDeposit, claim, reject, runCheckJobs, submitDeposit } from "../../support/checks";
import { goTo } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { createPayer } from "../../support/transfers";

const raw = (name: string) => mongoose.connection.db!.collection(name);
let approved: string;
let collected: string;
let rejected: string;
let waiting: string;
const byId = async (publicId: string) => (await CheckDeposit.findOne({ publicId }).lean())!;

// Four deposits: one approved and collected (2027-03-09 → 03-11), one
// approved on 03-10 and not collected yet, one rejected, one waiting.
beforeEach(async () => {
  await goTo("2027-03-09", 10);
  const payer = await createPayer("Avery", "Sample");
  const teller = await createSignedInStaff();
  collected = (await submitDeposit(payer, 1_200_00)).deposit!.id;
  await approveDeposit(teller, collected, 1_200_00);
  rejected = (await submitDeposit(payer, 300_00)).deposit!.id;
  await claim(teller, rejected);
  await reject(teller, rejected, { reason: "image_unreadable" });
  waiting = (await submitDeposit(payer, 400_00)).deposit!.id;
  await goTo("2027-03-10", 10);
  approved = (await submitDeposit(payer, 500_00)).deposit!.id;
  await approveDeposit(teller, approved, 500_00);
  await goTo("2027-03-11", 10);
  await runCheckJobs();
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
  "an image stored past its deletion date": {
    plant: async () => {
      await goTo("2027-04-12", 10);
      return raw("check_images").updateOne({ depositId: (await byId(rejected))._id, side: "front" }, { $set: { deleteAfter: new Date("2027-04-09T14:00:00Z") } });
    },
    on: () => rejected,
    says: () => "stored past its deletion date",
  },
  "an image deleted with its file still there": {
    plant: async () => raw("check_images").updateOne({ depositId: (await byId(waiting))._id, side: "back" }, { $set: { deletedAt: new Date() } }),
    on: () => waiting,
    says: () => "deleted, but its file is still stored",
  },
  "a waiting deposit's image set to go": {
    plant: async () => raw("check_images").updateOne({ depositId: (await byId(waiting))._id, side: "front" }, { $set: { deleteAfter: new Date("2027-03-12T00:00:00Z") } }),
    on: () => waiting,
    says: (id) => `Check deposit ${id}: an image is kept until 2027-03-12T00:00:00.000Z`,
  },
};

describe("ledger:verify for check deposits (MOV-013, STAFF-005, D63-D66)", () => {
  it("finds nothing wrong, and counts the deposits", async () => {
    const report = await ledgerVerifier.run();
    expect(report.problems).toEqual([]);
    expect(report.checkDeposits).toBe(4);
    expect(await CheckImage.countDocuments()).toBe(8);
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant();
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says(MISTAKES[name].on()))), problems.join("\n")).toBe(true);
  });
});
