import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { CheckDeposit, CheckImage } from "@/lib/server/check-deposit/entity";
import { checkImageStore } from "@/lib/server/check-deposit/image";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { approve, approveDeposit, claim, depositOf, memberImage, photo, reject, staffDeposit, submitDeposit, upload } from "../../support/checks";
import { goTo, runJobs } from "../../support/external";
import { createSignedInStaff } from "../../support/security";
import { createPayer, freshRateLimits, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

const TIMEOUT = 180_000;
const raw = (name: string) => mongoose.connection.db!.collection(name);
const COLLECTIONS = ["accounts", "journals", "ledger_entries", "holds", "check_deposits", "check_images", "check_images.files", "transfer_usage", "notifications", "audit_logs", "idempotency_keys"];
const everything = async () => JSON.stringify(await Promise.all(COLLECTIONS.map((name) => raw(name).find().sort({ _id: 1 }).toArray())));
const files = () => raw("check_images.files").countDocuments();
const run = async (jobs: JobName[]) => {
  await JobLock.deleteMany({});
  return runJobs(jobs);
};

describe("check-images: photos kept no longer than their date (D63, Q3)", () => {
  it("not submitted: deleted after 24 hours, the record kept", async () => {
    await goTo("2027-03-09", 9);
    const payer = await createPayer("Avery", "Sample");
    const { image } = await upload(payer, "front", await photo());
    await goTo("2027-03-10", 8, 59);
    expect((await run([JobName.CheckImages]))[0].done).toBe(0);
    await goTo("2027-03-10", 9, 1);
    expect((await run([JobName.CheckImages]))[0].done).toBe(1);
    expect(await files()).toBe(0);
    const record = (await CheckImage.findOne({ publicId: image!.id }).lean())!;
    expect(record.deletedAt).toBeTruthy();
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("decided: deleted 30 days after the decision; the deposit and its steps stay, the pictures say they are gone", async () => {
    await goTo("2027-03-09", 9);
    const payer = await createPayer("Avery", "Sample");
    const teller = await createSignedInStaff();
    const approved = (await submitDeposit(payer, 100_00)).deposit!.id;
    const rejected = (await submitDeposit(payer, 100_00)).deposit!.id;
    const waiting = (await submitDeposit(payer, 100_00)).deposit!.id;
    await approveDeposit(teller, approved, 100_00);
    await claim(teller, rejected);
    await reject(teller, rejected, { reason: "not_endorsed" });
    await goTo("2027-04-08", 9, 59);
    expect((await run([JobName.CheckImages]))[0].done).toBe(0);
    // 30 days of 24 hours: summer time began on March 14, so 10:00 in New York.
    await goTo("2027-04-08", 10, 1);
    expect((await run([JobName.CheckImages]))[0].done).toBe(4);
    expect(await files()).toBe(2);
    for (const id of [approved, rejected]) {
      expect((await depositOf(payer, id)).deposit!.imagesDeleted).toBe(true);
      expect((await memberImage(payer, id, "front")).status).toBe(404);
      const { deposit } = await staffDeposit(teller, id);
      expect(deposit).toMatchObject({ imagesDeleted: true, images: { front: null, back: null } });
    }
    expect((await memberImage(payer, waiting, "front")).status).toBe(200);
    expect(await CheckDeposit.countDocuments()).toBe(3);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("a stored file whose record was never written is deleted on time too", async () => {
    await goTo("2027-03-09", 9);
    await checkImageStore.save(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), new Date(Date.parse("2027-03-10T14:00:00Z")));
    await goTo("2027-03-10", 10, 30);
    expect((await run([JobName.CheckImages]))[0].done).toBe(1);
    expect(await files()).toBe(0);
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

  it("submit", async () => {
    const { payer } = await ready();
    const [front, back] = [(await upload(payer, "front", await photo())).image!.id, (await upload(payer, "back", await photo())).image!.id];
    await tryUntilDone(() => submitDeposit(payer, 100_00, { front, back }), 201);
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
    ["check-images", JobName.CheckImages, "2027-04-09"],
  ] as const)("the job %s", async (_, job, date) => {
    const { payer, teller } = await ready();
    const id = (await submitDeposit(payer, 300_00)).deposit!.id;
    await approveDeposit(teller, id, 300_00);
    await goTo(date, 9);
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await JobLock.deleteMany({});
      const { result, seen } = await withWrites(failAfter, () => runJobs([job]));
      if (result[0].failed === 0) {
        expect(result[0].done).toBeGreaterThan(0);
        break;
      }
      // The images job deletes the file before it marks the record: the
      // file may be gone already, never the record's state.
      if (job !== JobName.CheckImages) expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
    await JobLock.deleteMany({});
    expect((await runJobs([job]))[0].done).toBe(0);
  }, TIMEOUT);
});
