import { describe, expect, it } from "vitest";
import { AccountStatus, CertificateTermResult } from "@/lib/server/account/enum";
import { InterestAccrual, InterestPosting } from "@/lib/server/interest/entity";
import { InterestPostingKind } from "@/lib/server/interest/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import Account from "@/lib/server/account/entity";
import { openCertificate, runCertificateJobs, storedCertificate } from "../../support/certificates";
import { goTo } from "../../support/external";
import { createPayer } from "../../support/transfers";

const TIMEOUT = 180_000;

// The jobs on the 1st of each month and on the given days, as the scheduler
// would run them.
async function runThrough(from: string, until: string, extraDays: string[] = []) {
  const days = new Set(extraDays);
  for (let month = calendarDate.nextMonth(calendarDate.monthOf(from)); `${month}-01` <= until; month = calendarDate.nextMonth(month)) days.add(`${month}-01`);
  for (const day of [...days].sort()) {
    if (day > until) continue;
    await goTo(day, 3);
    await runCertificateJobs();
  }
}

async function open(date: string, action: "renew" | "move") {
  await goTo(date, 10);
  const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
  const { certificate } = await openCertificate(payer, 10_000_00, { action });
  return (await storedCertificate(certificate!.id))._id;
}

describe("certificate dates with the jobs (D61)", () => {
  it("opened 2027-01-01, matures Saturday 2028-01-01 (New Year's Day, the 1st): paid out that day, December in the final posting", async () => {
    const id = await open("2027-01-01", "move");
    await runThrough("2027-01-01", "2028-01-01");
    const postings = await InterestPosting.find({ accountId: id }).sort({ month: 1 }).lean();
    expect(postings.at(-2)).toMatchObject({ month: "2027-11", kind: InterestPostingKind.Monthly });
    expect(postings.at(-1)).toMatchObject({ month: "2028-01", kind: InterestPostingKind.Final, term: 1 });
    // December's 31 days are in the final posting.
    const december = await InterestAccrual.find({ accountId: id, month: "2027-12" }).lean();
    expect(december).toHaveLength(31);
    expect(postings.at(-1)!.accruedMicros).toBe(december.reduce((sum, { accruedMicros }) => sum + accruedMicros, 0));
    const payout = (await Journal.findOne({ idempotencyKey: `certificate-maturity:${id}:1` }).lean())!;
    expect(payout.effectiveDate).toBe("2028-01-01");
  }, TIMEOUT);

  it("opened 2028-02-29, matures 2029-02-28, renews to 2030-02-28", async () => {
    const id = await open("2028-02-29", "renew");
    await runThrough("2028-02-29", "2029-03-01", ["2029-02-28"]);
    const account = (await Account.findById(id).lean())!;
    expect(account.certificate).toMatchObject({ term: 2, startedOn: "2029-02-28", maturesOn: "2030-02-28", graceEndsOn: "2029-03-09" });
    expect(account.certificate!.terms[0]).toMatchObject({ maturesOn: "2029-02-28", endedOn: "2029-02-28", result: CertificateTermResult.Renewed });
  }, TIMEOUT);

  it("opened 2027-12-31, matures Sunday 2028-12-31 through a 366-day year; renewed into 2029-12-31", async () => {
    const id = await open("2027-12-31", "renew");
    await runThrough("2027-12-31", "2029-01-01", ["2028-12-31"]);
    const accruals = (await InterestAccrual.find({ accountId: id }).lean()).filter(({ date }) => date >= "2028-01-01" && date <= "2028-12-30");
    expect(accruals).toHaveLength(365);
    expect(new Set(accruals.map(({ daysInYear }) => daysInYear))).toEqual(new Set([366]));
    const account = (await Account.findById(id).lean())!;
    expect(account.status).toBe(AccountStatus.Open);
    expect(account.certificate).toMatchObject({ term: 2, startedOn: "2028-12-31", maturesOn: "2029-12-31" });
  }, TIMEOUT);

  it("opened 2027-02-15 and renewed 2028-02-15: the new term earns through Feb 29 2028 at 366 days", async () => {
    const id = await open("2027-02-15", "renew");
    await runThrough("2027-02-15", "2028-03-01", ["2028-02-15"]);
    const leap = (await InterestAccrual.findOne({ accountId: id, date: "2028-02-29" }).lean())!;
    expect([leap.daysInYear, leap.rateBps]).toEqual([366, 350]);
    expect((await Account.findById(id).lean())!.certificate!.term).toBe(2);
  }, TIMEOUT);
});
