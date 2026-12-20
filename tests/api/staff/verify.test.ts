import mongoose, { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { AuditAction, AuditActorType } from "@/lib/server/audit/enum";
import Hold from "@/lib/server/hold/entity";
import { HoldReason, HoldStatus } from "@/lib/server/hold/enum";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { StaffRole } from "@/lib/server/staff/enum";
import { approveDeposit, submitDeposit } from "../../support/checks";
import { openCertificate } from "../../support/certificates";
import { goTo, link, OUT, runJobs, submit } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { placeHold, publicIdOf, releaseHold } from "../../support/staff-members";
import { createPayer, type Payer } from "../../support/transfers";

const raw = (name: string) => mongoose.connection.db!.collection(name);

async function setUp() {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 50000 });
  const teller = await createSignedInStaff(StaffRole.Teller);
  const memberId = await publicIdOf(member.id);
  const placed = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 30000, reason: "account_review", until: "2027-03-10" });
  const hold = (await Hold.findOne({ publicId: placed.data!.hold.id }).lean())!;
  return { member, teller, memberId, hold };
}
type World = Awaited<ReturnType<typeof setUp>>;
const updateHold = (id: Types.ObjectId, set: Record<string, unknown>, unset: Record<string, 1> = {}) => raw("holds").updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length && { $unset: unset }) });

// Each mistake planted straight in the database (D69, D70, §4 rule 7).
const MISTAKES: Record<string, { plant: (world: World) => Promise<unknown>; says: string }> = {
  "a staff hold not placed by staff": { plant: ({ hold }) => updateHold(hold._id, { placedBy: { type: AuditActorType.System, id: null } }), says: "not placed by a staff member" },
  "a staff hold without a reason": { plant: ({ hold }) => updateHold(hold._id, {}, { staffReason: 1 }), says: ": no reason" },
  "a staff hold without its hold.placed record": {
    plant: ({ hold }) => raw("audit_logs").updateOne({ action: AuditAction.HoldPlaced, "target.id": String(hold._id) }, { $set: { "target.id": "someone-else" } }),
    says: "no hold.placed record",
  },
  "a staff hold on a certificate": {
    plant: async ({ member, hold }: World) => {
      const { certificate } = await openCertificate(member as Payer, 500_00);
      const account = await raw("accounts").findOne({ publicId: certificate!.id });
      await raw("accounts").updateOne({ _id: account!._id }, { $inc: { holdsCents: 30000 } });
      await raw("accounts").updateOne({ _id: new Types.ObjectId(member.checking.id) }, { $inc: { holdsCents: -30000 } });
      await updateHold(hold._id, { accountId: account!._id });
    },
    says: "not on a member's checking or savings",
  },
  "a staff hold that took the available balance below zero": { plant: ({ hold }) => updateHold(hold._id, { availableAtPlacingCents: 29999 }), says: "took the available balance below zero" },
  "a released staff hold without endedBy": {
    plant: async ({ teller, memberId, hold }) => {
      await releaseHold(teller, memberId, hold.publicId!);
      await updateHold(hold._id, { endedBy: null });
    },
    says: "released, but not by staff or hold-release",
  },
  "a released staff hold without its hold.released record": {
    plant: async ({ teller, memberId, hold }) => {
      await releaseHold(teller, memberId, hold.publicId!);
      await raw("audit_logs").updateOne({ action: AuditAction.HoldReleased, "target.id": String(hold._id) }, { $set: { "target.id": "someone-else" } });
    },
    says: "no hold.released record",
  },
  "a staff hold still active after hold-release ran on its date": {
    plant: async ({ hold }) => {
      await updateHold(hold._id, { releaseOn: "2027-03-08" });
      await raw("job_runs").insertOne({ job: JobName.HoldRelease, trigger: "script", status: "done", startedAt: new Date("2027-03-08T15:00:00Z"), finishedAt: new Date("2027-03-08T15:00:01Z"), done: 0, failed: 0 });
    },
    says: "still active after 2027-03-08",
  },
  "a check deposit hold released early, not by staff": {
    plant: async ({ member, teller }) => {
      const { deposit } = await submitDeposit(member as Payer, 100_00);
      await approveDeposit(teller, deposit!.id, 100_00);
      const hold = (await Hold.findOne({ reason: HoldReason.CheckDeposit }).lean())!;
      await raw("accounts").updateOne({ _id: hold.accountId }, { $inc: { holdsCents: -hold.amountCents } });
      await updateHold(hold._id, { status: HoldStatus.Released, endedBy: { type: AuditActorType.Job, id: JobName.HoldRelease }, endedAt: new Date() });
    },
    says: "a hold released before",
  },
  "a check deposit hold released early by staff without its hold.released_early record": {
    plant: async ({ member, teller }) => {
      const { deposit } = await submitDeposit(member as Payer, 100_00);
      await approveDeposit(teller, deposit!.id, 100_00);
      const hold = (await Hold.findOne({ reason: HoldReason.CheckDeposit }).lean())!;
      await raw("accounts").updateOne({ _id: hold.accountId }, { $inc: { holdsCents: -hold.amountCents } });
      await updateHold(hold._id, { status: HoldStatus.Released, endedBy: { type: AuditActorType.Staff, id: teller.id }, endedAt: new Date() });
    },
    says: "without its hold.released_early record",
  },
  "a transfer's hold released by staff": {
    plant: async ({ member, teller }) => {
      const { linked } = await link(member as Payer);
      await submit(member as Payer, OUT, linked.id, 1000);
      const hold = (await Hold.findOne({ reason: HoldReason.AchPending }).lean())!;
      await raw("accounts").updateOne({ _id: hold.accountId }, { $inc: { holdsCents: -hold.amountCents } });
      await updateHold(hold._id, { status: HoldStatus.Released, endedBy: { type: AuditActorType.Staff, id: teller.id }, endedAt: new Date() });
    },
    says: "released by staff, but only its transfer may end it",
  },
};

describe("ledger:verify for staff holds (D69, D70)", () => {
  it("finds nothing wrong after a placing, a release by staff and one by the job", async () => {
    const { member, teller, memberId } = await setUp();
    await placeHold(teller, memberId, { accountId: member.savings.publicId, amountCents: 100, reason: "deposit_review" });
    await goTo("2027-03-10", 0, 5);
    await runJobs([JobName.HoldRelease]);
    const report = await ledgerVerifier.run();
    expect([report.problems, report.staffHolds]).toEqual([[], 2]);
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    const world = await setUp();
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant(world);
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says)), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(world.member.checking.accountNumber);
  });
});
