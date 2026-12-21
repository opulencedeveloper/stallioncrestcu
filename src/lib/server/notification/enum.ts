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
  // Phase 5B: certificates (D60-D62) and check deposits (D63-D66).
  CertificateOpened = "certificate_opened",
  CertificateMaturing = "certificate_maturing",
  CertificateRenewed = "certificate_renewed",
  CertificatePaidOut = "certificate_paid_out",
  CertificateClosed = "certificate_closed",
  CheckDepositSubmitted = "check_deposit_submitted",
  CheckDepositApproved = "check_deposit_approved",
  CheckDepositRejected = "check_deposit_rejected",
  // Phase 6A: staff holds (D69, D70), locks (D71) and session revokes (D73).
  HoldPlaced = "hold_placed",
  HoldReleased = "hold_released",
  FundsAvailableEarly = "funds_available_early",
  AccessLocked = "access_locked",
  AccessUnlocked = "access_unlocked",
  SignedOutByStaff = "signed_out_by_staff",
  // Phase 6B: reversals (D75) and disputes (D76, D77).
  TransactionReversed = "transaction_reversed",
  DisputeReceived = "dispute_received",
  DisputeProvisionalCredit = "dispute_provisional_credit",
  DisputeResolvedForMember = "dispute_resolved_member",
  DisputeClosed = "dispute_closed",
  // Phase 7C: cash at the counter (D109).
  CashDeposit = "cash_deposit",
  CashWithdrawal = "cash_withdrawal",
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
  // Phase 5B: a check deposit, by its public id.
  CheckDeposit = "check_deposit",
  // Phase 6B: a dispute, by its public id.
  Dispute = "dispute",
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
