import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as optionsRoute } from "@/app/api/v1/transfers/international/options/route";
import { POST as internationalRoute } from "@/app/api/v1/transfers/international/route";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { NotificationKind } from "@/lib/server/notification/enum";
import Notification from "@/lib/server/notification/entity";
import type { ITransferRecordDto } from "@/lib/server/transfer/interface";
import { accountNumberOf, ibanOf, recipientAccountOf, swiftOf } from "@/utils/international";
import { cancel, clearing, detailsOf, goTo, money, plainMonday, runThrough, stored } from "../../support/external";
import { call } from "../../support/http";
import { createPayer, type Payer } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

// Transfers abroad (owner, 2026-12-25).
const CENTS = 100_00;
let who: Payer;

// A valid IBAN for a country and the rest of the number: the check digits
// worked out here, not by the app.
function makeIban(country: string, bban: string) {
  const digits = [...`${bban}${country}00`].map((char) => (/\d/.test(char) ? char : String(char.charCodeAt(0) - 55))).join("");
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return `${country}${String(98 - rest).padStart(2, "0")}${bban}`;
}
const WORKS = makeIban("GB", "WEST12345698765432");
const CLOSED = makeIban("GB", "WEST12345600005508");

const body = (more: object = {}) => ({ accountId: who.checking.publicId, country: "GB", bankName: "Harbour Bank", swift: "HRBRGB2L", recipientName: "Alex Morgan", iban: WORKS, amountCents: CENTS, ...more });
const send = async (more: object = {}, key: string | null = randomUUID()) => {
  const answer = await call(internationalRoute, "/api/v1/transfers/international", { method: "POST", body: body(more), headers: key ? { "idempotency-key": key } : {}, jar: who.jar, ip: who.ip });
  return { ...answer, transfer: (answer.body.data as { transfer?: ITransferRecordDto } | null)?.transfer as ITransferRecordDto };
};

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample"); // checking $1,000.00
  await goTo(plainMonday());
});

describe("the checks shared by the page and the API", () => {
  it("IBAN: country, length and check digits", () => {
    expect(ibanOf("GB82 WEST 1234 5698 7654 32", "GB", 22)).toBe("GB82WEST12345698765432");
    expect(ibanOf("gb82west12345698765432", "GB", 22)).toBe("GB82WEST12345698765432");
    expect(ibanOf("GB83WEST12345698765432", "GB", 22)).toBeNull();
    expect(ibanOf("GB82WEST12345698765432", "DE", 22)).toBeNull();
    expect(ibanOf("GB82WEST1234569876543", "GB", 22)).toBeNull();
    expect(ibanOf("DE89370400440532013000", "DE", 22)).toBe("DE89370400440532013000");
  });

  it("China has no IBANs: an account number of 8 to 30 digits", () => {
    expect(accountNumberOf("6222 0212 3456 7890 123")).toBe("6222021234567890123");
    expect(accountNumberOf("1234567")).toBeNull();
    expect(accountNumberOf("1".repeat(31))).toBeNull();
    expect(accountNumberOf("62220212345678901A")).toBeNull();
    expect(recipientAccountOf("6222021234567890123", { code: "CN", ibanLength: null })).toBe("6222021234567890123");
    expect(recipientAccountOf("6222021234567890123", { code: "GB", ibanLength: 22 })).toBeNull();
    expect(swiftOf("BKCHCNBJ", "CN")).toBe("BKCHCNBJ");
  });

  it("SWIFT: 8 or 11, with the country in the middle", () => {
    expect(swiftOf("hrbrgb2l", "GB")).toBe("HRBRGB2L");
    expect(swiftOf("HRBR GB2L XXX", "GB")).toBe("HRBRGB2LXXX");
    expect(swiftOf("HRBRDE2L", "GB")).toBeNull();
    expect(swiftOf("HRBRGB2", "GB")).toBeNull();
    expect(swiftOf("HRBRGB2LXX", "GB")).toBeNull();
  });
});

describe("sending money abroad", () => {
  it("gives the countries, rates and limits", async () => {
    const { status, body: answer } = await call(optionsRoute, "/api/v1/transfers/international/options", { jar: who.jar, ip: who.ip });
    expect(status).toBe(200);
    expect(answer.data).toMatchObject({ perTransferCents: 5_000_00, perDayCents: 10_000_00, leftTodayCents: 10_000_00 });
    expect((answer.data as { countries: { code: string; rate: string }[] }).countries).toContainEqual(expect.objectContaining({ code: "GB", currency: "GBP", ibanLength: 22, rate: "0.790000" }));
    expect((answer.data as { countries: { code: string }[] }).countries).toContainEqual({ code: "CN", name: "China", currency: "CNY", ibanLength: null, rate: "7.200000" });
  });

  it("to China by account number: sent, the last 4 only, the yuan at the fixed rate", async () => {
    const answer = await send({ country: "CN", swift: "BKCHCNBJ", bankName: "Bank of China", iban: "6222 0212 3456 7890 123", amountCents: 100_00 });
    expect(answer.status).toBe(201);
    expect(JSON.stringify(answer.body)).not.toContain("6222021234567890123");
    expect(JSON.stringify(answer.body)).toContain("••••0123");
    const refused = await send({ country: "CN", swift: "BKCHCNBJ", iban: "GB82WEST12345698765432" });
    expect([refused.status, (refused.body.data as { field: string; message: string }[])[0]]).toEqual([400, expect.objectContaining({ field: "iban", message: "Enter the recipient's account number: 8 to 30 digits" })]);
  });

  it("pending, processing, posted: the hold, the journals, the rate and the IBAN's last 4 only", async () => {
    const sent = await send();
    expect([sent.status, sent.body.description]).toEqual([201, "The transfer is pending. The amount is on hold until it leaves."]);
    const { reference } = sent.transfer;
    expect(sent.transfer).toMatchObject({
      kind: "international",
      status: "pending",
      external: { bankName: "Harbour Bank", accountName: "Alex Morgan", maskedNumber: "••••5432", onHoldCents: CENTS, canCancel: true },
      foreign: { country: "GB", countryName: "United Kingdom", currency: "GBP", swift: "HRBRGB2L", rate: "0.790000", recipientAmountMinor: 79_00 },
    });
    expect(JSON.stringify(await stored(reference))).not.toContain(WORKS);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: CENTS, availableCents: 900_00 });

    await runThrough(reference, "cutoff");
    expect(await money(who.checking.id)).toEqual({ balanceCents: 900_00, holdsCents: 0, availableCents: 900_00 });
    expect(await clearing()).toEqual({ ach: -CENTS, outside: 0 });
    await runThrough(reference, "settled");
    expect(await clearing()).toEqual({ ach: 0, outside: -CENTS });
    await runThrough(reference, "returned");
    expect(await detailsOf(who, reference)).toMatchObject({ status: "posted", external: { finishedOn: expect.any(String) } });

    const [delivered] = await Notification.find({ kind: NotificationKind.TransferPosted }).lean();
    expect(delivered.title).toBe("International transfer delivered");
    const audits = await AuditLog.find({ action: /^transfer\.international\./ }).sort({ seq: 1 }).lean();
    expect(audits.map(({ action }) => action)).toEqual([AuditAction.InternationalTransferPending, AuditAction.InternationalTransferProcessing, AuditAction.InternationalTransferPosted]);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("returned by the bank abroad: the full amount comes back", async () => {
    const { transfer } = await send({ iban: CLOSED });
    await runThrough(transfer.reference, "returned");
    expect(await detailsOf(who, transfer.reference)).toMatchObject({ status: "returned", external: { returnCode: "R02" } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    const [alert] = await Notification.find({ kind: NotificationKind.TransferReturned }).lean();
    expect(alert.title).toBe("International transfer was returned");
    expect(alert.body).toContain("the account abroad is closed");
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("can be cancelled before it leaves", async () => {
    const { transfer } = await send();
    const answer = await cancel(who, transfer.reference);
    expect(answer.status).toBe(200);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_000_00, holdsCents: 0, availableCents: 1_000_00 });
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  });

  it("refuses what is wrong, and never repeats what was typed", async () => {
    for (const [field, more] of [
      ["country", { country: "US" }],
      ["bankName", { bankName: " " }],
      ["swift", { swift: "HRBRDE2L" }],
      ["recipientName", { recipientName: "" }],
      ["iban", { iban: "GB83WEST12345698765432" }],
      ["iban", { country: "DE", swift: "HRBRDE2L" }],
      ["amountCents", { amountCents: "100" }],
    ] as const) {
      const answer = await send(more);
      expect([answer.status, (answer.body.data as { field: string }[])[0].field], JSON.stringify(more)).toEqual([400, field]);
    }
    expect((await send({ amountCents: 5_000_01 })).status).toBe(422);
    expect((await send({ amountCents: 1_000_01 })).body.data).toMatchObject({ reason: "insufficient_funds" });
    expect((await send({ accountId: "nothing" })).status).toBe(404);
    expect((await send({}, null)).status).toBe(400);
    expect(await AuditLog.countDocuments({ action: AuditAction.InternationalTransferPending })).toBe(0);
  });

  it("the same key twice: sent once", async () => {
    const key = randomUUID();
    const [first, second] = [await send({}, key), await send({}, key)];
    expect(second.transfer.reference).toBe(first.transfer.reference);
    expect(await money(who.checking.id)).toMatchObject({ holdsCents: CENTS });
  });
});
