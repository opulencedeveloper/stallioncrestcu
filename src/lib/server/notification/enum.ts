// Everything the app tells a member (D55). Security alerts (Phase 1B),
// transfers with other banks (Phase 4A), bill payments and schedules
// (Phase 4B), and from Phase 5A money received, cards, interest and fees.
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
  // Phase 5A (D55).
  MoneyReceived = "money_received",
  TransferPosted = "transfer_posted",
  BillPaymentDelivered = "bill_payment_delivered",
  ScheduleFinished = "schedule_finished",
  CardFrozen = "card_frozen",
  CardUnfrozen = "card_unfrozen",
  CardLost = "card_lost",
  CardPinSet = "card_pin_set",
  CardPinChanged = "card_pin_changed",
  InterestPaid = "interest_paid",
  FeeCharged = "fee_charged",
}

// What a notification is about, for its link (D55).
export enum NotificationLinkType {
  Transfer = "transfer",
  Schedule = "schedule",
  Card = "card",
  Account = "account",
  // id: "<account public id>/<YYYY-MM>"
  Statement = "statement",
  Security = "security",
}

// Which list asks: the notification center, or the Security page's own.
export enum NotificationScope {
  All = "all",
  Security = "security",
}

// Where the email of an alert is (Phase 4B, task 1b).
export enum AlertEmailState {
  // Not sent yet: the next job run tries.
  Due = "due",
  Sent = "sent",
  // Three tries didn't send it. The alert stays in the list.
  GivenUp = "given_up",
}
