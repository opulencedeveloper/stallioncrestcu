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
  // Phase 6B (D75, D76), on history pages only: the reversal of this row's
  // journal, the journal this one reverses, and the dispute of this entry
  // that counts.
  reversedBy?: string | null;
  reverses?: string | null;
  dispute?: { id: string; status: string } | null;
  // The member's own page: whether "Dispute" is offered (the quote says why
  // not). Staff pages: whether "Reverse transaction" is.
  disputable?: boolean;
  reversible?: boolean;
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
