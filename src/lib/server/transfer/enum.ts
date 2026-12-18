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
}

// Why a transfer was refused. In the audit log, and in the answer so the
// page can put the message next to the right field.
export enum TransferRefusal {
  InvalidKey = "invalid_idempotency_key",
  InvalidRequest = "invalid_request",
  KeyMismatch = "idempotency_mismatch",
  MemberNotActive = "member_not_active",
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
}
