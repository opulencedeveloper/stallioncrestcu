export enum TransferKind {
  // Between a member's own accounts.
  Internal = "internal",
  // To another member.
  P2p = "p2p",
  // To and from the member's account at another bank (D50).
  ExternalOut = "external_out",
  ExternalIn = "external_in",
  // To a payee at an invented biller, from checking (D53).
  BillPay = "billpay",
  // To a recipient at an invented bank abroad (owner, 2026-12-25): the steps
  // of money sent to another bank.
  International = "international",
}

// The first two kinds are posted at once. The other two go through
// pending, processing and posted, and can end in the last three.
export enum TransferStatus {
  Pending = "pending",
  Processing = "processing",
  Posted = "posted",
  Returned = "returned",
  Cancelled = "cancelled",
  Failed = "failed",
}

// What a refused request was about, where that isn't one kind of transfer.
export enum TransferRequestType {
  External = "external",
  Cancel = "cancel",
  // Setting up, changing, skipping and cancelling a schedule (D54).
  Schedule = "schedule",
  // Phase 5B: opening and closing a certificate (D60, D62), and a check
  // deposit (D63).
  Certificate = "certificate",
  CertificateClose = "certificate_close",
  CheckDeposit = "check_deposit",
}

// Daily limits that aren't a kind of transfer (transfer_usage).
export enum UsageKind {
  // Mobile check deposits, counted at submit (D63).
  CheckDeposit = "check_deposit",
}

// Why a transfer was refused. In the audit log, and in the answer so the
// page can put the message next to the right field.
export enum TransferRefusal {
  InvalidKey = "invalid_idempotency_key",
  InvalidRequest = "invalid_request",
  KeyMismatch = "idempotency_mismatch",
  MemberNotActive = "member_not_active",
  // Phase 6A: locked by staff (D72); a schedule's date is skipped with it.
  MemberLocked = "member_locked",
  AccountNotFound = "account_not_found",
  AccountNotOpen = "account_not_open",
  SameAccount = "same_account",
  ConfirmationInvalid = "confirmation_invalid",
  RecipientUnavailable = "recipient_unavailable",
  OverTransferLimit = "over_transfer_limit",
  OverNewRecipientLimit = "over_new_recipient_limit",
  OverDailyLimit = "over_daily_limit",
  InsufficientFunds = "insufficient_funds",
  NotCancellable = "not_cancellable",
  // Bills are paid from checking only (D53).
  NotChecking = "not_checking",
  // Phase 5B: a certificate takes part in no other money movement (D60).
  CertificateNotAllowed = "certificate_not_allowed",
  UnderMinimum = "under_minimum",
  TooManyCertificates = "too_many_certificates",
  TermsNotAccepted = "terms_not_accepted",
  NotCertificate = "not_certificate",
  CertificateNotOpen = "certificate_not_open",
  ChoiceLocked = "choice_locked",
  // Check deposits (D63).
  CheckNotFound = "check_not_found",
  CheckUsed = "check_used",
}
