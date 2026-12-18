// How another bank sends money back (the codes real ones use). Members see
// the reason in words, never the code.
export enum ReturnCode {
  NotEnoughMoney = "R01",
  AccountClosed = "R02",
  NoAccount = "R03",
}

// Why nothing was posted at the cut-off.
export enum TransferFailure {
  AccountNotOpen = "account_not_open",
  LinkedAccountGone = "linked_account_gone",
  PayeeGone = "payee_gone",
}

// Why a transfer starts on a later business day than the day it was sent.
export enum TransferDelay {
  AfterCutoff = "after_cutoff",
  NotBusinessDay = "not_business_day",
}
