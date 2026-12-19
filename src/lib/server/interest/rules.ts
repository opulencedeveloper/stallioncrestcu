import config from "../config";
import { calendarDate } from "../utils/calendar-date";

// The arithmetic of savings interest (D57), integer only.
class InterestRules {
  // The rate that applies on a New York day: the last one that started on
  // or before it.
  public rateOn(date: string): { rateBps: number; apyBps: number } {
    const rates = [...config.interest.savingsRates].sort((a, b) => (a.from < b.from ? -1 : 1));
    const rate = rates.filter(({ from }) => from <= date).pop() ?? rates[0];
    return { rateBps: rate.rateBps, apyBps: rate.apyBps };
  }

  // floor(balance in cents × rate in basis points ÷ days in that year), in
  // millionths of a dollar. Only positive balances earn. BigInt, so no
  // product can lose a digit.
  public accrual(balanceCents: number, rateBps: number, daysInYear: number): number {
    if (balanceCents <= 0) return 0;
    return Number((BigInt(balanceCents) * BigInt(rateBps)) / BigInt(daysInYear));
  }

  public accrualOn(balanceCents: number, date: string) {
    const { rateBps } = this.rateOn(date);
    const daysInYear = calendarDate.daysInYear(date);
    return { rateBps, daysInYear, accruedMicros: this.accrual(balanceCents, rateBps, daysInYear) };
  }

  // Whole cents paid, rounded down; the rest is carried (never lost or
  // invented).
  public pay(accruedMicros: number, carryInMicros: number) {
    const total = accruedMicros + carryInMicros;
    return { paidCents: Math.floor(total / config.interest.microsPerCent), carryOutMicros: total % config.interest.microsPerCent };
  }
}

export const interestRules = new InterestRules();
