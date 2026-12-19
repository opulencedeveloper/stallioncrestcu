import config from "../config";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";

// The 9-digit routing number prefixes the Federal Reserve gives out: 00 to
// 12, 21 to 32 (thrifts), 61 to 72 (electronic) and 80 (traveler's checks).
const VALID_PREFIXES = [
  [0, 12],
  [21, 32],
  [61, 72],
  [80, 80],
];

// The dates and amounts of a mobile check deposit (D63-D65), integer only.
class CheckDepositRules {
  // An approval on a business day before 5:00 PM New York time counts that
  // day; later, or on a weekend or Federal holiday, the next business day
  // (D64, owner 2026-12-19).
  public bankingDayOf(approvedAt: Date): string {
    const today = calendarDate.of(approvedAt);
    const cutoff = calendarDate.momentOf(today, config.checkDeposits.bankingDayCutoffHour);
    return businessCalendar.isBusinessDay(today) && approvedAt < cutoff ? today : businessCalendar.after(today);
  }

  // The first $275.00 (or all of it, when less) the next business day after
  // the banking day, the rest the second; the check is collected on the
  // second (D64, D65).
  public holdsOf(amountCents: number, bankingDay: string) {
    const firstCents = Math.min(amountCents, config.checkDeposits.firstReleaseCents);
    const firstReleaseOn = businessCalendar.after(bankingDay, 1);
    const secondReleaseOn = businessCalendar.after(bankingDay, 2);
    return { firstCents, firstReleaseOn, restCents: amountCents - firstCents, secondReleaseOn, collectsOn: secondReleaseOn };
  }

  // ABA: 3 × (d1 + d4 + d7) + 7 × (d2 + d5 + d8) + (d3 + d6 + d9) is a
  // multiple of 10.
  public hasValidChecksum(routingNumber: string): boolean {
    if (!/^\d{9}$/.test(routingNumber)) return false;
    const d = [...routingNumber].map(Number);
    return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
  }

  public hasValidPrefix(routingNumber: string): boolean {
    const prefix = Number(routingNumber.slice(0, 2));
    return VALID_PREFIXES.some(([from, to]) => prefix >= from && prefix <= to);
  }

  // Can never route anywhere: both rules fail (§2).
  public isFake(routingNumber: string): boolean {
    return /^\d{9}$/.test(routingNumber) && !this.hasValidChecksum(routingNumber) && !this.hasValidPrefix(routingNumber);
  }

  // The day's limit counts from the New York date of the submit.
  public leftToday(usedCents: number): number {
    return Math.max(0, config.checkDeposits.perDayCents - usedCents);
  }
}

export const checkDepositRules = new CheckDepositRules();
