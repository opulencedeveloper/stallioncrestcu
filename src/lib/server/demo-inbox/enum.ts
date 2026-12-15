export enum EmailTemplate {
  VerificationCode = "verification_code",
  // Someone started a sign-up with an email that already has a membership.
  ExistingMembership = "existing_membership",
  PasswordResetCode = "password_reset_code",
  // New device, lock, password changed, two-factor changes (D26).
  SecurityAlert = "security_alert",
}

export enum EmailTransport {
  Log = "log",
}
