import { JournalType } from "../ledger/enum";
import { TransactionDirection } from "./enum";

// Dates are "YYYY-MM-DD" in New York, both ends included.
export interface ITransactionFilters {
  search?: string;
  type?: JournalType;
  direction?: TransactionDirection;
  from?: string;
  to?: string;
  minCents?: number;
  maxCents?: number;
}

export interface ITransactionQuery extends ITransactionFilters {
  // `nextCursor` of the page before.
  cursor?: number;
  limit: number;
}

// One row of an account's history. Nothing of the other side: no journal
// or entry ids, accounts, idempotency keys or initiators.
export interface ITransactionDto {
  reference: string;
  type: JournalType;
  // This side's own text, or the journal's where it has none (D41).
  memo: string;
  direction: TransactionDirection;
  amountCents: number;
  balanceAfterCents: number;
  effectiveDate: string;
  postedAt: string;
}

export interface ITransactionPageDto {
  transactions: ITransactionDto[];
  nextCursor: number | null;
  // All rows that match, not only this page.
  matchCount: number;
  // The export is refused above this many.
  exportLimit: number;
  // The kinds of transaction this account has, for the filter.
  types: JournalType[];
}
