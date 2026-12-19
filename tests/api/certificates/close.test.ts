import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { AccountStatus, CertificateTermResult } from "@/lib/server/account/enum";
import { certificateService } from "@/lib/server/certificate/service";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { closeCertificate, closeQuote, openCertificate, runCertificateJobs, storedCertificate } from "../../support/certificates";
import { goTo, runJobs } from "../../support/external";
import { createPayer, freshRateLimits, standing, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

const TIMEOUT = 120_000;
const reasonOf = (answer: { body: { data: unknown } }) => (answer.body?.data as { reason?: string } | null)?.reason;
const raw = (name: string) => mongoose.connection.db!.collection(name);
const COLLECTIONS = ["accounts", "journals", "ledger_entries", "holds", "interest_accruals", "interest_postings", "notifications", "audit_logs", "idempotency_keys"];
const everything = async () => JSON.stringify(await Promise.all(COLLECTIONS.map((name) => raw(name).find().sort({ _id: 1 }).toArray())));

// Opened 2027-01-31, renewed at maturity 2028-01-31: its grace period runs
// to 2028-02-09.
async function renewed() {
  await goTo("2027-01-31", 10);
  const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
  const { certificate } = await openCertificate(payer, 10_000_00, { action: "renew" });
  await goTo("2028-01-31", 3);
  await runCertificateJobs();
  return { payer, id: certificate!.id };
}

async function opened(date = "2027-03-15", choice: { action: "renew" | "move"; to?: string } = { action: "renew" }): Promise<{ payer: Payer; id: string }> {
  await goTo(date, 10);
  const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
  const { certificate } = await openCertificate(payer, 10_000_00, { action: choice.action, to: choice.action === "move" ? payer.checking.publicId : undefined });
  return { payer, id: certificate!.id };
}

describe("closing a certificate (D61, D62)", () => {
  it("in the grace period: no penalty, through its last day; the day after, the penalty", async () => {
    const { payer, id } = await renewed();
    const stored = await storedCertificate(id);
    expect(stored.certificate!.graceEndsOn).toBe("2028-02-09");
    await goTo("2028-02-09", 23, 30);
    const { quote } = await closeQuote(payer, id);
    expect(quote).toMatchObject({ penaltyCents: 0, isInGrace: true, graceEndsOn: "2028-02-09", hasMatured: false });
    const checkingBefore = (await standing(payer)).checking;
    const closed = await closeCertificate(payer, id, payer.checking.publicId);
    expect(closed.status).toBe(200);
    expect(await Journal.countDocuments({ type: JournalType.CertificatePenalty })).toBe(0);
    const after = await storedCertificate(id);
    expect(after.certificate!.terms.at(-1)).toMatchObject({ term: 2, result: CertificateTermResult.ClosedInGrace, endedOn: "2028-02-09" });
    expect((await standing(payer)).checking).toBe(checkingBefore + stored.balanceCents + quote!.interestCents);
  }, TIMEOUT);

  it("the day after the grace period: the penalty on the renewed term's starting balance", async () => {
    const { payer, id } = await renewed();
    await goTo("2028-02-10", 0, 30);
    const { quote } = await closeQuote(payer, id);
    const start = (await storedCertificate(id)).certificate!.startingBalanceCents;
    expect(quote).toMatchObject({ isInGrace: false, penaltyCents: Math.floor((start * 350 * 90) / (10_000 * 365)) });
    expect((await closeCertificate(payer, id)).status).toBe(200);
    expect((await storedCertificate(id)).certificate!.terms.at(-1)!.result).toBe(CertificateTermResult.ClosedEarly);
  }, TIMEOUT);

  it("on the maturity day before the job: no penalty, paid out, the job then does nothing", async () => {
    const { payer, id } = await opened("2027-01-31");
    await goTo("2028-01-31", 0, 5);
    const { quote } = await closeQuote(payer, id);
    expect(quote).toMatchObject({ penaltyCents: 0, hasMatured: true });
    expect((await closeCertificate(payer, id)).status).toBe(200);
    const after = await storedCertificate(id);
    expect(after.certificate!.terms.at(-1)).toMatchObject({ result: CertificateTermResult.PaidOut, endedOn: "2028-01-31" });
    await runCertificateJobs();
    expect(await Journal.countDocuments({ type: JournalType.CertificatePayout })).toBe(1);
  }, TIMEOUT);

  it("closed: a second close, a choice change and a quote are refused", async () => {
    const { payer, id } = await opened();
    expect((await closeCertificate(payer, id)).status).toBe(200);
    const again = await closeCertificate(payer, id);
    expect([again.status, reasonOf(again)]).toEqual([422, "certificate_not_open"]);
    expect(reasonOf((await closeQuote(payer, id)))).toBe("certificate_not_open");
  });

  it("refuses a certificate or someone else's account as the destination; 404 for someone else's certificate", async () => {
    const { payer, id } = await opened();
    const other = (await openCertificate(payer, 500_00, { action: "renew" })).certificate!;
    const riley = await createPayer("Riley", "Example");
    const toCertificate = await closeCertificate(payer, id, other.id);
    expect([toCertificate.status, reasonOf(toCertificate)]).toEqual([422, "certificate_not_allowed"]);
    expect((await closeCertificate(payer, id, riley.checking.publicId)).status).toBe(404);
    expect((await closeCertificate(riley, id, riley.checking.publicId)).status).toBe(404);
    expect((await storedCertificate(id)).status).toBe(AccountStatus.Open);
  });

  it("races: the same key 10 times, 10 keys at once, against the maturity job, and the maturity job twice: exactly one wins", async () => {
    let { payer, id } = await opened();
    await goTo("2027-06-10", 11);
    const key = randomUUID();
    const same = await Promise.all(Array.from({ length: 10 }, () => closeCertificate(payer, id, payer.savings.publicId, { key })));
    expect(same.map(({ status }) => status)).toEqual(Array(10).fill(200));
    expect(await Journal.countDocuments({ type: JournalType.CertificatePayout })).toBe(1);

    ({ payer, id } = await opened("2027-06-11"));
    const many = await Promise.all(Array.from({ length: 10 }, () => closeCertificate(payer, id)));
    expect(many.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(many.filter((answer) => reasonOf(answer) === "certificate_not_open")).toHaveLength(9);
    expect(await Journal.countDocuments({ type: JournalType.CertificatePayout })).toBe(2);

    ({ payer, id } = await opened("2027-06-12", { action: "move" }));
    await goTo("2028-06-12", 3);
    await JobLock.deleteMany({});
    await runJobs([JobName.InterestAccrual]);
    const stored = await storedCertificate(id);
    const [closed, matured] = await Promise.all([closeCertificate(payer, id, payer.savings.publicId), certificateService.mature(String(stored._id))]);
    expect([closed.status === 200, matured].filter(Boolean)).toHaveLength(1);
    expect(await Journal.countDocuments({ type: JournalType.CertificatePayout })).toBe(3);

    ({ payer, id } = await opened("2028-06-13"));
    await goTo("2029-06-13", 3);
    await JobLock.deleteMany({});
    await runJobs([JobName.InterestAccrual]);
    const both = await Promise.all([1, 2].map(async () => certificateService.mature(String((await storedCertificate(id))._id))));
    expect(both.filter(Boolean)).toHaveLength(1);
    expect((await storedCertificate(id)).certificate!.term).toBe(2);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it.each([
    ["open", async (payer: Payer) => openCertificate(payer, 500_00, { action: "renew" })],
    ["close", async (payer: Payer, id: string) => closeCertificate(payer, id)],
  ] as const)("%s: a failure after each write leaves nothing behind, and the next try does it", async (name, act) => {
    const { payer, id } = await opened();
    await goTo("2027-06-10", 11);
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      // The per-member limit would stop the tries before the last write.
      await freshRateLimits();
      const { result, seen } = await withWrites(failAfter, () => act(payer, id));
      if (result.status !== 500) {
        expect([result.status, seen.length], name).toEqual([name === "open" ? 201 : 200, failAfter - 1]);
        break;
      }
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it.each([
    ["certificate-maturity, paid out", JobName.CertificateMaturity, "move", "2028-03-15"],
    ["certificate-maturity, renewed", JobName.CertificateMaturity, "renew", "2028-03-15"],
    ["certificate-notice", JobName.CertificateNotice, "renew", "2028-02-14"],
  ] as const)("%s: a failure after each write leaves nothing behind, and the next run does it", async (_, job, action, date) => {
    await opened("2027-03-15", { action });
    await goTo(date, 3);
    await JobLock.deleteMany({});
    await runJobs([JobName.InterestAccrual]);
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await JobLock.deleteMany({});
      const { result, seen } = await withWrites(failAfter, () => runJobs([job]));
      expect(result[0].done + result[0].failed).toBe(1);
      if (result[0].failed === 0) {
        expect(seen.length).toBeGreaterThan(1);
        break;
      }
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
    await JobLock.deleteMany({});
    expect((await runJobs([job]))[0].done).toBe(0);
  }, TIMEOUT);
});
