export enum TransferKind {
  // Between a member's own accounts.
  Internal = "internal",
  // To another member.
  P2p = "p2p",
}

// Later phases add the states of transfers that take time.
export enum TransferStatus {
  Posted = "posted",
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
}
