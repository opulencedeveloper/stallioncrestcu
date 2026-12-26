// Mirrors MessageResponse in src/lib/server/utils/enum.ts.
export enum MessageResponse {
  Error = "error",
  Success = "success",
  VerifyEmail = "verify_email",
  MfaRequired = "mfa_required",
  MfaSetupRequired = "mfa_setup_required",
  // The right code, but the membership can't be opened online (D96).
  NotOpened = "not_opened",
}

export enum AuthMode {
  SignIn = "sign-in",
  SignUp = "sign-up",
  VerifyEmail = "verify-email",
}

// Mirrors CookieName.Csrf in src/lib/server/utils/enum.ts (the only cookie
// the client reads).
export enum ClientCookie {
  Csrf = "sc_csrf",
}

// Which of the two separate sign-ins a request or form belongs to.
export enum AuthRealm {
  Member = "member",
  Staff = "staff",
}

// Mirrors StaffRole in src/lib/server/staff/enum.ts.
export enum StaffRole {
  Teller = "teller",
  Support = "support",
  ComplianceAdmin = "compliance_admin",
}

// Where the member is in the two-factor settings (Security page).
export enum MfaStep {
  Idle = "idle",
  TurnOn = "turn-on",
  Setup = "setup",
  SaveCodes = "save-codes",
  TurnOff = "turn-off",
  NewCodes = "new-codes",
}

// Mirrors the two member kinds of AccountType in src/lib/server/account/enum.ts.
export enum AccountType {
  Checking = "checking",
  Savings = "savings",
  // Phase 5B (D60).
  Certificate = "certificate",
}

// Mirrors CertificateAction in src/lib/server/account/enum.ts.
export enum CertificateAction {
  Renew = "renew",
  Move = "move",
}

// Mirrors CertificateTermResult in src/lib/server/account/enum.ts.
export enum CertificateTermResult {
  Renewed = "renewed",
  PaidOut = "paid_out",
  ClosedEarly = "closed_early",
  ClosedInGrace = "closed_in_grace",
}

// Mirrors AccountStatus in src/lib/server/account/enum.ts.
export enum AccountStatus {
  Open = "open",
  Frozen = "frozen",
  Closed = "closed",
}

// Mirrors TransactionDirection in src/lib/server/transaction/enum.ts.
export enum TransactionDirection {
  Credit = "credit",
  Debit = "debit",
}

// Mirrors TransferKind in src/lib/server/transfer/enum.ts.
export enum TransferKind {
  Internal = "internal",
  P2p = "p2p",
  ExternalOut = "external_out",
  ExternalIn = "external_in",
  BillPay = "billpay",
  // Abroad (owner, 2026-12-25).
  International = "international",
}

// What the Move money page offers. "external" is for both directions.
export enum MoveKind {
  Internal = "internal",
  P2p = "p2p",
  External = "external",
  BillPay = "billpay",
}

// When the money moves: now, once on a later date, or on a repeating
// schedule (D54).
export enum MoveWhen {
  Now = "now",
  Date = "date",
  Repeating = "repeating",
}

// Mirrors BillerCategory in src/lib/server/payee/enum.ts.
export enum BillerCategory {
  Electricity = "electricity",
  Water = "water",
  Phone = "phone",
  Internet = "internet",
  CreditCard = "credit_card",
  Insurance = "insurance",
  Rent = "rent",
}

// Mirror ScheduleFrequency, ScheduleEndType, ScheduleStatus,
// ScheduleDateResult and ScheduleSkipReason in
// src/lib/server/schedule/enum.ts.
export enum ScheduleFrequency {
  Once = "once",
  Weekly = "weekly",
  Biweekly = "biweekly",
  Monthly = "monthly",
}
export enum ScheduleEndType {
  Never = "never",
  Count = "count",
  Date = "date",
}
export enum ScheduleStatus {
  Active = "active",
  Finished = "finished",
  Cancelled = "cancelled",
}
export enum ScheduleDateResult {
  Made = "made",
  Skipped = "skipped",
}
export enum ScheduleSkipReason {
  InsufficientFunds = "insufficient_funds",
  OverLimit = "over_limit",
  AccountNotOpen = "account_not_open",
  RecipientUnavailable = "recipient_unavailable",
  LinkedAccountGone = "linked_account_gone",
  PayeeGone = "payee_gone",
  MemberNotActive = "member_not_active",
  MemberLocked = "member_locked",
  SkippedByMember = "skipped_by_member",
}

// Mirrors TransferStatus in src/lib/server/transfer/enum.ts.
export enum TransferStatus {
  Pending = "pending",
  Processing = "processing",
  Posted = "posted",
  Returned = "returned",
  Cancelled = "cancelled",
  Failed = "failed",
}

// Mirror ReturnCode, TransferFailure and TransferDelay in
// src/lib/server/external-transfer/enum.ts.
export enum ReturnCode {
  NotEnoughMoney = "R01",
  AccountClosed = "R02",
  NoAccount = "R03",
}
export enum TransferFailure {
  AccountNotOpen = "account_not_open",
  LinkedAccountGone = "linked_account_gone",
  PayeeGone = "payee_gone",
}
export enum TransferDelay {
  AfterCutoff = "after_cutoff",
  NotBusinessDay = "not_business_day",
}

// The steps of the Move money page.
export enum TransferStep {
  Choose = "choose",
  Details = "details",
  Review = "review",
  Done = "done",
}

// Mirrors JournalType in src/lib/server/ledger/enum.ts.
export enum TransactionType {
  OpeningDeposit = "opening_deposit",
  InternalTransfer = "internal_transfer",
  P2pTransfer = "p2p_transfer",
  OverdraftProtection = "overdraft_protection",
  Reversal = "reversal",
  AchOut = "ach_out",
  AchIn = "ach_in",
  AchSettlement = "ach_settlement",
  AchReturn = "ach_return",
  Billpay = "billpay",
  BillpaySettlement = "billpay_settlement",
  BillpayReturn = "billpay_return",
  Interest = "interest",
  Fee = "fee",
  CertificateOpen = "certificate_open",
  CertificatePenalty = "certificate_penalty",
  CertificatePayout = "certificate_payout",
  CheckDeposit = "check_deposit",
  CheckCollection = "check_collection",
  DisputeCredit = "dispute_credit",
  DisputeResolution = "dispute_resolution",
  DisputeReversal = "dispute_reversal",
  CashDeposit = "cash_deposit",
  CashWithdrawal = "cash_withdrawal",
  PastActivity = "past_activity",
}

// Mirrors CardStatus in src/lib/server/card/enum.ts.
export enum CardStatus {
  Active = "active",
  Frozen = "frozen",
  Lost = "lost",
}

// Mirrors NotificationLinkType in src/lib/server/notification/enum.ts.
export enum NotificationLinkType {
  Transfer = "transfer",
  Schedule = "schedule",
  Card = "card",
  Account = "account",
  Statement = "statement",
  Security = "security",
  CheckDeposit = "check_deposit",
  Dispute = "dispute",
}

// Mirrors FeeResult in src/lib/server/fee/enum.ts.
export enum FeeResult {
  Charged = "charged",
  BalanceMet = "balance_met",
  OpeningMonth = "opening_month",
  NotEnoughAvailable = "not_enough_available",
  AccountNotOpen = "account_not_open",
}

// Mirrors CheckDepositStatus in src/lib/server/check-deposit/enum.ts.
export enum CheckDepositStatus {
  Submitted = "submitted",
  InReview = "in_review",
  Approved = "approved",
  Rejected = "rejected",
}

// The two sides of a drawn check (D101).
export enum CheckSide {
  Front = "front",
  Back = "back",
}

// Mirrors CheckRejectReason.
export enum CheckRejectReason {
  AmountMismatch = "amount_mismatch",
  NotEndorsed = "not_endorsed",
  Duplicate = "duplicate",
  Other = "other",
}

// The steps of opening a certificate and of depositing a check.
export enum FlowStep {
  Details = "details",
  Review = "review",
  Done = "done",
}

// Mirrors MemberStatus in src/lib/server/member/enum.ts.
export enum MemberStatus {
  PendingVerification = "pending_verification",
  Active = "active",
  Locked = "locked",
  Closed = "closed",
}

// Mirrors HoldReason in src/lib/server/hold/enum.ts: what a hold is for.
export enum HoldKind {
  CheckDeposit = "check_deposit",
  AchPending = "ach_pending",
  BillpayPending = "billpay_pending",
  Staff = "staff",
  CardPending = "card_pending",
}

// Mirrors StaffHoldReason (D69).
export enum StaffHoldReason {
  SuspectedFraud = "suspected_fraud",
  LegalOrder = "legal_order",
  AccountReview = "account_review",
  DepositReview = "deposit_review",
  Other = "other",
}

// Mirrors HoldReleaseReason (D70).
export enum HoldReleaseReason {
  Resolved = "resolved",
  PlacedInError = "placed_in_error",
  FundsVerified = "funds_verified",
  Other = "other",
}

// Mirrors MemberLockReason, MemberUnlockReason and MemberRevokeReason
// (D71, D73).
export enum MemberLockReason {
  SuspectedFraud = "suspected_fraud",
  MemberRequest = "member_request",
  AccountReview = "account_review",
  Other = "other",
}

export enum MemberUnlockReason {
  Resolved = "resolved",
  MemberRequest = "member_request",
  LockedInError = "locked_in_error",
  Other = "other",
}

export enum MemberRevokeReason {
  SuspectedFraud = "suspected_fraud",
  MemberRequest = "member_request",
  AccountReview = "account_review",
  Other = "other",
}

// Mirrors MemberDeleteReason in src/lib/server/member/enum.ts.
export enum MemberDeleteReason {
  MemberRequest = "member_request",
  DuplicateMember = "duplicate_member",
  OpenedInError = "opened_in_error",
  SuspectedFraud = "suspected_fraud",
}

// Mirrors ReversalStatus in src/lib/server/reversal/enum.ts.
export enum ReversalStatus {
  Pending = "pending",
  Posted = "posted",
  Rejected = "rejected",
  Cancelled = "cancelled",
}

// Mirrors ReversalReason.
export enum ReversalReason {
  PostedInError = "posted_in_error",
  Duplicate = "duplicate",
  MemberRequest = "member_request",
  SuspectedFraud = "suspected_fraud",
  Other = "other",
}

// Mirrors ReversalRejectReason.
export enum ReversalRejectReason {
  NotJustified = "not_justified",
  WrongTransaction = "wrong_transaction",
  MemberContacted = "member_contacted",
  Other = "other",
}

// Mirrors ReversalView.
export enum ReversalView {
  Mine = "mine",
  Queue = "queue",
  All = "all",
}

// Cash at the counter (Phase 7C): these four mirror src/lib/server/cash/enum.ts.
export enum CashDirection {
  Deposit = "deposit",
  Withdrawal = "withdrawal",
}

export enum CashStatus {
  Pending = "pending",
  Posted = "posted",
  Rejected = "rejected",
  Cancelled = "cancelled",
}

export enum CashRejectReason {
  NotJustified = "not_justified",
  WrongAmount = "wrong_amount",
  MemberNotPresent = "member_not_present",
  Other = "other",
}

export enum CashView {
  Mine = "mine",
  Queue = "queue",
  All = "all",
}

// Mirrors DisputeStatus in src/lib/server/dispute/enum.ts.
export enum DisputeStatus {
  Submitted = "submitted",
  ProvisionalCredit = "provisional_credit",
  ResolvedMember = "resolved_member",
  ResolvedBank = "resolved_bank",
  Withdrawn = "withdrawn",
}

// Mirrors DisputeReason.
export enum DisputeReason {
  NotAuthorized = "not_authorized",
  WrongAmount = "wrong_amount",
  Duplicate = "duplicate",
  NotReceived = "not_received",
  Other = "other",
}

// Mirrors DisputeOutcome.
export enum DisputeOutcome {
  Member = "member",
  CreditUnion = "credit_union",
}

// Mirrors ProvisionalCreditReason.
export enum ProvisionalCreditReason {
  InvestigationOngoing = "investigation_ongoing",
  MemberHistory = "member_history",
  Other = "other",
}

// Mirrors ResolveForMemberReason.
export enum ResolveForMemberReason {
  ClaimConfirmed = "claim_confirmed",
  Goodwill = "goodwill",
  Other = "other",
}

// Mirrors ResolveForCreditUnionReason.
export enum ResolveForCreditUnionReason {
  TransactionAuthorized = "transaction_authorized",
  NoErrorFound = "no_error_found",
  InsufficientInformation = "insufficient_information",
  Other = "other",
}

// Mirrors DisputeAction.
export enum DisputeAction {
  Submitted = "submitted",
  Withdrawn = "withdrawn",
  ProvisionalCredit = "provisional_credit",
  ResolvedMember = "resolved_member",
  ResolvedBank = "resolved_bank",
}

// Mirrors AuditOutcome in src/lib/server/audit/enum.ts.
export enum AuditOutcome {
  Success = "success",
  Failure = "failure",
}

// Mirror the enums of src/lib/server/member/enum.ts (D95).
export enum Citizenship {
  UsCitizen = "us_citizen",
  PermanentResident = "permanent_resident",
  Neither = "neither",
}

export enum EmploymentStatus {
  Employed = "employed",
  SelfEmployed = "self_employed",
  Retired = "retired",
  Student = "student",
  NotWorking = "not_working",
}

export enum Eligibility {
  Community = "community",
  Family = "family",
  Association = "association",
}

// Mirrors LinkedAccountType in src/lib/server/linked-account/enum.ts.
export enum LinkedAccountType {
  Checking = "checking",
  Savings = "savings",
}

// Mirrors PastActivityDirection in src/lib/server/past-activity/enum.ts.
export enum PastActivityDirection {
  Credit = "credit",
  Debit = "debit",
}
