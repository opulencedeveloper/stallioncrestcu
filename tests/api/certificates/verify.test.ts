import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { closeCertificate, openCertificate, runCertificateJobs, storedCertificate } from "../../support/certificates";
import { goTo } from "../../support/external";
import { ledgerCheck } from "../../support/ledger";
import { createPayer } from "../../support/transfers";

const raw = (name: string) => mongoose.connection.db!.collection(name);
type Stored = Awaited<ReturnType<typeof storedCertificate>>;
let closed: Stored;
let open: Stored;
const nameOf = (account: Stored) => `Account ••••${account.accountNumber!.slice(-4)} (certificate)`;

// Opened 2027-03-15: one closed early on 2027-06-10 (E16), one still open.
beforeEach(async () => {
  await goTo("2027-03-15", 10);
  const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
  const first = (await openCertificate(payer, 10_000_00, { action: "renew" })).certificate!.id;
  const second = (await openCertificate(payer, 5_000_00, { action: "move" })).certificate!.id;
  for (const day of ["2027-04-01", "2027-05-01", "2027-06-01"]) {
    await goTo(day, 3);
    await runCertificateJobs();
  }
  await goTo("2027-06-10", 11);
  expect((await closeCertificate(payer, first)).status).toBe(200);
  closed = await storedCertificate(first);
  open = await storedCertificate(second);
});

const account = (which: () => Stored) => ({ _id: which()._id });

// Planted through the raw driver: the app has no way to do any of these.
const MISTAKES: Record<string, { plant: () => Promise<unknown>; says: () => string }> = {
  "a closed certificate marked open again": {
    plant: () => raw("accounts").updateOne(account(() => closed), { $set: { status: "open" } }),
    says: () => `${nameOf(closed)}: open, but the last term ended`,
  },
  "a closed certificate keeping its slot": {
    plant: () => raw("accounts").updateOne(account(() => closed), { $set: { "certificate.slot": 4 } }),
    says: () => `${nameOf(closed)}: closed but still holds slot 4`,
  },
  "a maturity date that isn't 12 months on": {
    plant: () => raw("accounts").updateOne(account(() => open), { $set: { "certificate.maturesOn": "2028-03-16", "certificate.terms.0.maturesOn": "2028-03-16" } }),
    says: () => `${nameOf(open)}, term 1: matures 2028-03-16, 12 months from 2027-03-15 is 2028-03-15`,
  },
  "a rate that isn't that day's": {
    plant: () => raw("accounts").updateOne(account(() => open), { $set: { "certificate.rateBps": 400, "certificate.terms.0.rateBps": 400 } }),
    says: () => `${nameOf(open)}, term 1: locked 400 bps (APY 356), that day's rate is 350 (APY 356)`,
  },
  "the current term not matching its record": {
    plant: () => raw("accounts").updateOne(account(() => open), { $set: { "certificate.startingBalanceCents": 1 } }),
    says: () => `${nameOf(open)}: the current term doesn't match its record`,
  },
  "a renewal that didn't come at maturity": {
    plant: () =>
      raw("accounts").updateOne(account(() => open), {
        $push: { "certificate.terms": { term: 2, startedOn: "2028-03-15", maturesOn: "2029-03-15", rateBps: 350, apyBps: 356, startingBalanceCents: 1, endedOn: null, result: null, note: null } },
      } as never),
    says: () => `${nameOf(open)}, term 2: follows a term that didn't renew at its maturity`,
  },
  "a penalty taken in a grace period": {
    plant: () => raw("accounts").updateOne(account(() => closed), { $set: { "certificate.graceEndsOn": "2027-06-20" } }),
    says: () => `${nameOf(closed)}: closed early on 2027-06-10, which isn't before maturity and outside a grace period`,
  },
  "a penalty for a term that started with less": {
    plant: () => raw("accounts").updateOne(account(() => closed), { $set: { "certificate.startingBalanceCents": 500_000, "certificate.terms.0.startingBalanceCents": 500_000 } }),
    says: () => `${nameOf(closed)}: a penalty of 8630 in 1 journal(s), expected 4315`,
  },
  "a certificate journal of another type": {
    plant: async () => {
      const entry = (await raw("ledger_entries").findOne({ accountId: closed._id, side: "debit" }, { sort: { accountVersion: -1 } }))!;
      return raw("journals").updateOne({ _id: entry.journalId }, { $set: { type: JournalType.InternalTransfer } });
    },
    says: () => `a internal_transfer debit on certificate ${nameOf(closed)}`,
  },
  "a final interest posting gone": {
    plant: () => raw("interest_postings").deleteOne({ accountId: closed._id, kind: "final" }),
    says: () => `${nameOf(closed)}: 0 final interest posting(s) while closed`,
  },
  "a final interest posting paid wrong": {
    plant: () => raw("interest_postings").updateOne({ accountId: closed._id, kind: "final" }, { $inc: { paidCents: 1 } }),
    says: () => `${nameOf(closed)}, interest for 2027-06: the final posting paid 871`,
  },
  "a day accrued after the close": {
    plant: async () => {
      const last = (await raw("interest_accruals").findOne({ accountId: closed._id }, { sort: { date: -1 } }))!;
      return raw("interest_accruals").insertOne({ ...last, _id: new mongoose.Types.ObjectId(), date: "2027-06-10" });
    },
    says: () => `${nameOf(closed)}, interest for 2027-06-10: accrued outside the certificate's terms`,
  },
  "more than 5 open for one member": {
    plant: async () => {
      const copy = (await raw("accounts").findOne({ _id: open._id }))!;
      const { slot, ...certificate } = copy.certificate as { slot: number };
      void slot;
      const copies = [1, 2, 3, 4, 5].map((n) => ({ ...copy, _id: new mongoose.Types.ObjectId(), publicId: `${copy.publicId}${n}`, accountNumber: `${copy.accountNumber}${n}`, certificate: { ...certificate, openKey: `copy-${n}` } }));
      return raw("accounts").insertMany(copies);
    },
    says: () => ": 6 open certificates",
  },
};

describe("ledger:verify for share certificates (ACC-002, D60-D62)", () => {
  it("finds nothing wrong after an early close and three monthly postings, and counts the certificates", async () => {
    const report = await ledgerVerifier.run();
    expect(report.problems).toEqual([]);
    expect(report.certificates).toBe(2);
  });

  it.each(Object.keys(MISTAKES))("catches %s", async (name) => {
    ledgerCheck.skipNext = true;
    await MISTAKES[name].plant();
    const { problems } = await ledgerVerifier.run();
    expect(problems.some((problem) => problem.includes(MISTAKES[name].says())), problems.join("\n")).toBe(true);
    expect(problems.join("\n")).not.toContain(open.accountNumber);
  });
});
