// Member disputes (D76) and their resolution by staff (D77).
export enum DisputeStatus {
  Submitted = "submitted",
  ProvisionalCredit = "provisional_credit",
  ResolvedMember = "resolved_member",
  ResolvedBank = "resolved_bank",
  Withdrawn = "withdrawn",
}

export enum DisputeReason {
  NotAuthorized = "not_authorized",
  WrongAmount = "wrong_amount",
  Duplicate = "duplicate",
  NotReceived = "not_received",
  Other = "other",
}

// How staff resolve one.
export enum DisputeOutcome {
  Member = "member",
  CreditUnion = "credit_union",
}

export enum ProvisionalCreditReason {
  InvestigationOngoing = "investigation_ongoing",
  MemberHistory = "member_history",
  Other = "other",
}

export enum ResolveForMemberReason {
  ClaimConfirmed = "claim_confirmed",
  Goodwill = "goodwill",
  Other = "other",
}

export enum ResolveForCreditUnionReason {
  TransactionAuthorized = "transaction_authorized",
  NoErrorFound = "no_error_found",
  InsufficientInformation = "insufficient_information",
  Other = "other",
}

// What happened to a dispute, in its history.
export enum DisputeAction {
  Submitted = "submitted",
  Withdrawn = "withdrawn",
  ProvisionalCredit = "provisional_credit",
  ResolvedMember = "resolved_member",
  ResolvedBank = "resolved_bank",
}

// Why a dispute action was refused; nothing changed. Audited.
export enum DisputeRefusal {
  NotFound = "not_found",
  NotDisputable = "not_disputable",
  NotYet = "not_yet",
  TooLate = "too_late",
  CameBack = "came_back",
  Reversed = "reversed",
  ReversalPending = "reversal_pending",
  AlreadyDisputed = "already_disputed",
  TooManyOpen = "too_many_open",
  AmountTooLarge = "amount_too_large",
  MemberNotActive = "member_not_active",
  AccountNotOpen = "account_not_open",
  NotSubmitted = "not_submitted",
  NotOpen = "not_open",
  AlreadyCredited = "already_credited",
  KeyMismatch = "key_mismatch",
  InvalidKey = "invalid_key",
  InvalidRequest = "invalid_request",
}
