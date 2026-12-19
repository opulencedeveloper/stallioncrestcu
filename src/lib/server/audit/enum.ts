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
  Staff = "staff",
  // Phase 2. By database id, never an account number.
  Account = "account",
  Journal = "journal",
  Hold = "hold",
  Transfer = "transfer",
  LinkedAccount = "linked_account",
  // Phase 4B.
  Payee = "payee",
  Schedule = "schedule",
  // Phase 5A.
  Card = "card",
  Notification = "notification",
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
  // Phase 1B. The staff sign-in events use the same names with a staff
  // actor or target.
  SignInMfaRequired = "auth.sign_in.mfa_required",
  SignInLocked = "auth.sign_in.locked",
  NewDevice = "auth.sign_in.new_device",
  MfaFailure = "auth.mfa.failure",
  MfaSetupStarted = "auth.mfa.setup_started",
  MfaEnabled = "auth.mfa.enabled",
  MfaDisabled = "auth.mfa.disabled",
  RecoveryCodeUsed = "auth.mfa.recovery_code_used",
  RecoveryCodesReplaced = "auth.mfa.recovery_codes_replaced",
  PasswordResetRequested = "auth.password_reset.requested",
  PasswordResetFailure = "auth.password_reset.failure",
  PasswordResetDone = "auth.password_reset.done",
  SessionRevoked = "auth.session.revoked",
  OtherSessionsRevoked = "auth.session.others_revoked",
  StaffMfaSetupRequired = "staff.sign_in.mfa_setup_required",
  StaffPermissionDenied = "staff.permission.denied",
  SeedStaffCreated = "seed.staff.created",
  SeedMemberCreated = "seed.member.created",
  SeedMemberLastNameCorrected = "seed.member.last_name_corrected",
  // Phase 2. Written in the same transaction as the money (D33).
  AccountsOpened = "account.opened",
  JournalPosted = "ledger.journal.posted",
  HoldPlaced = "hold.placed",
  HoldReleased = "hold.released",
  TransactionsExported = "account.transactions.exported",
  // Phase 3.
  TransferPosted = "transfer.posted",
  TransferRefused = "transfer.refused",
  OverdraftProtectionOn = "account.overdraft_protection.on",
  OverdraftProtectionOff = "account.overdraft_protection.off",
  // Phase 4A. One for every state of a transfer with another bank.
  HoldConsumed = "hold.consumed",
  ExternalTransferPending = "transfer.external.pending",
  ExternalTransferProcessing = "transfer.external.processing",
  ExternalTransferPosted = "transfer.external.posted",
  ExternalTransferReturned = "transfer.external.returned",
  ExternalTransferCancelled = "transfer.external.cancelled",
  ExternalTransferFailed = "transfer.external.failed",
  LinkedAccountAdded = "linked_account.added",
  LinkedAccountRenamed = "linked_account.renamed",
  LinkedAccountRemoved = "linked_account.removed",
  PayeeAdded = "payee.added",
  PayeeRenamed = "payee.renamed",
  PayeeRemoved = "payee.removed",
  BillPaymentPending = "transfer.billpay.pending",
  BillPaymentProcessing = "transfer.billpay.processing",
  BillPaymentPosted = "transfer.billpay.posted",
  BillPaymentReturned = "transfer.billpay.returned",
  BillPaymentCancelled = "transfer.billpay.cancelled",
  BillPaymentFailed = "transfer.billpay.failed",
  ScheduleCreated = "schedule.created",
  ScheduleChanged = "schedule.changed",
  ScheduleSkipped = "schedule.skipped",
  ScheduleCancelled = "schedule.cancelled",
  ScheduleFinished = "schedule.finished",
  ScheduleDateMade = "schedule.date.made",
  ScheduleDateSkipped = "schedule.date.skipped",
  // Phase 5A: cards (D56), fees (D58) and the seed's notification links (D55).
  CardIssued = "card.issued",
  CardFrozen = "card.frozen",
  CardUnfrozen = "card.unfrozen",
  CardReportedLost = "card.reported_lost",
  CardPinSet = "card.pin.set",
  CardPinChanged = "card.pin.changed",
  CardPinFailure = "card.pin.failure",
  FeeDecided = "fee.monthly.decided",
  NotificationLinked = "notification.linked",
}
