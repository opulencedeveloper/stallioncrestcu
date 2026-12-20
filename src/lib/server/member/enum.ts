export enum MemberStatus {
  PendingVerification = "pending_verification",
  Active = "active",
  Locked = "locked",
  Closed = "closed",
}

// Why staff locked a member's online banking (D71). Never shown to the
// member.
export enum MemberLockReason {
  SuspectedFraud = "suspected_fraud",
  MemberRequest = "member_request",
  AccountReview = "account_review",
  Other = "other",
}

// Why staff unlocked it (D71).
export enum MemberUnlockReason {
  Resolved = "resolved",
  MemberRequest = "member_request",
  LockedInError = "locked_in_error",
  Other = "other",
}

// Why staff signed a member out of every device (D73).
export enum MemberRevokeReason {
  SuspectedFraud = "suspected_fraud",
  MemberRequest = "member_request",
  AccountReview = "account_review",
  Other = "other",
}
