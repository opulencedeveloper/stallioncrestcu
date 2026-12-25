export enum EntrySide {
  Debit = "debit",
  Credit = "credit",
}

export enum Currency {
  Usd = "USD",
}

// Later phases add the kinds of journal they post.
export enum JournalType {
  OpeningDeposit = "opening_deposit",
  InternalTransfer = "internal_transfer",
  P2pTransfer = "p2p_transfer",
  OverdraftProtection = "overdraft_protection",
  Reversal = "reversal",
  // Phase 4A, the steps of a transfer with another bank (E4, E4b).
  AchOut = "ach_out",
  AchIn = "ach_in",
  AchSettlement = "ach_settlement",
  AchReturn = "ach_return",
  // Phase 4B, the steps of a bill payment (E11).
  Billpay = "billpay",
  BillpaySettlement = "billpay_settlement",
  BillpayReturn = "billpay_return",
  // Phase 5A: savings interest (D57) and the checking monthly fee (D58).
  Interest = "interest",
  Fee = "fee",
  // Phase 5B: share certificates (D60-D62) and check deposits (D63-D65).
  CertificateOpen = "certificate_open",
  CertificatePenalty = "certificate_penalty",
  CertificatePayout = "certificate_payout",
  CheckDeposit = "check_deposit",
  CheckCollection = "check_collection",
  // Phase 6B: a dispute's provisional credit, its resolution for the
  // member, and taking a provisional credit back (D77).
  DisputeCredit = "dispute_credit",
  DisputeResolution = "dispute_resolution",
  DisputeReversal = "dispute_reversal",
  // Phase 7C: cash at the counter (D105).
  CashDeposit = "cash_deposit",
  CashWithdrawal = "cash_withdrawal",
  // Past activity a Manager adds to a member's history (owner, 2026-12-25).
  PastActivity = "past_activity",
}

export enum LedgerErrorCode {
  // A posting that can never be right: not balanced, not whole cents...
  InvalidJournal = "invalid_journal",
  InvalidDate = "invalid_date",
  AccountNotFound = "account_not_found",
  AccountNotOpen = "account_not_open",
  InsufficientFunds = "insufficient_funds",
  IdempotencyMismatch = "idempotency_mismatch",
  JournalNotFound = "journal_not_found",
  AlreadyReversed = "already_reversed",
  // A job already read the end-of-day balance of this date (D59).
  DayClosed = "day_closed",
  // Someone else wrote first. ledgerService.transaction tries again.
  VersionConflict = "version_conflict",
}
