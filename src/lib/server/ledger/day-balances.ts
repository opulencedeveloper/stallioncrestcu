import mongoose, { ClientSession, Types } from "mongoose";
import { LedgerEntry } from "./entity";

// End-of-day ledger balances, read from the append-only entries (D57,
// D58). Entries in version order are also in date order (D36), so a day's
// end-of-day balance is the running balance after its last entry, or the
// one before it when nothing happened that day.
class DayBalances {
  // One day's balance; 0 before anything was posted.
  public async on(accountId: Types.ObjectId | string, date: string, session?: ClientSession): Promise<number> {
    const last = await LedgerEntry.findOne({ accountId, effectiveDate: mongoose.trusted({ $lte: date }) }, { balanceAfterCents: 1 }, { session }).sort({ accountVersion: -1 }).lean();
    return last?.balanceAfterCents ?? 0;
  }

  // Every day from `from` to `to`, both included, in order.
  public async between(accountId: Types.ObjectId | string, from: string, to: string, session?: ClientSession): Promise<{ date: string; balanceCents: number }[]> {
    let balanceCents = await this.on(accountId, this.dayBefore(from), session);
    const entries = await LedgerEntry.find({ accountId, effectiveDate: mongoose.trusted({ $gte: from, $lte: to }) }, { effectiveDate: 1, balanceAfterCents: 1 }, { session }).sort({ accountVersion: 1 }).lean();
    const lastOfDay = new Map(entries.map((entry) => [entry.effectiveDate, entry.balanceAfterCents]));
    const days: { date: string; balanceCents: number }[] = [];
    for (let date = from; date <= to; date = this.dayAfter(date)) {
      balanceCents = lastOfDay.get(date) ?? balanceCents;
      days.push({ date, balanceCents });
    }
    return days;
  }

  private dayBefore(date: string) {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  }

  private dayAfter(date: string) {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  }
}

export const dayBalances = new DayBalances();
