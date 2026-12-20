// Why money is held. Later phases use these.
export enum HoldReason {
  CheckDeposit = "check_deposit",
  AchPending = "ach_pending",
  // A bill payment until its cut-off (D53).
  BillpayPending = "billpay_pending",
  Staff = "staff",
  CardPending = "card_pending",
}

// Why staff placed a hold (D69). The member sees it in plain words.
export enum StaffHoldReason {
  SuspectedFraud = "suspected_fraud",
  LegalOrder = "legal_order",
  AccountReview = "account_review",
  DepositReview = "deposit_review",
  Other = "other",
}

// Why staff released one (D70).
export enum HoldReleaseReason {
  Resolved = "resolved",
  PlacedInError = "placed_in_error",
  FundsVerified = "funds_verified",
  Other = "other",
}

// Why a staff hold request was refused (D69, D70); in the audit record
// and the answer's data.code.
export enum StaffHoldRefusal {
  InvalidRequest = "invalid_request",
  InvalidKey = "invalid_key",
  KeyMismatch = "key_mismatch",
  AccountNotHoldable = "account_not_holdable",
  InsufficientFunds = "insufficient_funds",
  HoldNotReleasable = "hold_not_releasable",
  HoldNotActive = "hold_not_active",
}

export enum HoldStatus {
  Active = "active",
  Released = "released",
  // The money it kept was taken, in the same transaction (D50).
  Consumed = "consumed",
}
