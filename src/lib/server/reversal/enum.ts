// Reversals of posted journals by staff (D75).
export enum ReversalStatus {
  // At $1,000.00 and above: waits for a second approver. Never expires.
  Pending = "pending",
  Posted = "posted",
  Rejected = "rejected",
  // By the requester, while pending.
  Cancelled = "cancelled",
}

export enum ReversalReason {
  PostedInError = "posted_in_error",
  Duplicate = "duplicate",
  MemberRequest = "member_request",
  SuspectedFraud = "suspected_fraud",
  Other = "other",
}

export enum ReversalRejectReason {
  NotJustified = "not_justified",
  WrongTransaction = "wrong_transaction",
  MemberContacted = "member_contacted",
  Other = "other",
}

// Which list of requests: a teller's own, the approval queue, or all.
export enum ReversalView {
  Mine = "mine",
  Queue = "queue",
  All = "all",
}

// Why a reversal action was refused; nothing changed. Audited.
export enum ReversalRefusal {
  NotFound = "not_found",
  NotReversible = "not_reversible",
  AlreadyReversed = "already_reversed",
  ReversalPending = "reversal_pending",
  DisputeOpen = "dispute_open",
  DisputeResolved = "dispute_resolved",
  AccountNotOpen = "account_not_open",
  InsufficientFunds = "insufficient_funds",
  RequesterCannotApprove = "requester_cannot_approve",
  RequestNotPending = "request_not_pending",
  NotRequester = "not_requester",
  RoleChanged = "role_changed",
  ViewNotAllowed = "view_not_allowed",
  KeyMismatch = "key_mismatch",
  InvalidKey = "invalid_key",
  InvalidRequest = "invalid_request",
  // Phase 7C (D109): the staff member who asked for the cash.
  CashRequester = "cash_requester",
}
