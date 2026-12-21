// A mobile check deposit's states (D63, D66). An in-review deposit whose
// claim ran out is back in the queue.
export enum CheckDepositStatus {
  Submitted = "submitted",
  InReview = "in_review",
  Approved = "approved",
  Rejected = "rejected",
}

// The fixed list a reviewer picks from (D66). The member sees the words,
// never the staff note.
export enum CheckRejectReason {
  AmountMismatch = "amount_mismatch",
  NotEndorsed = "not_endorsed",
  Duplicate = "duplicate",
  Other = "other",
}

// Why a reviewer's claim, approval or rejection was refused (D66). Audited.
export enum CheckDecisionRefusal {
  NotFound = "not_found",
  ClaimedByOther = "claimed_by_other",
  NotClaimed = "not_claimed",
  AlreadyDecided = "already_decided",
  AmountMismatch = "amount_mismatch",
  AccountNotOpen = "account_not_open",
  MemberNotActive = "member_not_active",
  OverCheckLimit = "over_check_limit",
  KeyMismatch = "idempotency_mismatch",
}
