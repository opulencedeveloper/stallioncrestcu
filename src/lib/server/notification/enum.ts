// Security alerts (Phase 1B) and transfers with other banks that didn't
// work (Phase 4A). The full notification center is Phase 5.
export enum NotificationKind {
  NewDevice = "new_device",
  SignInLocked = "sign_in_locked",
  PasswordChanged = "password_changed",
  MfaEnabled = "mfa_enabled",
  MfaDisabled = "mfa_disabled",
  RecoveryCodeUsed = "recovery_code_used",
  RecoveryCodesReplaced = "recovery_codes_replaced",
  SessionReuse = "session_reuse",
  TransferReturned = "transfer_returned",
  TransferFailed = "transfer_failed",
  // Phase 4B: bill payments (D53) and schedule dates that were skipped (D54).
  BillPaymentReturned = "bill_payment_returned",
  BillPaymentFailed = "bill_payment_failed",
  ScheduleSkipped = "schedule_skipped",
}

// Where the email of an alert about money is (Phase 4B, task 1b).
export enum AlertEmailState {
  // Not sent yet: the next job run tries.
  Due = "due",
  Sent = "sent",
  // Three tries didn't send it. The alert stays on the Security page.
  GivenUp = "given_up",
}
