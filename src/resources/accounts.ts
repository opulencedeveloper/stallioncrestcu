import { AccountStatus, AccountType, StaffHoldReason, TransactionDirection, TransactionType } from "@/utils/enum";
import { BRAND } from "@/constants/brand";

export const accountNames: Record<AccountType, string> = {
  [AccountType.Checking]: "Checking",
  [AccountType.Savings]: "Savings",
  [AccountType.Certificate]: "Certificate",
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
  [TransactionType.Interest]: "Interest",
  [TransactionType.Fee]: "Monthly service fee",
  [TransactionType.CertificateOpen]: "Certificate opened",
  [TransactionType.CertificatePenalty]: "Early withdrawal penalty",
  [TransactionType.CertificatePayout]: "Certificate paid out",
  [TransactionType.CheckDeposit]: "Mobile check deposit",
  // Never on a member's account.
  [TransactionType.CheckCollection]: "Check collected",
  // Phase 6B (D77).
  [TransactionType.DisputeCredit]: "Provisional credit",
  [TransactionType.DisputeResolution]: "Dispute credit",
  [TransactionType.DisputeReversal]: "Provisional credit taken back",
  // Phase 7C (D109).
  [TransactionType.CashDeposit]: "Cash deposit",
  [TransactionType.CashWithdrawal]: "Cash withdrawal",
  // Owner, 2026-12-25: past activity a Manager added.
  [TransactionType.PastActivity]: "Credit or debit",
};

// One transaction. The same words as the CSV file
// (src/lib/server/transaction/controller.ts; a test compares them).
export function transactionTypeName({ type, direction }: { type: TransactionType; direction: TransactionDirection }) {
  if (type === TransactionType.PastActivity) return direction === TransactionDirection.Debit ? "Debit" : "Credit";
  if (type !== TransactionType.P2pTransfer) return transactionTypeNames[type];
  return direction === TransactionDirection.Debit ? "Transfer to a member" : "Transfer from a member";
}

export const directionNames: Record<TransactionDirection, string> = {
  [TransactionDirection.Credit]: "Credit",
  [TransactionDirection.Debit]: "Debit",
};

export const accountsContent = {
  title: "Accounts",
  intro: "Your checking, savings and certificates.",
  loading: "Loading your accounts",
  // Accounts open with the verified email, or at the next sign-in for
  // members who joined before there were any.
  empty: "You have no accounts yet. They open the next time you sign in.",
  available: "Available balance",
  current: "Current balance",
  interestRate: (rate: string) => `Interest rate ${rate}`,
  // Savings (D57; design.md §11, Phase 5A).
  interestTitle: "Interest",
  interestRateLabel: "Interest rate",
  apyLabel: "Annual percentage yield (APY)",
  earnedThisMonth: "Interest earned this month, not yet paid",
  paidThisYear: "Interest paid this year",
  interestNote: "Interest is worked out on each day's ending balance and paid on the first day of the next month.",
  // Checking: its card (D56).
  cardTitle: "Debit card",
  cardLine: (masked: string, expiry: string) => `${masked} · Expires ${expiry}`,
  cardManage: "Manage card",
  cardWaiting: "Your debit card is issued the next time you sign in.",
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
  // Staff holds (D69; design.md §7, Phase 6A): never the note or who placed it.
  holdsTitle: "Holds",
  staffHold: (amount: string) => `${amount} · Held by ${BRAND.NAME}`,
  holdUntil: (date: string) => `Until ${date}`,
  holdUntilReleased: "Until it's released",
};

// A staff hold's reason as the member reads it (D69). Mirrors
// STAFF_HOLD_REASON_TEXT in src/lib/server/hold/constant.ts (a test
// compares them).
export const staffHoldReasonText: Record<StaffHoldReason, string> = {
  [StaffHoldReason.SuspectedFraud]: "Suspected fraud on the account.",
  [StaffHoldReason.LegalOrder]: "A legal order.",
  [StaffHoldReason.AccountReview]: "We're reviewing your account.",
  [StaffHoldReason.DepositReview]: "We're reviewing a deposit.",
  [StaffHoldReason.Other]: `Held by ${BRAND.NAME}.`,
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
  // Phase 6B (design.md): the marks of a history row.
  reversed: "Reversed",
  seeReversal: "See the reversal",
  reversalOf: (reference: string) => `Reversal of ${reference}`,
  disputed: "Disputed",
  seeDispute: "See the dispute",
  dispute: "Dispute this transaction",
  reverse: "Reverse transaction",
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
  // Savings (D57) and checking (D58).
  interestTitle: "Interest",
  interestPaid: (month: string, amount: string, date: string) => `Interest earned in ${month}: ${amount}, paid on ${date}.`,
  interestPending: (month: string, amount: string) => `Interest earned in ${month}: ${amount}, paid on the first day of the next month.`,
  interestNone: (month: string) => `Interest earned in ${month}: less than one cent so far, paid with a later month.`,
  feeTitle: "Monthly service fee",
  feeCharged: (amount: string, date: string, average: string) => `Monthly service fee: ${amount}, charged on ${date}. Average daily balance ${average}.`,
  feeBalanceMet: "No monthly service fee: the average daily balance was $500.00 or more.",
  feeOpeningMonth: "No monthly service fee for the month the account opened.",
  feeNotEnough: (date: string) => `No monthly service fee: less than $5.00 was available on ${date}.`,
  feeNotOpen: (date: string) => `No monthly service fee: the account wasn't open on ${date}.`,
};
