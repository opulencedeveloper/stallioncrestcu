// The decision kept for each checking account and month (D58).
export enum FeeResult {
  Charged = "charged",
  // The average daily balance was $500.00 or more.
  BalanceMet = "balance_met",
  // No fee for the month the account opened.
  OpeningMonth = "opening_month",
  // Less than $5.00 available when it was due: nothing that month.
  NotEnoughAvailable = "not_enough_available",
  // Frozen or closed when it was due.
  AccountNotOpen = "account_not_open",
}
