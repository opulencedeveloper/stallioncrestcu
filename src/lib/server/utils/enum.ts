export enum MessageResponse {
  Error = "error",
  Success = "success",
  // Sign-in with the right password, but the email isn't verified yet.
  VerifyEmail = "verify_email",
  // Right password; the two-factor code comes next (/mfa).
  MfaRequired = "mfa_required",
  // Staff only: right password, but two-factor must be set up first.
  MfaSetupRequired = "mfa_setup_required",
  // The right code, but the membership can't be opened online (D96).
  NotOpened = "not_opened",
}

export enum LogLevel {
  Info = "info",
  Warn = "warn",
  Error = "error",
  Debug = "debug",
}

// Every JWT is signed with the same secret, so each kind carries its own
// audience: a member token can never be used as a staff token (D6).
export enum TokenAudience {
  MemberAccess = "member-access",
  StaffAccess = "staff-access",
  // Between the right password and the code: each opens its own step only
  // (architecture.md D28).
  MemberMfa = "member-mfa",
  StaffMfa = "staff-mfa",
  StaffMfaSetup = "staff-mfa-setup",
}

// Cookie names without their prefix (see auth.cookieName and
// architecture.md §5.1). Mirrored in src/constants/auth.ts for the CSRF
// cookie, which the client reads.
export enum CookieName {
  MemberAccess = "sc_at",
  MemberRefresh = "sc_rt",
  Csrf = "sc_csrf",
  Device = "sc_dev",
  // "1" while a member session may exist; lets the page guard hand off to
  // the client's silent refresh. Grants nothing by itself.
  SignedIn = "sc_signed_in",
  MemberMfa = "sc_mfa",
  StaffAccess = "sc_staff_at",
  StaffRefresh = "sc_staff_rt",
  StaffSignedIn = "sc_staff_signed_in",
  StaffMfa = "sc_staff_mfa",
  StaffMfaSetup = "sc_staff_setup",
}

// Where each cookie is sent. "__Host-" needs Path=/; the refresh cookie
// is "__Secure-" because it is scoped to the refresh route.
export enum CookiePrefix {
  Host = "__Host-",
  Secure = "__Secure-",
}

// Request limits (see config.security.rateLimits), one per action.
export enum RateLimitBucket {
  SignUp = "signUp",
  VerifyEmail = "verifyEmail",
  VerifyEmailAccount = "verifyEmailAccount",
  ResendCode = "resendCode",
  ResendCodeAccount = "resendCodeAccount",
  SignIn = "signIn",
  SignInAccount = "signInAccount",
  Refresh = "refresh",
  Me = "me",
  MemberDetails = "memberDetails",
  MemberDetailsAccount = "memberDetailsAccount",
  Mfa = "mfa",
  MfaAccount = "mfaAccount",
  ForgotPassword = "forgotPassword",
  ForgotPasswordAccount = "forgotPasswordAccount",
  ResetPassword = "resetPassword",
  ResetPasswordAccount = "resetPasswordAccount",
  MfaSettings = "mfaSettings",
  Sessions = "sessions",
  Notifications = "notifications",
  Accounts = "accounts",
  Transactions = "transactions",
  Statements = "statements",
  TransactionsExport = "transactionsExport",
  Transfers = "transfers",
  TransfersAccount = "transfersAccount",
  RecipientLookup = "recipientLookup",
  RecipientLookupAccount = "recipientLookupAccount",
  TransferHistory = "transferHistory",
  LinkedAccounts = "linkedAccounts",
  LinkedAccountChanges = "linkedAccountChanges",
  LinkedAccountChangesAccount = "linkedAccountChangesAccount",
  Payees = "payees",
  PayeeChanges = "payeeChanges",
  PayeeChangesAccount = "payeeChangesAccount",
  // Phase 5A (D56).
  Cards = "cards",
  CardChanges = "cardChanges",
  CardChangesAccount = "cardChangesAccount",
  CardPin = "cardPin",
  CardPinAccount = "cardPinAccount",
  Schedules = "schedules",
  ScheduleChanges = "scheduleChanges",
  ScheduleChangesAccount = "scheduleChangesAccount",
  Jobs = "jobs",
  AccountSettings = "accountSettings",
  AccountSettingsAccount = "accountSettingsAccount",
  StaffSignIn = "staffSignIn",
  StaffSignInAccount = "staffSignInAccount",
  StaffMfa = "staffMfa",
  StaffMfaAccount = "staffMfaAccount",
  StaffMfaSetup = "staffMfaSetup",
  StaffRefresh = "staffRefresh",
  StaffMe = "staffMe",
  // Phase 5B: certificates (D60) and check deposits (D63, D66).
  Certificates = "certificates",
  CertificateChanges = "certificateChanges",
  CertificateChangesAccount = "certificateChangesAccount",
  CheckDeposits = "checkDeposits",
  CheckCreate = "checkCreate",
  CheckCreateAccount = "checkCreateAccount",
  StaffCheckDeposits = "staffCheckDeposits",
  StaffCheckReview = "staffCheckReview",
  StaffCheckReviewAccount = "staffCheckReviewAccount",
  // Phase 6A (D67-D73): per address, then per staff member.
  StaffMemberSearch = "staffMemberSearch",
  StaffMemberSearchAccount = "staffMemberSearchAccount",
  StaffMemberRead = "staffMemberRead",
  StaffMemberReadAccount = "staffMemberReadAccount",
  StaffHolds = "staffHolds",
  StaffHoldsAccount = "staffHoldsAccount",
  StaffPastActivity = "staffPastActivity",
  StaffPastActivityAccount = "staffPastActivityAccount",
  StaffMemberAccess = "staffMemberAccess",
  StaffMemberAccessAccount = "staffMemberAccessAccount",
  // Phase 6B (D75-D78).
  StaffReversals = "staffReversals",
  StaffReversalsAccount = "staffReversalsAccount",
  StaffDisputes = "staffDisputes",
  StaffDisputesAccount = "staffDisputesAccount",
  StaffAudit = "staffAudit",
  StaffAuditAccount = "staffAuditAccount",
  Disputes = "disputes",
  DisputeChanges = "disputeChanges",
  DisputeChangesAccount = "disputeChangesAccount",
  // Phase 7C (D108).
  StaffCash = "staffCash",
  StaffCashAccount = "staffCashAccount",
}
