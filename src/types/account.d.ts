import { ReactNode } from "react";
import { AccountStatus, AccountType, DisputeStatus, FeeResult, StaffHoldReason, TransactionDirection, TransactionType } from "@/utils/enum";

// Mirrors IAccountDto in src/lib/server/account/interface.ts.
export interface Account {
  id: string;
  type: AccountType;
  maskedNumber: string;
  status: AccountStatus;
  balanceCents: number;
  holdsCents: number;
  availableCents: number;
  interestRateBps: number | null;
  // Checking only; null on savings.
  overdraftProtection: boolean | null;
  openedOn: string;
  // Certificates only (D60): when it matures, or the day it closed.
  certificate: { maturesOn: string; closedOn: string | null } | null;
}

// Mirrors IInterestSummaryDto in src/lib/server/interest/interface.ts.
export interface InterestSummary {
  rateBps: number;
  apyBps: number;
  earnedThisMonthCents: number;
  paidThisYearCents: number;
  // Certificates: every interest posting since it opened (D60).
  paidSoFarCents: number;
}

// GET /accounts/[id]: savings also has its interest (D57).
export interface AccountDetails extends Account {
  interest: InterestSummary | null;
  // Staff holds, as the member sees them (D69). Mirrors IMemberStaffHoldDto.
  staffHolds: MemberStaffHold[];
}

export interface MemberStaffHold {
  amountCents: number;
  reason: StaffHoldReason;
  // "YYYY-MM-DD", or null: until it's released.
  releaseOn: string | null;
}

// Mirrors IStatementInterestDto.
export interface StatementInterest {
  earnedCents: number;
  paidOn: string | null;
  isPending: boolean;
}

// Mirrors IStatementFeeDto in src/lib/server/fee/interface.ts.
export interface StatementFee {
  result: FeeResult;
  feeCents: number;
  averageCents: number;
  decidedOn: string;
}

// Mirrors ITransactionDto in src/lib/server/transaction/interface.ts.
export interface Transaction {
  reference: string;
  type: TransactionType;
  memo: string;
  direction: TransactionDirection;
  amountCents: number;
  balanceAfterCents: number;
  effectiveDate: string;
  postedAt: string;
  // Phase 6B (D75, D76), on history pages: the reversal of this row's
  // journal, the journal it reverses, and the dispute of this entry.
  reversedBy?: string | null;
  reverses?: string | null;
  dispute?: { id: string; status: DisputeStatus } | null;
  // Member pages: "Dispute this transaction" is offered. Staff pages:
  // "Reverse transaction" is.
  disputable?: boolean;
  reversible?: boolean;
}

// Mirrors ITransactionPageDto.
export interface TransactionPage {
  transactions: Transaction[];
  nextCursor: number | null;
  matchCount: number;
  exportLimit: number;
  types: TransactionType[];
}

// Mirrors IStatementSummaryDto in src/lib/server/statement/interface.ts.
export interface StatementSummary {
  period: string;
  startDate: string;
  endDate: string;
  openingBalanceCents: number;
  creditsCents: number;
  debitsCents: number;
  closingBalanceCents: number;
}

// Mirrors IStatementDto.
export interface Statement extends StatementSummary {
  account: Pick<Account, "id" | "type" | "maskedNumber">;
  memberName: string;
  transactions: Transaction[];
  interest: StatementInterest | null;
  fee: StatementFee | null;
}

// A transaction on member home, which shows more than one account.
export interface RecentTransaction extends Transaction {
  accountName: string;
}

// The answer of GET /accounts. `today` is the credit union's date.
export interface AccountList {
  accounts: Account[];
  today: string;
}

export interface AccountsState {
  accounts: Account[] | null;
  today: string | null;
  // This tab only, never stored: a reload shows balances again.
  balancesHidden: boolean;
}

// The filters as the form holds them: text, with amounts in dollars.
export interface TransactionFilterForm {
  search: string;
  type: string;
  direction: string;
  from: string;
  to: string;
  min: string;
  max: string;
}

export interface AmountProps {
  cents: number;
  // "+" or "−" in front, and "Credit" or "Debit" for screen readers.
  direction?: TransactionDirection;
  hidden?: boolean;
}

export interface AccountCardProps {
  account: Account;
  balancesHidden: boolean;
}

export interface TransactionRowsProps {
  transactions: (Transaction | RecentTransaction)[];
  // What the rows are, for screen readers.
  label: string;
  hidden?: boolean;
  // Always a list, at every width (member home).
  listOnly?: boolean;
  // A statement: the table in print, with room for the footer line under it.
  printable?: boolean;
  // History pages (Phase 6B): "Reversed", "Reversal of …" and "Disputed"
  // with their links, and the row's own action.
  marks?: TransactionMarks;
}

export interface TransactionMarks {
  // Where a reference shows in this account's history (a search for it).
  referenceHref: (reference: string) => string;
  // A dispute's page; null when this viewer can't open it.
  disputeHref: ((id: string) => string) | null;
  // "Dispute this transaction" (member) or "Reverse transaction" (staff).
  action: ((row: Transaction) => ReactNode) | null;
}

export interface TransactionFiltersProps {
  // The address's query: the filters in use.
  query: string;
  types: TransactionType[];
  onApply: (query: string) => void;
}

export interface ExportLinkProps {
  accountId: string;
  query: string;
  matchCount: number;
  exportLimit: number;
}

export interface AccountIdProps {
  accountId: string;
}

export interface StatementPageProps extends AccountIdProps {
  period: string;
}

export interface LoadErrorProps {
  message: string;
  onRetry: () => void;
}

export interface EmptyStateProps {
  icon: ReactNode;
  text: string;
  action?: ReactNode;
  testId: string;
}

export interface TransactionsProps extends AccountIdProps {
  // Staff pages: the member's history through the staff address (D68).
  historyUrl?: string;
  canExport?: boolean;
  marks?: TransactionMarks;
}
