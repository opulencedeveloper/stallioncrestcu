export enum SessionSubjectType {
  Member = "member",
  Staff = "staff",
}

export enum SessionRevokedReason {
  SignOut = "sign_out",
  // Ended by the member from their list of sessions.
  RevokedByMember = "revoked_by_member",
  PasswordReset = "password_reset",
  RefreshReuse = "refresh_reuse",
  IdleTimeout = "idle_timeout",
  AbsoluteTimeout = "absolute_timeout",
  // Phase 6A: a staff lock (D71) and a staff revoke (D73).
  LockedByStaff = "locked_by_staff",
  RevokedByStaff = "revoked_by_staff",
}

// What presenting a refresh token led to.
export enum RefreshOutcome {
  Rotated = "rotated",
  // A token rotated moments ago (two tabs refreshing at once): refused
  // without revoking anything.
  Grace = "grace",
  // A rotated token presented again after the grace window: the family is
  // revoked.
  Reused = "reused",
  Expired = "expired",
  Invalid = "invalid",
}
