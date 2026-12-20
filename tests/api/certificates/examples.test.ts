import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountStatus, CertificateTermResult, GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import { InterestAccrual, InterestPosting } from "@/lib/server/interest/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { InterestPostingKind } from "@/lib/server/interest/enum";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { closeCertificate, closeQuote, openCertificate, runCertificateJobs, storedCertificate } from "../../support/certificates";
import { glBalance, goTo } from "../../support/external";
import { account, entriesOf, ledgerCheck } from "../../support/ledger";
import { createPayer } from "../../support/transfers";

const postingsOf = async (publicId: string) => {
  const { _id } = await storedCertificate(publicId);
  return InterestPosting.find({ accountId: _id }).sort({ month: 1, kind: 1 }).lean();
};

// Runs the jobs on the 1st of every month from `from` through `to`.
async function monthly(from: string, to: string) {
  for (let month = calendarDate.monthOf(from); month <= calendarDate.monthOf(to); month = calendarDate.nextMonth(month)) {
    await goTo(`${month}-01`, 3);
    await runCertificateJobs();
  }
}

describe("E15: a certificate opened, its interest and its payout at maturity (D60-D62)", () => {
  it("opens, pays each month at the locked rate, sends the notice, and pays out on 2028-01-31 field by field", async () => {
    await goTo("2027-01-31", 10);
    const payer = await createPayer("Avery", "Sample", { checking: 500_00, savings: 20_000_00 });
    const opened = await openCertificate(payer, 10_000_00, { action: "move", to: payer.checking.publicId });
    expect(opened.status).toBe(201);
    const id = opened.certificate!.id;
    const stored = await storedCertificate(id);
    expect(stored).toMatchObject({ type: "certificate", status: AccountStatus.Open, balanceCents: 10_000_00 });
    expect(stored.certificate).toMatchObject({
      slot: 1,
      term: 1,
      startedOn: "2027-01-31",
      maturesOn: "2028-01-31",
      rateBps: 350,
      apyBps: 356,
      startingBalanceCents: 10_000_00,
      choice: { action: "move" },
    });
    const journal = (await Journal.findOne({ type: JournalType.CertificateOpen }).lean())!;
    expect(journal.effectiveDate).toBe("2027-01-31");
    expect(journal.idempotencyKey).toBe(`certificate-open:${payer.id}:${opened.key}`);
    expect(journal.memo).toBe("Certificate opened");
    const entries = await LedgerEntry.find({ journalId: journal._id }).lean();
    expect(entries.map(({ accountId, side, amountCents }) => [String(accountId), side, amountCents]).sort()).toEqual(
      [[payer.savings.id, "debit", 10_000_00], [String(stored._id), "credit", 10_000_00]].sort(),
    );
    expect((await account(payer.savings.id)).balanceCents).toBe(10_000_00);
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificateOpened })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.CertificateOpened })).toBe(1);

    await monthly("2027-02-01", "2027-12-01");
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificateMaturing })).toBe(0);
    await monthly("2028-01-01", "2028-01-01");
    const postings = await postingsOf(id);
    expect(postings.map(({ month, paidCents }) => [month, paidCents])).toEqual([
      ["2027-01", 95],
      ["2027-02", 2_686],
      ["2027-03", 2_980],
      ["2027-04", 2_894],
      ["2027-05", 2_998],
      ["2027-06", 2_910],
      ["2027-07", 3_016],
      ["2027-08", 3_025],
      ["2027-09", 2_936],
      ["2027-10", 3_043],
      ["2027-11", 2_953],
      ["2027-12", 3_060],
    ]);
    expect(postings[0]).toMatchObject({ accruedMicros: 958_904, carryOutMicros: 8_904 });
    expect(postings[1]).toMatchObject({ accruedMicros: 26_851_860, carryOutMicros: 764 });
    expect(postings.at(-1)!.carryOutMicros).toBe(6_787);
    // The notice came 30 days before, on 2028-01-01, once, with an email.
    const notices = await Notification.find({ kind: NotificationKind.CertificateMaturing }).lean();
    expect(notices).toHaveLength(1);
    expect(notices[0].email).toBeTruthy();
    expect(notices[0].body).toContain("Monday, January 31, 2028");
    expect(await AuditLog.countDocuments({ action: AuditAction.CertificateNoticeSent })).toBe(1);

    // Maturity, Monday 2028-01-31.
    await goTo("2028-01-31", 3);
    await runCertificateJobs();
    const final = (await InterestPosting.findOne({ accountId: stored._id, kind: InterestPostingKind.Final }).lean())!;
    expect(final).toMatchObject({ month: "2028-01", term: 1, accruedMicros: 29_623_650, carryInMicros: 6_787, paidCents: 2_963, notPaidMicros: 437 });
    const finalJournal = (await Journal.findOne({ idempotencyKey: `interest-final:${stored._id}:1` }).lean())!;
    expect(finalJournal.effectiveDate).toBe("2028-01-31");
    const payout = (await Journal.findOne({ idempotencyKey: `certificate-maturity:${stored._id}:1` }).lean())!;
    expect(payout.type).toBe(JournalType.CertificatePayout);
    const payoutEntries = await LedgerEntry.find({ journalId: payout._id }).lean();
    expect(payoutEntries.map(({ accountId, side, amountCents }) => [String(accountId), side, amountCents]).sort()).toEqual(
      [[String(stored._id), "debit", 1_035_559], [payer.checking.id, "credit", 1_035_559]].sort(),
    );
    const closed = await storedCertificate(id);
    expect(closed).toMatchObject({ status: AccountStatus.Closed, balanceCents: 0 });
    expect(closed.certificate!.slot).toBeUndefined();
    expect(closed.certificate!.terms.at(-1)).toMatchObject({ term: 1, result: CertificateTermResult.PaidOut, endedOn: "2028-01-31" });
    expect((await account(payer.checking.id)).balanceCents).toBe(500_00 + 1_035_559);
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificatePaidOut })).toBe(1);
    // Again the same day, and the next month: nothing more for the closed certificate.
    await runCertificateJobs();
    await goTo("2028-02-01", 3);
    await runCertificateJobs();
    expect(await InterestPosting.countDocuments({ accountId: stored._id })).toBe(13);
    expect(await Journal.countDocuments({ type: JournalType.CertificatePayout })).toBe(1);
  });

  it("renews instead: no posting at renewal, term 2 from 2028-01-31 at that day's rate, the grace period ends 2028-02-09", async () => {
    await goTo("2027-01-31", 10);
    const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
    const { certificate } = await openCertificate(payer, 10_000_00, { action: "renew" });
    await monthly("2027-02-01", "2028-01-01");
    await goTo("2028-01-31", 3);
    const before = await Journal.countDocuments({});
    await runCertificateJobs();
    expect(await Journal.countDocuments({})).toBe(before);
    const renewed = await storedCertificate(certificate!.id);
    expect(renewed.status).toBe(AccountStatus.Open);
    expect(renewed.certificate).toMatchObject({ term: 2, startedOn: "2028-01-31", maturesOn: "2029-01-31", rateBps: 350, apyBps: 356, graceEndsOn: "2028-02-09", startingBalanceCents: renewed.balanceCents });
    expect(renewed.certificate!.terms[0]).toMatchObject({ term: 1, result: CertificateTermResult.Renewed, endedOn: "2028-01-31" });
    expect(renewed.certificate!.terms[1]).toMatchObject({ term: 2, startedOn: "2028-01-31", result: null, endedOn: null });
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificateRenewed })).toBe(1);
    // February 1: January's interest is paid as every month, the final January accruals too.
    await goTo("2028-02-01", 3);
    await runCertificateJobs();
    const january = await InterestPosting.findOne({ accountId: renewed._id, month: "2028-01" }).lean();
    expect(january!.paidCents).toBeGreaterThan(2_900);
  });

  // Phase 6A task 1a: a second rate in the table, set in this test only
  // (never in config), from 2027-12-15: 4.00%, APY 4.07% (4.00% compounded
  // monthly). The notice on 2028-01-01 and the renewal on 2028-01-31 both
  // fall after it; the first term's days stay at the rate it locked.
  it("renews at a different rate: the new term takes the rate of its first day, old accruals keep theirs, the notice names the new rate, ledger:verify accepts it", async () => {
    const original = config.certificates.rates;
    config.certificates.rates = [...original, { from: "2027-12-15", rateBps: 400, apyBps: 407 }];
    try {
      await goTo("2027-01-31", 10);
      const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
      const { certificate } = await openCertificate(payer, 10_000_00, { action: "renew" });
      const opened = await storedCertificate(certificate!.id);
      expect(opened.certificate).toMatchObject({ rateBps: 350, apyBps: 356 });

      await monthly("2027-02-01", "2028-01-01");
      // The notice on 2028-01-01 names the rate it would renew at that day.
      const notice = (await Notification.findOne({ kind: NotificationKind.CertificateMaturing }).lean())!;
      expect(notice.body).toContain("If it renewed today, the interest rate would be 4.00% (APY 4.07%).");

      await goTo("2028-01-31", 3);
      await runCertificateJobs();
      await goTo("2028-02-01", 3);
      await runCertificateJobs();
      await goTo("2028-03-01", 3);
      await runCertificateJobs();

      const renewed = await storedCertificate(certificate!.id);
      expect(renewed.certificate).toMatchObject({ term: 2, startedOn: "2028-01-31", maturesOn: "2029-01-31", rateBps: 400, apyBps: 407 });
      expect(renewed.certificate!.terms[0]).toMatchObject({ term: 1, rateBps: 350, apyBps: 356, result: CertificateTermResult.Renewed, endedOn: "2028-01-31" });
      expect(renewed.certificate!.terms[1]).toMatchObject({ term: 2, rateBps: 400, apyBps: 407, startedOn: "2028-01-31", result: null });
      const renewedNotice = (await Notification.findOne({ kind: NotificationKind.CertificateRenewed }).lean())!;
      expect(renewedNotice.body).toContain("renewed for 12 months at an interest rate of 4.00% (APY 4.07%)");

      // Every day of the first term, also those after 2027-12-15, at 350;
      // every day from 2028-01-31 at 400, from the balance of that day.
      const accruals = await InterestAccrual.find({ accountId: renewed._id }).sort({ date: 1 }).lean();
      const firstTerm = accruals.filter(({ date }) => date < "2028-01-31");
      const secondTerm = accruals.filter(({ date }) => date >= "2028-01-31");
      expect(firstTerm).toHaveLength(365);
      expect(new Set(firstTerm.map(({ rateBps }) => rateBps))).toEqual(new Set([350]));
      expect(firstTerm.find(({ date }) => date === "2027-12-20")!.rateBps).toBe(350);
      expect(secondTerm.map(({ date }) => date)).toEqual(["2028-01-31", ...Array.from({ length: 29 }, (_, i) => `2028-02-${String(i + 1).padStart(2, "0")}`)]);
      expect(new Set(secondTerm.map(({ rateBps }) => rateBps))).toEqual(new Set([400]));
      for (const accrual of secondTerm) {
        expect(accrual.accruedMicros).toBe(Math.floor((accrual.endOfDayCents * 400) / 366));
      }
      // February 2028's posting is all at the new rate.
      const february = (await InterestPosting.findOne({ accountId: renewed._id, month: "2028-02" }).lean())!;
      expect(february.accruedMicros).toBe(secondTerm.filter(({ date }) => date.startsWith("2028-02")).reduce((sum, { accruedMicros }) => sum + accruedMicros, 0));

      const report = await ledgerVerifier.run();
      expect(report.problems).toEqual([]);
    } finally {
      config.certificates.rates = original;
    }
    // Checked above with the second rate in place; the check after every
    // test would run once the table is back to one rate.
    ledgerCheck.skipNext = true;
  });

  it("renews when the chosen account is no longer open, and records why", async () => {
    await goTo("2027-01-31", 10);
    const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
    const { certificate } = await openCertificate(payer, 10_000_00, { action: "move", to: payer.checking.publicId });
    await monthly("2027-02-01", "2028-01-01");
    await Account.updateOne({ _id: payer.checking.id }, { $set: { status: AccountStatus.Closed } });
    await goTo("2028-01-31", 3);
    await runCertificateJobs();
    const renewed = await storedCertificate(certificate!.id);
    expect(renewed.certificate!.term).toBe(2);
    expect(renewed.certificate!.terms[0].note).toBe("The account chosen for the money is no longer open, so the certificate renewed.");
    await Account.updateOne({ _id: payer.checking.id }, { $set: { status: AccountStatus.Open } });
  });
});

describe("E16: a certificate closed early with the penalty (D62)", () => {
  it("opened 2027-03-15, closed 2027-06-10 into savings: $8.70 interest, $86.30 penalty, $9,997.37 paid", async () => {
    await goTo("2027-03-15", 10);
    const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
    const { certificate } = await openCertificate(payer, 10_000_00, { action: "renew" });
    const id = certificate!.id;
    await monthly("2027-04-01", "2027-06-01");
    expect((await postingsOf(id)).map(({ paidCents }) => paidCents)).toEqual([1_630, 2_881, 2_986]);
    const stored = await storedCertificate(id);
    expect(stored.balanceCents).toBe(1_007_497);
    expect((await postingsOf(id)).at(-1)!.carryOutMicros).toBe(5_477);

    await goTo("2027-06-10", 11);
    const quote = await closeQuote(payer, id);
    expect(quote.quote).toEqual({ interestCents: 870, penaltyCents: 8_630, payoutCents: 999_737, isInGrace: false, graceEndsOn: null, hasMatured: false });
    const savingsBefore = (await account(payer.savings.id)).balanceCents;
    const feeBefore = await glBalance(GlCode.FeeIncome);
    const closed = await closeCertificate(payer, id, payer.savings.publicId);
    expect(closed.status).toBe(200);
    const final = (await InterestPosting.findOne({ accountId: stored._id, kind: InterestPostingKind.Final }).lean())!;
    expect(final).toMatchObject({ accruedMicros: 8_694_837, carryInMicros: 5_477, paidCents: 870, notPaidMicros: 314 });
    const penalty = (await Journal.findOne({ idempotencyKey: `certificate-close:${stored._id}:1` }).lean())!;
    expect(penalty).toMatchObject({ type: JournalType.CertificatePenalty, memo: "Early withdrawal penalty", effectiveDate: "2027-06-10" });
    // FEE_INCOME is credit-normal: its balance falls as it is credited.
    expect(await glBalance(GlCode.FeeIncome)).toBe(feeBefore - 8_630);
    expect((await account(payer.savings.id)).balanceCents).toBe(savingsBefore + 999_737);
    const after = await storedCertificate(id);
    expect(after).toMatchObject({ status: AccountStatus.Closed, balanceCents: 0 });
    expect(after.certificate!.terms.at(-1)).toMatchObject({ result: CertificateTermResult.ClosedEarly, endedOn: "2027-06-10" });
    expect((await entriesOf(String(stored._id))).at(-1)!.amountCents).toBe(999_737);
    expect(await AuditLog.countDocuments({ action: AuditAction.CertificateClosedEarly })).toBe(1);
    expect(await Notification.countDocuments({ kind: NotificationKind.CertificateClosed })).toBe(1);
  });
});
