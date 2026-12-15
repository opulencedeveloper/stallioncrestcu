// Security alerts (Phase 1B). Other kinds arrive with the features that
// cause them; the full notification center is Phase 5.
export enum NotificationKind {
  NewDevice = "new_device",
  SignInLocked = "sign_in_locked",
  PasswordChanged = "password_changed",
  MfaEnabled = "mfa_enabled",
  MfaDisabled = "mfa_disabled",
  RecoveryCodeUsed = "recovery_code_used",
  RecoveryCodesReplaced = "recovery_codes_replaced",
  SessionReuse = "session_reuse",
}
