// Who did something. Mirrors journals.initiator in architecture.md §3.
export enum AuditActorType {
  Member = "member",
  Staff = "staff",
  System = "system",
  Job = "job",
  // Someone not signed in (a failed sign-in, a sign-up being started).
  Anonymous = "anonymous",
}

export enum AuditTargetType {
  Member = "member",
  Session = "session",
}

export enum AuditOutcome {
  Success = "success",
  Failure = "failure",
}

// Every auditable action. Values are "<area>.<thing>.<event>".
export enum AuditAction {
  SignUpStarted = "auth.sign_up.started",
  SignUpRestarted = "auth.sign_up.restarted",
  SignUpExistingEmail = "auth.sign_up.existing_email",
  VerifyEmailSuccess = "auth.verify_email.success",
  VerifyEmailFailure = "auth.verify_email.failure",
  VerifyEmailCodeResent = "auth.verify_email.code_resent",
  SignInSuccess = "auth.sign_in.success",
  SignInFailure = "auth.sign_in.failure",
  SignInUnverified = "auth.sign_in.unverified",
  SignOut = "auth.sign_out",
  RefreshSuccess = "auth.refresh.success",
  RefreshFailure = "auth.refresh.failure",
  RefreshReuseDetected = "auth.refresh.reuse_detected",
  SessionExpired = "auth.session.expired",
  SeedMemberCreated = "seed.member.created",
}
