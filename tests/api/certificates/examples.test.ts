import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountStatus, CertificateTermResult, GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { InterestPosting } from "@/lib/server/interest/entity";
import { InterestPostingKind } from "@/lib/server/interest/enum";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { closeCertificate, closeQuote, openCertificate, runCertificateJobs, storedCertificate } from "../../support/certificates";
import { glBalance, goTo } from "../../support/external";
import { account, entriesOf } from "../../support/ledger";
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
