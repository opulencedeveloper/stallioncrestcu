import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CheckDeposit, CheckImage } from "@/lib/server/check-deposit/entity";
import { CheckDepositStatus } from "@/lib/server/check-deposit/enum";
import { checkDepositRules } from "@/lib/server/check-deposit/rules";
import { SAMPLE_BANK, SAMPLE_PAYER } from "@/lib/server/check-deposit/sample";
import config from "@/lib/server/config";
import Hold from "@/lib/server/hold/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { TransferUsage } from "@/lib/server/transfer/entity";
import { UsageKind } from "@/lib/server/transfer/enum";
import { openCertificate } from "../../support/certificates";
import { depositOf, depositsOf, memberImage, photo, sample, submitDeposit, upload } from "../../support/checks";
import { goTo } from "../../support/external";
import { CookieJar } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { createPayer, freshRateLimits } from "../../support/transfers";

const TIMEOUT = 120_000;

describe("submitting a mobile check deposit (MOV-013, D63)", () => {
  it("moves no money and places no hold; the member sees it Submitted, with a notification in the app only", async () => {
    await goTo("2027-03-08", 9);
    const payer = await createPayer("Avery", "Sample");
    const before = await moneyState();
    const submitted = await submitDeposit(payer, 1_200_00);
    expect(submitted.status).toBe(201);
    expect(submitted.deposit).toMatchObject({ status: CheckDepositStatus.Submitted, amountCents: 1_200_00, account: { id: payer.checking.publicId, type: "checking" }, rejectReason: null, firstReleaseOn: null });
    expect(submitted.deposit!.steps).toEqual([{ status: CheckDepositStatus.Submitted, at: submitted.deposit!.submittedAt }]);
    expect(await moneyState()).toEqual({ ...before, audits: expect.any(Number) });
    expect(await Hold.countDocuments()).toBe(0);
    const notice = (await Notification.findOne({ kind: NotificationKind.CheckDepositSubmitted }).lean())!;
    expect(notice.email).toBeUndefined();
    const page = await depositsOf(payer);
    expect(page).toMatchObject({ leftTodayCents: 8_800_00, perCheckCents: 5_000_00, perDayCents: 10_000_00 });
    expect(page.deposits.map(({ id }) => id)).toEqual([submitted.deposit!.id]);
    expect((await depositOf(payer, submitted.deposit!.id)).deposit).toEqual(submitted.deposit);
    // Its images are its own now, kept while it waits.
    expect(await CheckImage.collection.countDocuments({ depositId: { $ne: null } })).toBe(2);
  });

  it("$5,000.00 per check; $10,000.00 a New York day counted from submit; into savings too; never a certificate", async () => {
    await goTo("2027-03-08", 9);
    const payer = await createPayer("Avery", "Sample", { savings: 2_000_00 });
    const over = await submitDeposit(payer, 5_000_01);
    expect([over.status, over.reason, over.field]).toEqual([422, "over_transfer_limit", "amountCents"]);
    expect((await submitDeposit(payer, 5_000_00)).status).toBe(201);
    expect((await submitDeposit(payer, 4_000_00, { account: payer.savings.publicId })).status).toBe(201);
    const third = await submitDeposit(payer, 1_000_01);
    expect([third.status, third.reason]).toEqual([422, "over_daily_limit"]);
    expect((third.body.data as { leftTodayCents: number }).leftTodayCents).toBe(1_000_00);
    expect((await submitDeposit(payer, 1_000_00)).status).toBe(201);
    // The next New York day starts again (midnight there, not UTC).
    await goTo("2027-03-08", 23, 59);
    expect((await submitDeposit(payer, 1)).reason).toBe("over_daily_limit");
    await goTo("2027-03-09", 0, 1);
    expect((await submitDeposit(payer, 5_000_00)).status).toBe(201);
    const { certificate } = await openCertificate(payer, 500_00, { action: "renew" });
    const intoCertificate = await submitDeposit(payer, 100, { account: certificate!.id });
    expect([intoCertificate.status, intoCertificate.reason, intoCertificate.field]).toEqual([422, "certificate_not_allowed", "accountId"]);
  });

  it("each photo once, the member's own, the right side, not expired; both are needed", async () => {
    await goTo("2027-03-08", 9);
    const avery = await createPayer("Avery", "Sample");
    const riley = await createPayer("Riley", "Example");
    const first = await submitDeposit(avery, 100_00);
    const reused = await submitDeposit(avery, 100_00, { front: first.frontImageId });
    expect([reused.status, reused.reason, reused.field]).toEqual([422, "image_used", "frontImageId"]);
    const rileysFront = (await upload(riley, "front", await photo())).image!.id;
    expect((await submitDeposit(avery, 100_00, { front: rileysFront })).reason).toBe("image_missing");
    const back = (await upload(avery, "back", await photo())).image!.id;
    const swapped = await submitDeposit(avery, 100_00, { front: back });
    expect([swapped.reason, swapped.field]).toEqual(["image_missing", "frontImageId"]);
    expect((await submitDeposit(avery, 100_00, { back: "nothing-like-this" })).reason).toBe("image_missing");
    expect((await submitDeposit(avery, 100_00, { body: { backImageId: undefined } })).status).toBe(400);
    // Unsubmitted for 24 hours: gone.
    const old = (await upload(avery, "front", await photo())).image!.id;
    await goTo("2027-03-09", 9, 1);
    expect((await submitDeposit(avery, 100_00, { front: old })).reason).toBe("image_missing");
  });

  it("the same key again: the first answer and one deposit, even after 48 hours; other contents: refused", async () => {
    const payer = await createPayer("Avery", "Sample");
    const key = randomUUID();
    const first = await submitDeposit(payer, 100_00, { key });
    const again = await submitDeposit(payer, 100_00, { key, front: first.frontImageId, back: first.backImageId });
    expect([again.status, again.deposit!.id]).toEqual([201, first.deposit!.id]);
    await IdempotencyKey.deleteMany({});
    const late = await submitDeposit(payer, 100_00, { key, front: first.frontImageId, back: first.backImageId });
    expect([late.status, late.deposit!.id]).toEqual([201, first.deposit!.id]);
    expect((await submitDeposit(payer, 200_00, { key, front: first.frontImageId, back: first.backImageId })).reason).toBe("idempotency_mismatch");
    expect(await CheckDeposit.countDocuments()).toBe(1);
  });

  it("races: 10 deposits at once against the day's limit, and the same photos in two deposits at once", async () => {
    await goTo("2027-03-08", 9);
    const payer = await createPayer("Avery", "Sample");
    const photos = await Promise.all(Array.from({ length: 10 }, async () => [(await upload(payer, "front", await photo())).image!.id, (await upload(payer, "back", await photo())).image!.id]));
    const answers = await Promise.all(photos.map(([front, back]) => submitDeposit(payer, 3_000_00, { front, back })));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(3);
    expect(answers.filter(({ reason }) => reason === "over_daily_limit")).toHaveLength(7);
    expect((await TransferUsage.findOne({ kind: UsageKind.CheckDeposit }).lean())!.sentCents).toBe(9_000_00);
    // 20 photos so far: the hourly upload limit is spent, so it starts again.
    await freshRateLimits();
    const [front, back] = [(await upload(payer, "front", await photo())).image!.id, (await upload(payer, "back", await photo())).image!.id];
    await goTo("2027-03-09", 9);
    const twice = await Promise.all([1, 2].map(() => submitDeposit(payer, 100_00, { front, back })));
    expect(twice.map(({ status }) => status).sort()).toEqual([201, 422]);
    expect(twice.find(({ status }) => status === 422)!.reason).toBe("image_used");
  }, TIMEOUT);

  it("another member's deposit and its photos are not found; signed out or with a staff token: 401", async () => {
    const avery = await createPayer("Avery", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { deposit } = await submitDeposit(avery, 100_00);
    expect((await depositOf(riley, deposit!.id)).status).toBe(404);
    expect((await memberImage(riley, deposit!.id, "front")).status).toBe(404);
    expect((await memberImage(avery, deposit!.id, "front")).status).toBe(200);
    expect((await memberImage(avery, deposit!.id, "side")).status).toBe(404);
    const staff = await createSignedInStaff();
    for (const jar of [new CookieJar(), staff.jar]) {
      expect((await depositOf({ ...avery, jar }, deposit!.id)).status).toBe(401);
      expect((await memberImage({ jar }, deposit!.id, "front")).status).toBe(401);
    }
  });
});

describe("the sample check (D63)", () => {
  // Each file of each deposit is compared with every other (the duplicate
  // warning, D63): a back that was the same picture for all of a member's
  // checks made every second deposit a "Possible duplicate" (5B walkthrough).
  it("each download is a different picture, the back too", async () => {
    const payer = await createPayer("Avery", "Sample");
    for (const side of ["front", "back"]) {
      const [one, two] = [await sample(payer, `?side=${side}&amountCents=120000`), await sample(payer, `?side=${side}&amountCents=120000`)];
      expect([one.status, two.status]).toEqual([200, 200]);
      expect(Buffer.compare(one.bytes, two.bytes), side).not.toBe(0);
    }
  });

  it("a PNG drawn for the member: front and back, $0.01 to $5,000.00, a download, never cached", async () => {
    const payer = await createPayer("Avery", "Sample");
    for (const side of ["front", "back"]) {
      const answer = await sample(payer, `?side=${side}&amountCents=120000`);
      expect(answer.status).toBe(200);
      expect([answer.res.headers.get("content-type"), answer.res.headers.get("cache-control"), answer.res.headers.get("content-disposition")]).toEqual([
        "image/png",
        "no-store",
        `attachment; filename="sample-check-${side}.png"`,
      ]);
      expect(await sharp(answer.bytes).metadata()).toMatchObject({ format: "png", width: 1200, height: 540 });
    }
    expect((await sample(payer, "?side=front&amountCents=1")).status).toBe(200);
    expect((await sample(payer, "?side=front&amountCents=500000")).status).toBe(200);
    for (const query of ["?side=front&amountCents=0", "?side=front&amountCents=500001", "?side=front", "?amountCents=100", "?side=front&amountCents=1&extra=1"]) expect((await sample(payer, query)).status, query).toBe(400);
    expect((await sample({ jar: new CookieJar() }, "?side=front&amountCents=100")).status).toBe(401);
  });

  it("the routing numbers: the sample check's and Stallion Crest's both fail the ABA checksum and sit outside every valid prefix, and differ", () => {
    for (const number of [config.demo.sampleCheckRoutingNumber, config.demo.routingNumber]) {
      expect([checkDepositRules.hasValidChecksum(number), checkDepositRules.hasValidPrefix(number), checkDepositRules.isFake(number)], number).toEqual([false, false, true]);
    }
    expect(config.demo.sampleCheckRoutingNumber).not.toBe(config.demo.routingNumber);
    // The checks themselves are right: a number made to pass does.
    expect(checkDepositRules.hasValidChecksum("011000015")).toBe(true);
    expect(checkDepositRules.hasValidPrefix("011000015")).toBe(true);
    expect([SAMPLE_BANK, SAMPLE_PAYER]).toEqual(["Osterfell Bank", "Thornquell Supply Co."]);
  });
});

