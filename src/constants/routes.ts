export const ROUTES = {
  HOME: "/",
  SIGN_IN: "/sign-in",
  SIGN_UP: "/sign-up",
  VERIFY_EMAIL: "/verify-email",
  INBOX: "/inbox",
  // Where members land after signing in. Matches config.app.afterSignInPath.
  DASHBOARD: "/dashboard",
  ACCOUNTS: "/accounts",
  ACCOUNT: (id: string) => `/accounts/${encodeURIComponent(id)}`,
  STATEMENTS: (id: string) => `/accounts/${encodeURIComponent(id)}/statements`,
  STATEMENT: (id: string, period: string) => `/accounts/${encodeURIComponent(id)}/statements/${encodeURIComponent(period)}`,
  MOVE_MONEY: "/move-money",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  MFA: "/mfa",
  SECURITY: "/security",
  // Match config.app.staff. Never linked from a public or member page.
  STAFF_HOME: "/staff",
  STAFF_SIGN_IN: "/staff/sign-in",
  STAFF_MFA: "/staff/mfa",
  STAFF_SETUP_MFA: "/staff/setup-mfa",
} as const;
