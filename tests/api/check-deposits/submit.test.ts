import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Check, CheckDeposit } from "@/lib/server/check-deposit/entity";
import { CheckDepositStatus } from "@/lib/server/check-deposit/enum";
import Hold from "@/lib/server/hold/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { TransferUsage } from "@/lib/server/transfer/entity";
import { UsageKind } from "@/lib/server/transfer/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { openCertificate } from "../../support/certificates";
import { approveDeposit, checksOf, claim, depositOf, depositsOf, makeCheck, reject, submitDeposit } from "../../support/checks";
import { goTo } from "../../support/external";
import { CookieJar } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

const TIMEOUT = 120_000;

describe("submitting a mobile check deposit (MOV-013, D63, D101)", () => {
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
    expect((await depositOf(payer, submitted.deposit!.id)).deposit).toEqual({ ...submitted.deposit, check: expect.objectContaining({ id: submitted.checkId, amountCents: 1_200_00 }) });
    // Its check is kept with it for good.
    expect((await Check.findOne().lean())!.deleteAfter).toBeNull();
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

  it("one check in one deposit; the member's own, not expired; and it is needed", async () => {
    await goTo("2027-03-08", 9);
    const avery = await createPayer("Avery", "Sample");
    const riley = await createPayer("Riley", "Example");
    const first = await submitDeposit(avery, 100_00);
    const reused = await submitDeposit(avery, 100_00, { check: first.checkId });
    expect([reused.status, reused.reason, reused.field, reused.body.description]).toEqual([409, "check_used", "checkId", "This check is already in a deposit. Nothing was deposited."]);
    // Another member's, unknown and expired: the one 404 there is.
    const rileys = (await makeCheck(riley)).check!.id;
    const missing = await submitDeposit(avery, 100_00, { check: "nothing-like-this" });
    expect([missing.status, missing.body.description]).toEqual([404, "We couldn't find that."]);
    const others = await submitDeposit(avery, 100_00, { check: rileys });
    expect([others.status, others.body]).toEqual([404, missing.body]);
    for (const check of [undefined, "", 5, null, { $ne: "" }]) expect((await submitDeposit(avery, 100_00, { check: "x", body: { checkId: check } })).status).toBe(400);
    for (const body of [{ frontImageId: "x" }, { payee: "x" }, { memberId: riley.id }]) expect((await submitDeposit(avery, 100_00, { body })).status).toBe(400);
    const old = (await makeCheck(avery)).check!.id;
    await goTo("2027-03-09", 9, 1);
    expect((await submitDeposit(avery, 100_00, { check: old })).status).toBe(404);
    expect(await CheckDeposit.countDocuments()).toBe(1);
  });

  it("the member's amount may differ from the check's: it is submitted, for a reviewer to see", async () => {
    const payer = await createPayer("Avery", "Sample");
    const { check } = await makeCheck(payer, 125_00);
    const { status, deposit } = await submitDeposit(payer, 152_00, { check: check!.id });
    expect([status, deposit!.amountCents]).toEqual([201, 152_00]);
    expect((await depositOf(payer, deposit!.id)).deposit).toMatchObject({ amountCents: 152_00, check: { amountCents: 125_00 } });
  });

  it("after a rejection the same check can be deposited again; after an approval never", async () => {
    await goTo("2027-03-08", 9);
    const payer = await createPayer("Avery", "Sample");
    const teller = await createSignedInStaff();
    const first = await submitDeposit(payer, 100_00);
    expect((await checksOf(payer)).checks).toEqual([]);
    await claim(teller, first.deposit!.id);
    await reject(teller, first.deposit!.id, { reason: "amount_mismatch" });
    // Offered again, and it doesn't run out any more.
    await goTo("2027-04-08", 9);
    expect((await checksOf(payer)).checks.map(({ id }) => id)).toEqual([first.checkId]);
    const second = await submitDeposit(payer, 100_00, { check: first.checkId });
    expect(second.status).toBe(201);
    await approveDeposit(teller, second.deposit!.id, 100_00);
    const third = await submitDeposit(payer, 100_00, { check: first.checkId });
    expect([third.status, third.reason]).toEqual([409, "check_used"]);
    expect((await checksOf(payer)).checks).toEqual([]);
  });

  it("the same key again: the first answer and one deposit, even after 48 hours; other contents: refused", async () => {
    const payer = await createPayer("Avery", "Sample");
    const key = randomUUID();
    const first = await submitDeposit(payer, 100_00, { key });
    const again = await submitDeposit(payer, 100_00, { key, check: first.checkId });
    expect([again.status, again.deposit!.id]).toEqual([201, first.deposit!.id]);
    await IdempotencyKey.deleteMany({});
    const late = await submitDeposit(payer, 100_00, { key, check: first.checkId });
    expect([late.status, late.deposit!.id]).toEqual([201, first.deposit!.id]);
    expect((await submitDeposit(payer, 200_00, { key, check: first.checkId })).reason).toBe("idempotency_mismatch");
    expect(await CheckDeposit.countDocuments()).toBe(1);
  });

  it("races: 10 deposits at once against the day's limit, and one check in five deposits at once", async () => {
    await goTo("2027-03-08", 9);
    const payer = await createPayer("Avery", "Sample");
    const checks = await Promise.all(Array.from({ length: 10 }, async () => (await makeCheck(payer, 3_000_00)).check!.id));
    const answers = await Promise.all(checks.map((check) => submitDeposit(payer, 3_000_00, { check })));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(3);
    expect(answers.filter(({ reason }) => reason === "over_daily_limit")).toHaveLength(7);
    expect((await TransferUsage.findOne({ kind: UsageKind.CheckDeposit }).lean())!.sentCents).toBe(9_000_00);
    await goTo("2027-03-09", 9);
    for (let round = 0; round < 3; round += 1) {
      const check = (await makeCheck(payer)).check!.id;
      const many = await Promise.all(Array.from({ length: 5 }, () => submitDeposit(payer, 100_00, { check })));
      expect(many.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409]);
      expect(many.filter(({ reason }) => reason === "check_used")).toHaveLength(4);
      expect(await CheckDeposit.countDocuments({ checkId: (await Check.findOne({ publicId: check }).lean())!._id })).toBe(1);
    }
    expect((await TransferUsage.findOne({ kind: UsageKind.CheckDeposit, date: "2027-03-09" }).lean())!.sentCents).toBe(300_00);
  }, TIMEOUT);

  it("the unique index alone would refuse a second live deposit of a check", async () => {
    const payer = await createPayer("Avery", "Sample");
    await submitDeposit(payer, 100_00);
    const { _id, ...deposit } = (await CheckDeposit.findOne().lean())!;
    expect(_id).toBeTruthy();
    const copy = { ...deposit, publicId: "copy", idempotencyKey: "copy" };
    await expect(CheckDeposit.collection.insertOne(copy)).rejects.toMatchObject({ code: 11000 });
  });

  it("another member's deposit is not found; signed out or with a staff token: 401", async () => {
    const avery = await createPayer("Avery", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { deposit } = await submitDeposit(avery, 100_00);
    expect((await depositOf(riley, deposit!.id)).status).toBe(404);
    const staff = await createSignedInStaff();
    for (const jar of [new CookieJar(), staff.jar]) {
      expect((await depositOf({ ...avery, jar }, deposit!.id)).status).toBe(401);
    }
  });
});

describe("a check made for the member (MOV-013, D101)", () => {
  it("fixes every value, on the invented bank and payer, and offers it until it is deposited", async () => {
    await goTo("2027-03-08", 9);
    const payer = await createPayer("Avery", "O'Sample-Example");
    const before = await moneyState();
    const { status, check, body } = await makeCheck(payer, 1_234_56);
    expect([status, body.description]).toEqual([201, "Your check is ready."]);
    expect(check).toEqual({
      id: expect.stringMatching(/^[a-z2-9]{16}$/),
      payee: "Avery O'Sample-Example",
      amountCents: 1_234_56,
      number: expect.stringMatching(/^\d{4}$/),
      writtenOn: "2027-03-08",
      bankName: "Osterfell Bank",
      routingNumber: "970000002",
      payer: "Thornquell Supply Co.",
      accountNumber: expect.stringMatching(/^\d{10}$/),
      backNumber: expect.stringMatching(/^\d{8}$/),
    });
    const [record] = await AuditLog.find({ action: AuditAction.CheckCreated }).lean();
    expect([record.details, record.target!.type]).toEqual([{ amountCents: 1_234_56 }, "check"]);
    expect(await moneyState()).toEqual({ ...before, audits: expect.any(Number) });
    const second = (await makeCheck(payer, 1)).check!;
    // Newest first, and each the same values as when it was made.
    expect((await checksOf(payer)).checks).toEqual([second, check]);
    expect((await checksOf(await createPayer("Riley", "Example"))).checks).toEqual([]);
    const { deposit } = await submitDeposit(payer, 1, { check: second.id });
    expect((await depositOf(payer, deposit!.id)).deposit!.check).toEqual(second);
    expect((await checksOf(payer)).checks).toEqual([check]);
    await goTo("2027-03-09", 9, 1);
    expect((await checksOf(payer)).checks).toEqual([]);
  });

  it("$0.01 to $5,000.00, and nothing but the amount", async () => {
    const payer = await createPayer("Avery", "Sample");
    expect((await makeCheck(payer, 5_000_00)).status).toBe(201);
    const over = await makeCheck(payer, 5_000_01);
    expect([over.status, over.body.data]).toEqual([400, [{ field: "amountCents", message: "That amount is too large." }]]);
    for (const amount of [0, -1, 1.5, "100", null, undefined]) expect((await makeCheck(payer, amount, { body: { amountCents: amount } })).status, String(amount)).toBe(400);
    for (const field of ["payee", "number", "routingNumber", "accountNumber", "bankName", "memberId"]) {
      const answer = await makeCheck(payer, 100, { body: { amountCents: 100, [field]: "x" } });
      expect([answer.status, answer.body.description]).toEqual([400, `"${field}" is not allowed`]);
    }
    expect((await checksOf(payer, "?memberId=x")).status).toBe(400);
    expect(await Check.countDocuments()).toBe(1);
  });

  it("needs a member's session and our own page, and stops after 20 an hour", async () => {
    const payer = await createPayer("Avery", "Sample");
    const staff = await createSignedInStaff();
    for (const jar of [new CookieJar(), staff.jar]) {
      expect((await makeCheck({ jar })).status).toBe(401);
      expect((await checksOf({ jar })).status).toBe(401);
    }
    expect((await makeCheck(payer, 100, { csrf: "missing" })).status).toBe(403);
    expect((await makeCheck(payer, 100, { origin: "https://evil.example" })).status).toBe(403);
    const answers = [];
    for (let i = 0; i < 21; i += 1) answers.push((await makeCheck(payer, 100, { ip: `198.51.100.${i + 1}` })).status);
    expect(answers).toEqual([...Array(20).fill(201), 429]);
    // Someone else still can.
    const riley = await createPayer("Riley", "Example");
    expect((await makeCheck(riley)).status).toBe(201);
    await exhaust(RateLimitBucket.CheckCreate, "192.0.2.90");
    expect((await makeCheck(riley, 100, { ip: "192.0.2.90" })).status).toBe(429);
    expect(await Check.countDocuments()).toBe(21);
  });
});
