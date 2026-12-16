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
}
