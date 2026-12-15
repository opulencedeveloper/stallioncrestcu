import { AccountDocument } from "../account/interface";
import { LedgerEntry } from "../ledger/entity";
import { EntrySide } from "../ledger/enum";
import { TransactionDirection } from "../transaction/enum";
import { transactionService } from "../transaction/service";
import { calendarDate } from "../utils/calendar-date";
import { StatementError } from "./error";
import { IStatementSummaryDto } from "./interface";

interface MonthTotals {
  _id: string;
  creditsCents: number;
  debitsCents: number;
  // The stored running balance after the month's last entry.
  lastBalanceCents: number;
}

// Statements are worked out from the append-only entries every time (D37).
class StatementService {
  // Every finished month since the account opened, oldest first, also the
  // ones where nothing happened. Each opens with the balance the one before
  // closed with, and each is checked against the stored running balance.
  public async list(account: AccountDocument): Promise<IStatementSummaryDto[]> {
    const months = calendarDate.finishedMonthsSince(account.openedOn);
    if (!months.length) return [];
    const totals = new Map((await this.monthTotals(account, calendarDate.lastDay(months[months.length - 1]))).map((month) => [month._id, month]));
    let openingBalanceCents = 0;
    const statements = months.map((period) => {
      const { creditsCents = 0, debitsCents = 0, lastBalanceCents = openingBalanceCents } = totals.get(period) ?? {};
      const closingBalanceCents = openingBalanceCents + creditsCents - debitsCents;
      if (closingBalanceCents !== lastBalanceCents) throw new StatementError(period);
      totals.delete(period);
      const statement = {
        period,
        startDate: calendarDate.firstDay(period),
        endDate: calendarDate.lastDay(period),
        openingBalanceCents,
        creditsCents,
        debitsCents,
        closingBalanceCents,
      };
      openingBalanceCents = closingBalanceCents;
      return statement;
    });
    // Entries from before the account opened would be on no statement.
    if (totals.size) throw new StatementError([...totals.keys()][0]);
    return statements;
  }

  // Null when the month isn't over, or is from before the account opened.
  public async get(account: AccountDocument, period: string) {
    const summary = (await this.list(account)).find((statement) => statement.period === period);
    if (!summary) return null;
    const rows = await transactionService.find(account, { from: summary.startDate, to: summary.endDate }, { oldestFirst: true });
    const transactions = rows.map((row) => row.dto);
    const closing = transactions.reduce((sum, row) => sum + (row.direction === TransactionDirection.Credit ? row.amountCents : -row.amountCents), summary.openingBalanceCents);
    if (closing !== summary.closingBalanceCents) throw new StatementError(period);
    return { ...summary, transactions };
  }

  private monthTotals(account: AccountDocument, until: string) {
    const sumOf = (side: EntrySide) => ({ $sum: { $cond: [{ $eq: ["$side", side] }, "$amountCents", 0] } });
    return LedgerEntry.aggregate<MonthTotals>([
      { $match: { accountId: account._id, effectiveDate: { $lte: until } } },
      { $sort: { accountVersion: 1 } },
      {
        $group: {
          _id: { $substrBytes: ["$effectiveDate", 0, 7] },
          creditsCents: sumOf(EntrySide.Credit),
          debitsCents: sumOf(EntrySide.Debit),
          lastBalanceCents: { $last: "$balanceAfterCents" },
        },
      },
    ]);
  }
}

export const statementService = new StatementService();
