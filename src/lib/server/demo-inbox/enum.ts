export enum EmailTemplate {
  VerificationCode = "verification_code",
  // Someone started a sign-up with an email that already has a membership.
  ExistingMembership = "existing_membership",
}

export enum EmailTransport {
  Log = "log",
}
