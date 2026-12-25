// Past activity a Manager adds to a member's history (owner, 2026-12-25).
export enum PastActivityDirection {
  Credit = "credit",
  Debit = "debit",
}

// Why a request was refused; each is audited.
export enum PastActivityRefusal {
  InvalidRequest = "invalid_request",
  InvalidKey = "invalid_key",
  KeyMismatch = "key_mismatch",
  RoleChanged = "role_changed",
  AccountNotAllowed = "account_not_allowed",
  DateInFuture = "date_in_future",
  DateTooEarly = "date_too_early",
  InsufficientFunds = "insufficient_funds",
}
