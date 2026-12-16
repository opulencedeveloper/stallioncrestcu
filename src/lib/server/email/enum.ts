export enum EmailTemplate {
  VerificationCode = "verification_code",
  // Someone started a sign-up with an email that already has a membership.
  ExistingMembership = "existing_membership",
  PasswordResetCode = "password_reset_code",
  // New device, lock, password changed, two-factor changes (D26), and
  // transfers with other banks that came back (D50).
  SecurityAlert = "security_alert",
}

// What happens to an email (D48).
export enum EmailTransport {
  // Printed in the terminal of the running server: the owner's laptop only.
  Terminal = "terminal",
  Resend = "resend",
  // The test and walkthrough databases: only stored, never sent or printed.
  Practice = "practice",
}

export enum EmailResult {
  Printed = "printed",
  Sent = "sent",
  NotSent = "not_sent",
  Kept = "kept",
}

// Why an email wasn't sent. Never more than this goes to a log.
export enum EmailFailure {
  // Written before the try; stays only if the server stopped in the middle.
  Unfinished = "unfinished",
  Settings = "settings",
  ReservedAddress = "reserved_address",
  DailyLimit = "daily_limit",
  Refused = "refused",
  RateLimited = "rate_limited",
  QuotaUsedUp = "quota_used_up",
  ServiceError = "service_error",
  NoAnswer = "no_answer",
  UnreadableAnswer = "unreadable_answer",
  // The walkthrough's own script made this one fail.
  Simulated = "simulated",
}
