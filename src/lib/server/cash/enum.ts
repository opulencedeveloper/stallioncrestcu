// Cash deposits and withdrawals at the counter (Phase 7C, D104-D108).
export enum CashDirection {
  Deposit = "deposit",
  Withdrawal = "withdrawal",
}

export enum CashStatus {
  // At or over the threshold for the day: waits for a Manager who isn't the
  // requester. Holds nothing and never expires.
  Pending = "pending",
  Posted = "posted",
  Rejected = "rejected",
  // By the requester, while pending.
  Cancelled = "cancelled",
}

export enum CashRejectReason {
  NotJustified = "not_justified",
  WrongAmount = "wrong_amount",
  MemberNotPresent = "member_not_present",
  Other = "other",
}

// Which requests: a teller's own, the approval queue, or all (D110).
export enum CashView {
  Mine = "mine",
  Queue = "queue",
  All = "all",
}

// Why a cash action was refused; nothing changed. Audited.
export enum CashRefusal {
  NotFound = "not_found",
  AccountNotAllowed = "account_not_allowed",
  AccountNotOpen = "account_not_open",
  MemberNotActive = "member_not_active",
  MemberLocked = "member_locked",
  InsufficientFunds = "insufficient_funds",
  OverDailyLimit = "over_daily_limit",
  RequesterCannotApprove = "requester_cannot_approve",
  RequestNotPending = "request_not_pending",
  NotRequester = "not_requester",
  RoleChanged = "role_changed",
  ViewNotAllowed = "view_not_allowed",
  KeyMismatch = "key_mismatch",
  InvalidKey = "invalid_key",
  InvalidRequest = "invalid_request",
}
