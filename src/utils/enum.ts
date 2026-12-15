// Mirrors MessageResponse in src/lib/server/utils/enum.ts.
export enum MessageResponse {
  Error = "error",
  Success = "success",
  VerifyEmail = "verify_email",
  MfaRequired = "mfa_required",
  MfaSetupRequired = "mfa_setup_required",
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
}
