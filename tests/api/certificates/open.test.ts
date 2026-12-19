import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountStatus, AccountType } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { certificateOf, changeChoice, openCertificate, quote, storedCertificate } from "../../support/certificates";
import { goTo } from "../../support/external";
import { CookieJar } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { createPayer, protect, standing } from "../../support/transfers";

const TIMEOUT = 120_000;
const reasonOf = (answer: { body: { data: unknown } }) => (answer.body.data as { reason?: string; field?: string } | null)?.reason;
const fieldOf = (answer: { body: { data: unknown } }) => (answer.body.data as { field?: string } | null)?.field;
const tally = (answers: { status: number; body: { data: unknown } }[]) => {
  const counts: Record<string, number> = {};
  for (const answer of answers) {
    const name = answer.status < 300 ? String(answer.status) : (reasonOf(answer) ?? String(answer.status));
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
};
const openCount = (memberId: string) => Account.countDocuments({ memberId, type: AccountType.Certificate, status: AccountStatus.Open });

describe("opening a share certificate (ACC-002, D60)", () => {
  it("the quote: 3.50% and APY 3.56%, matures 12 months on, the penalty for the amount asked about", async () => {
    await goTo("2027-01-31", 10);
    const payer = await createPayer("Avery", "Sample");
    expect(await quote(payer, "?amountCents=1000000")).toEqual({
      rateBps: 350,
      apyBps: 356,
      termMonths: 12,
      startedOn: "2027-01-31",
      maturesOn: "2028-01-31",
      penaltyCents: 8_630,
      penaltyDays: 90,
      graceDays: 10,
      minOpenCents: 500_00,
      maxOpenCents: 25_000_00,
      openCount: 0,
      maxOpen: 5,
    });
    expect((await quote(payer)).penaltyCents).toBeNull();
  });

  it("opens from checking with move to savings, shows its page, and keeps the rate locked", async () => {
    const payer = await createPayer("Avery", "Sample", { checking: 2_000_00 });
    const opened = await openCertificate(payer, 1_500_00, { from: payer.checking.publicId, action: "move", to: payer.savings.publicId });
    expect(opened.status).toBe(201);
    expect(opened.certificate).toMatchObject({ status: "open", balanceCents: 1_500_00, rateBps: 350, apyBps: 356, startingBalanceCents: 1_500_00, isInGrace: false, canChangeChoice: true, choice: { action: "move" } });
    expect(opened.certificate!.choice.toAccount!.id).toBe(payer.savings.publicId);
    expect((await standing(payer)).checking).toBe(500_00);
    const page = await certificateOf(payer, opened.certificate!.id);
    expect(page.status).toBe(200);
    expect(page.certificate!.terms).toHaveLength(1);
  });

  it("refuses, moving nothing: under $500.00, over $25,000.00, more than is available, terms not ticked, a certificate as the source or the destination", async () => {
    const payer = await createPayer("Avery", "Sample", { checking: 30_000_00, savings: 600_00 });
    const { certificate } = await openCertificate(payer, 500_00, { from: payer.checking.publicId, action: "renew" });
    const before = await moneyState();
    const cases: [Parameters<typeof openCertificate>[2], unknown, number, string, string?][] = [
      [{ from: payer.checking.publicId }, 499_99, 422, "under_minimum", "amountCents"],
      [{ from: payer.checking.publicId }, 25_000_01, 422, "over_transfer_limit", "amountCents"],
      [{ from: payer.savings.publicId }, 600_01, 422, "insufficient_funds"],
      [{ from: payer.checking.publicId, termsAccepted: false }, 500_00, 422, "terms_not_accepted", "termsAccepted"],
      [{ from: certificate!.id }, 500_00, 422, "certificate_not_allowed", "fromAccountId"],
      [{ from: payer.checking.publicId, action: "move", to: certificate!.id }, 500_00, 422, "certificate_not_allowed", "toAccountId"],
      [{ from: payer.checking.publicId, action: "move", to: null }, 500_00, 400, "invalid_request", "toAccountId"],
      [{ from: payer.checking.publicId, action: "renew", to: payer.savings.publicId }, 500_00, 400, "invalid_request", "toAccountId"],
    ];
    for (const [options, amount, status, reason, field] of cases) {
      const answer = await openCertificate(payer, amount, options);
      expect([answer.status, reasonOf(answer)], reason).toEqual([status, reason]);
      if (field) expect(fieldOf(answer), reason).toBe(field);
    }
    expect(await moneyState()).toEqual({ ...before, audits: expect.any(Number) });
    expect(await AuditLog.countDocuments({ action: AuditAction.TransferRefused })).toBeGreaterThanOrEqual(cases.length);
  });

  it("uses the available balance only: never overdraft protection, never held money", async () => {
    const payer = await createPayer("Avery", "Sample", { checking: 400_00, savings: 5_000_00 });
    expect((await protect(payer)).status).toBe(200);
    const answer = await openCertificate(payer, 500_00, { from: payer.checking.publicId, action: "renew" });
    expect(reasonOf(answer)).toBe("insufficient_funds");
    expect(await standing(payer)).toMatchObject({ checking: 400_00, savings: 5_000_00 });
  });

  it("someone else's account is not found, and so is their certificate", async () => {
    const avery = await createPayer("Avery", "Sample", { savings: 2_000_00 });
    const riley = await createPayer("Riley", "Example", { savings: 2_000_00 });
    const { certificate } = await openCertificate(riley, 500_00, { action: "renew" });
    expect((await openCertificate(avery, 500_00, { from: riley.savings.publicId, action: "renew" })).status).toBe(404);
    expect((await openCertificate(avery, 500_00, { action: "move", to: riley.checking.publicId })).status).toBe(404);
    expect((await certificateOf(avery, certificate!.id)).status).toBe(404);
    expect((await changeChoice(avery, certificate!.id, { action: "renew" })).status).toBe(404);
    // A checking account's id isn't a certificate.
    expect((await certificateOf(avery, avery.checking.publicId!)).status).toBe(404);
  });

  it("signed out or with a staff token: 401 for the quote and the page", async () => {
    const payer = await createPayer("Avery", "Sample", { savings: 2_000_00 });
    const { certificate } = await openCertificate(payer, 500_00, { action: "renew" });
    const staff = await createSignedInStaff();
    for (const jar of [new CookieJar(), staff.jar]) {
      expect((await certificateOf({ ...payer, jar }, certificate!.id)).status).toBe(401);
      expect((await changeChoice({ ...payer, jar }, certificate!.id, { action: "renew" })).status).toBe(401);
    }
  });

  it("at most 5 open: the 6th is refused, and one closes to make room", async () => {
    const payer = await createPayer("Avery", "Sample", { savings: 10_000_00 });
    for (let i = 0; i < 5; i++) expect((await openCertificate(payer, 500_00, { action: "renew" })).status).toBe(201);
    const sixth = await openCertificate(payer, 500_00, { action: "renew" });
    expect([sixth.status, reasonOf(sixth)]).toEqual([422, "too_many_certificates"]);
    expect((await quote(payer)).openCount).toBe(5);
    const slots = (await Account.find({ memberId: payer.id, type: AccountType.Certificate }).lean()).map(({ certificate }) => certificate!.slot).sort();
    expect(slots).toEqual([1, 2, 3, 4, 5]);
  });

  it("the same key again: the first answer, one certificate; with other contents: refused; after 48 hours the certificate still knows its key", async () => {
    const payer = await createPayer("Avery", "Sample", { savings: 2_000_00 });
    const key = randomUUID();
    const first = await openCertificate(payer, 500_00, { action: "renew", key });
    const again = await openCertificate(payer, 500_00, { action: "renew", key });
    expect([again.status, again.certificate!.id]).toEqual([201, first.certificate!.id]);
    expect(reasonOf(await openCertificate(payer, 600_00, { action: "renew", key }))).toBe("idempotency_mismatch");
    await IdempotencyKey.deleteMany({});
    const late = await openCertificate(payer, 500_00, { action: "renew", key });
    expect([late.status, late.certificate!.id]).toEqual([201, first.certificate!.id]);
    expect(reasonOf(await openCertificate(payer, 600_00, { action: "renew", key }))).toBe("idempotency_mismatch");
    expect(await Journal.countDocuments({ type: JournalType.CertificateOpen })).toBe(1);
  });

  it("races: the same key 10 times at once makes one; 10 keys at once against the limit of 5 and against the balance", async () => {
    const payer = await createPayer("Avery", "Sample", { savings: 10_000_00 });
    const key = randomUUID();
    const same = await Promise.all(Array.from({ length: 10 }, () => openCertificate(payer, 500_00, { action: "renew", key })));
    expect(tally(same)).toEqual({ 201: 10 });
    expect(new Set(same.map(({ certificate }) => certificate!.id)).size).toBe(1);

    const many = await Promise.all(Array.from({ length: 10 }, () => openCertificate(payer, 500_00, { action: "renew" })));
    expect(tally(many)).toEqual({ 201: 4, too_many_certificates: 6 });
    expect(await openCount(payer.id)).toBe(5);

    const poor = await createPayer("Riley", "Example", { savings: 1_499_99 });
    const drained = await Promise.all(Array.from({ length: 10 }, () => openCertificate(poor, 500_00, { action: "renew" })));
    expect(tally(drained)).toEqual({ 201: 2, insufficient_funds: 8 });
    expect((await standing(poor)).savings).toBe(499_99);
  }, TIMEOUT);

  it("the maturity choice changes until the day before maturity, never to a certificate, and is locked on the day", async () => {
    await goTo("2027-01-31", 10);
    const payer = await createPayer("Avery", "Sample", { savings: 2_000_00 });
    const { certificate } = await openCertificate(payer, 500_00, { action: "renew" });
    const id = certificate!.id;
    const other = (await openCertificate(payer, 500_00, { action: "renew" })).certificate!;
    const moved = await changeChoice(payer, id, { action: "move", toAccountId: payer.checking.publicId });
    expect(moved.status).toBe(200);
    expect((await storedCertificate(id)).certificate!.choice.toAccountId!.toString()).toBe(payer.checking.id);
    expect(reasonOf(await changeChoice(payer, id, { action: "move", toAccountId: other.id }))).toBe("certificate_not_allowed");
    expect((await changeChoice(payer, id, { action: "move", toAccountId: payer.checking.publicId, extra: 1 })).status).toBe(400);
    expect(await AuditLog.countDocuments({ action: AuditAction.CertificateChoiceChanged })).toBe(1);
    await goTo("2028-01-30", 23, 59);
    expect((await changeChoice(payer, id, { action: "renew" })).status).toBe(200);
    await goTo("2028-01-31", 0, 1);
    const locked = await changeChoice(payer, id, { action: "move", toAccountId: payer.savings.publicId });
    expect([locked.status, reasonOf(locked)]).toEqual([422, "choice_locked"]);
  });
});
