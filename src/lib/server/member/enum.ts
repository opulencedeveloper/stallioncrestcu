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

// Why a Manager deleted a member (owner, 2026-12-26).
export enum MemberDeleteReason {
  MemberRequest = "member_request",
  DuplicateMember = "duplicate_member",
  OpenedInError = "opened_in_error",
  SuspectedFraud = "suspected_fraud",
}

// The membership application (D95). Mirrored in src/utils/enum.ts.
export enum Citizenship {
  UsCitizen = "us_citizen",
  PermanentResident = "permanent_resident",
  Neither = "neither",
}

export enum EmploymentStatus {
  Employed = "employed",
  SelfEmployed = "self_employed",
  Retired = "retired",
  Student = "student",
  NotWorking = "not_working",
}

// Why someone can join.
export enum Eligibility {
  Community = "community",
  Family = "family",
  Association = "association",
}

// Why an application was declined (D96), or details weren't taken (D98).
// Only for the audit record: the person sees the same words for each.
export enum IdentityRefusal {
  // From before Phase 7B: it holds no number.
  DetailsMissing = "details_missing",
  IdentityCheck = "identity_check",
  NumberInUse = "number_in_use",
}
