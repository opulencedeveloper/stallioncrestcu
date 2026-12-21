import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { Check, CheckDeposit } from "@/lib/server/check-deposit/entity";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { checkDepositService } from "@/lib/server/check-deposit/service";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { approve, approveDeposit, claim, depositOf, makeCheck, reject, submitDeposit } from "../../support/checks";
import { goTo, runJobs } from "../../support/external";
import { createSignedInStaff } from "../../support/security";
import { createPayer, freshRateLimits, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

const TIMEOUT = 180_000;
const raw = (name: string) => mongoose.connection.db!.collection(name);
const COLLECTIONS = ["accounts", "journals", "ledger_entries", "holds", "check_deposits", "checks", "transfer_usage", "notifications", "audit_logs", "idempotency_keys"];
const everything = async () => JSON.stringify(await Promise.all(COLLECTIONS.map((name) => raw(name).find().sort({ _id: 1 }).toArray())));
const run = async (jobs: JobName[]) => {
  await JobLock.deleteMany({});
  return runJobs(jobs);
};

describe("unused-checks: a check nobody deposits is kept 24 hours (D101)", () => {
  it("deletes it whole after 24 hours, audited by id only; one in a deposit is never deleted", async () => {
    await goTo("2027-03-09", 9);
    const payer = await createPayer("Avery", "Sample");
    const teller = await createSignedInStaff();
    await makeCheck(payer, 111_00);
    const unused = String((await Check.findOne().lean())!._id);
    const approved = (await submitDeposit(payer, 100_00)).deposit!.id;
    const rejected = (await submitDeposit(payer, 100_00)).deposit!.id;
    const waiting = (await submitDeposit(payer, 100_00)).deposit!.id;
    await approveDeposit(teller, approved, 100_00);
    await claim(teller, rejected);
    await reject(teller, rejected, { reason: "not_endorsed" });
    await goTo("2027-03-10", 8, 59);
    expect((await run([JobName.UnusedChecks]))[0].done).toBe(0);
    await goTo("2027-03-10", 9, 1);
    expect((await run([JobName.UnusedChecks]))[0]).toMatchObject({ done: 1, failed: 0 });
    expect(await Check.countDocuments()).toBe(3);
    const [record] = await AuditLog.find({ action: AuditAction.CheckDeleted }).lean();
    expect([record.target!.id, record.actor.id, record.details]).toEqual([unused, "unused-checks", null]);
    await goTo("2027-05-10", 9);
    expect((await run([JobName.UnusedChecks]))[0].done).toBe(0);
    for (const id of [approved, rejected, waiting]) expect((await depositOf(payer, id)).deposit!.check.amountCents).toBe(100_00);
    expect(await CheckDeposit.countDocuments()).toBe(3);
    expect((await ledgerVerifier.run()).problems.filter((problem) => !problem.includes("waiting for"))).toEqual([]);
  }, TIMEOUT);

  it("a check deposited after the list was made is left alone", async () => {
    await goTo("2027-03-09", 9);
    const payer = await createPayer("Avery", "Sample");
    const { check } = await makeCheck(payer);
    const id = String((await Check.findOne().lean())!._id);
    await submitDeposit(payer, 100_00, { check: check!.id });
    await goTo("2027-03-11", 9);
    expect(await checkDepositService.deleteUnusedCheck(id)).toBe(false);
    expect(await Check.countDocuments()).toBe(1);
  });
});

describe("a failure after each write leaves nothing behind, and the next try does it", () => {
  async function ready() {
    await goTo("2027-03-09", 10);
    const payer = await createPayer("Avery", "Sample");
    const teller = await createSignedInStaff();
    return { payer, teller };
  }

  async function tryUntilDone(act: () => Promise<{ status: number }>, ok: number) {
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await freshRateLimits();
      const { result, seen } = await withWrites(failAfter, act);
      if (result.status !== 500) {
        expect([result.status, seen.length]).toEqual([ok, failAfter - 1]);
        break;
      }
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }

  it("making a check", async () => {
    const { payer } = await ready();
    await tryUntilDone(() => makeCheck(payer), 201);
    expect(await Check.countDocuments()).toBe(1);
  }, TIMEOUT);

  it("submit", async () => {
    const { payer } = await ready();
    const check = (await makeCheck(payer)).check!.id;
    await tryUntilDone(() => submitDeposit(payer, 100_00, { check }), 201);
  }, TIMEOUT);

  it.each(["claim", "approve", "reject"] as const)("%s", async (step) => {
    const { payer, teller } = await ready();
    const id = (await submitDeposit(payer as Payer, 300_00)).deposit!.id;
    if (step !== "claim") await claim(teller, id);
    if (step === "claim") await tryUntilDone(() => claim(teller, id), 200);
    if (step === "approve") await tryUntilDone(() => approve(teller, id, 300_00), 200);
    if (step === "reject") await tryUntilDone(() => reject(teller, id, { reason: "other", note: "test" }), 200);
  }, TIMEOUT);

  it.each([
    ["check-collection", JobName.CheckCollection, "2027-03-11"],
    ["hold-release", JobName.HoldRelease, "2027-03-10"],
    ["unused-checks", JobName.UnusedChecks, "2027-03-11"],
  ] as const)("the job %s", async (_, job, date) => {
    const { payer, teller } = await ready();
    const id = (await submitDeposit(payer, 300_00)).deposit!.id;
    await approveDeposit(teller, id, 300_00);
    if (job === JobName.UnusedChecks) await makeCheck(payer);
    await goTo(date, 11);
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await JobLock.deleteMany({});
      const { result, seen } = await withWrites(failAfter, () => runJobs([job]));
      if (result[0].failed === 0) {
        expect(result[0].done).toBeGreaterThan(0);
        break;
      }
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
    await JobLock.deleteMany({});
    expect((await runJobs([job]))[0].done).toBe(0);
  }, TIMEOUT);
});
