import { AccountStatus, AccountType, TransactionDirection, TransactionType } from "@/utils/enum";

export const accountNames: Record<AccountType, string> = {
  [AccountType.Checking]: "Checking",
  [AccountType.Savings]: "Savings",
};

export const statusNames: Record<AccountStatus, string> = {
  [AccountStatus.Open]: "Open",
  [AccountStatus.Frozen]: "Frozen",
  [AccountStatus.Closed]: "Closed",
};

// For the filter: one kind of transaction, both directions.
export const transactionTypeNames: Record<TransactionType, string> = {
  [TransactionType.OpeningDeposit]: "Opening deposit",
  [TransactionType.InternalTransfer]: "Transfer",
  [TransactionType.P2pTransfer]: "Transfer to or from a member",
  [TransactionType.OverdraftProtection]: "Overdraft protection",
  [TransactionType.Reversal]: "Reversal",
  [TransactionType.AchOut]: "Transfer to another bank",
  [TransactionType.AchIn]: "Transfer from another bank",
  // Never on a member's account.
  [TransactionType.AchSettlement]: "Settlement",
  [TransactionType.AchReturn]: "Returned transfer",
  [TransactionType.Billpay]: "Bill payment",
  // Never on a member's account.
  [TransactionType.BillpaySettlement]: "Settlement",
  [TransactionType.BillpayReturn]: "Returned bill payment",
};

// One transaction. The same words as the CSV file
// (src/lib/server/transaction/controller.ts; a test compares them).
export function transactionTypeName({ type, direction }: { type: TransactionType; direction: TransactionDirection }) {
  if (type !== TransactionType.P2pTransfer) return transactionTypeNames[type];
  return direction === TransactionDirection.Debit ? "Transfer to a member" : "Transfer from a member";
}

export const directionNames: Record<TransactionDirection, string> = {
  [TransactionDirection.Credit]: "Credit",
  [TransactionDirection.Debit]: "Debit",
};

export const accountsContent = {
  title: "Accounts",
  intro: "Your checking and savings accounts.",
  loading: "Loading your accounts",
  // Accounts open with the verified email, or at the next sign-in for
  // members who joined before there were any.
  empty: "You have no accounts yet. They open the next time you sign in.",
  available: "Available balance",
  current: "Current balance",
  interestRate: (rate: string) => `Interest rate ${rate}`,
  opened: (date: string) => `Opened ${date}`,
  onHold: "on hold",
  holdNote: "This money is in your current balance, but you can't use it until the hold ends.",
  hideBalances: "Hide balances",
  showBalances: "Show balances",
  balanceHidden: "Balance hidden",
  retry: "Try again",
  allAccounts: "All accounts",
  statements: "Statements",
  overdraftTitle: "Overdraft protection",
  overdraftBody:
    "When you send money to another member from this account and it doesn't have enough, exactly the missing amount moves from your savings first. There is no fee. If your savings can't cover it, nothing moves. It doesn't apply to transfers between your own accounts.",
  overdraftSwitch: "Use my savings when checking is short",
  overdraftOn: "Overdraft protection is on.",
  overdraftOff: "Overdraft protection is off.",
};

export const transactionsContent = {
  title: "Transactions",
  loading: "Loading transactions",
  loadingMore: "Loading…",
  showMore: "Show more",
  shown: (shown: number, total: number) => `Showing ${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${total === 1 ? "transaction" : "transactions"}`,
  none: "No transactions match.",
  noneYet: "No transactions yet.",
  columns: { date: "Date", description: "Description", type: "Type", amount: "Amount", balance: "Balance" },
  balanceAfter: "Balance",
  export: "Export CSV",
  exportChecking: "Preparing…",
  exportTooLong: (limit: number) => `An export holds up to ${limit.toLocaleString("en-US")} transactions and this list has more. Choose a shorter date range to export it.`,
  exportFailed: "The file could not be made. Wait a few minutes and try again, or choose a shorter date range.",
  filters: "Filters",
  filtersInUse: (count: number) => `Filters (${count} in use)`,
  search: "Description or reference",
  type: "Type",
  anyType: "Any type",
  direction: "Credit or debit",
  anyDirection: "Credit and debit",
  from: "From date",
  to: "To date",
  min: "Lowest amount",
  max: "Highest amount",
  amountError: "Enter an amount like 25 or 25.50",
  amountOrder: "The highest amount can't be below the lowest one",
  dateOrder: "The last date can't be before the first one",
  apply: "Apply filters",
  clear: "Clear filters",
};

export const statementsContent = {
  title: "Statements",
  intro: "One statement for every finished month.",
  loading: "Loading statements",
  loadingOne: "Loading the statement",
  empty: "No statements yet. The first one is ready when this month ends.",
  closing: "Closing balance",
  opening: "Opening balance",
  credits: "Credits",
  debits: "Debits",
  statementFor: (month: string) => `Statement for ${month}`,
  period: (from: string, to: string) => `${from} to ${to}`,
  account: "Account",
  member: "Member",
  dates: "Dates",
  summary: "Summary",
  transactions: "Transactions",
  noActivity: "No transactions this month.",
  print: "Print or save as PDF",
  all: "All statements",
};
