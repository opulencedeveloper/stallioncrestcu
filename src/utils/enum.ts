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
