import config from "../config";
import { ICertificate, ICertificateTerm } from "../account/interface";
import { calendarDate } from "../utils/calendar-date";

// The arithmetic and the dates of a share certificate (D60-D62), integer
// only.
class CertificateRules {
  // The rate a term starting on this New York day locks: the last one that
  // started on or before it.
  public rateOn(date: string): { rateBps: number; apyBps: number } {
    const rates = [...config.certificates.rates].sort((a, b) => (a.from < b.from ? -1 : 1));
    const rate = rates.filter(({ from }) => from <= date).pop() ?? rates[0];
    return { rateBps: rate.rateBps, apyBps: rate.apyBps };
  }

  // The same day number 12 months later; when that month has no such day
  // (opened on Feb 29 or the 31st), its last day. Any day of the week.
  public maturityOf(startedOn: string, termMonths = config.certificates.termMonths): string {
    const [year, month, day] = startedOn.split("-").map(Number);
    const total = month - 1 + termMonths;
    const [toYear, toMonth] = [year + Math.floor(total / 12), (total % 12) + 1];
    const target = `${toYear}-${String(toMonth).padStart(2, "0")}`;
    const lastDay = calendarDate.daysInMonth(target);
    return `${target}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
  }

  // 90 days of interest on the term's starting balance at its locked rate,
  // rounded down (D62). BigInt, so no product can lose a digit.
  public penaltyCents(startingBalanceCents: number, rateBps: number): number {
    const { penaltyDays, penaltyDaysInYear } = config.certificates;
    return Number((BigInt(startingBalanceCents) * BigInt(rateBps) * BigInt(penaltyDays)) / (BigInt(10_000) * BigInt(penaltyDaysInYear)));
  }

  // A renewed term's first 10 calendar days, the first one included.
  public graceEndOf(startedOn: string): string {
    return calendarDate.addDays(startedOn, config.certificates.graceDays - 1);
  }

  public isInGrace(certificate: Pick<ICertificate, "graceEndsOn">, today: string): boolean {
    return certificate.graceEndsOn !== null && today <= certificate.graceEndsOn;
  }

  // The penalty a close today would take, at most what is there.
  public penaltyToday(certificate: ICertificate, today: string, balanceCents: number): number {
    if (this.isInGrace(certificate, today)) return 0;
    return Math.min(balanceCents, this.penaltyCents(certificate.startingBalanceCents, certificate.rateBps));
  }

  // The term a New York day belongs to: the last one started on or before
  // it. Accruals use its rate.
  public termOn(certificate: Pick<ICertificate, "terms">, date: string): ICertificateTerm | null {
    return [...certificate.terms].filter(({ startedOn }) => startedOn <= date).pop() ?? null;
  }

  // The day the 30-day notice is due.
  public noticeOn(maturesOn: string): string {
    return calendarDate.addDays(maturesOn, -config.certificates.noticeDays);
  }

  // The member's choice can change until the day before maturity.
  public canChangeChoice(certificate: Pick<ICertificate, "maturesOn">, today: string): boolean {
    return today < certificate.maturesOn;
  }

  // Regulation DD (12 CFR 1030, Appendix A): APY = 100 × ((1 + rate ÷ n)^n
  // − 1) for interest compounded n times a year, in basis points rounded to
  // the nearest one. Used by the unit test that checks config.
  public apyBpsOf(rateBps: number, compoundsPerYear = 12): number {
    const rate = rateBps / 10_000;
    return Math.round(((1 + rate / compoundsPerYear) ** compoundsPerYear - 1) * 10_000);
  }

  // Whole days from today to maturity, never below 0.
  public daysLeft(maturesOn: string, today: string): number {
    const [a, b] = [today, maturesOn].map((date) => {
      const [year, month, day] = date.split("-").map(Number);
      return Date.UTC(year, month - 1, day);
    });
    return Math.max(0, Math.round((b - a) / 86_400_000));
  }
}

export const certificateRules = new CertificateRules();
