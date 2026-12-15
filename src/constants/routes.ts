export const ROUTES = {
  HOME: "/",
  ABOUT_DEMO: "/about-this-demo",
  SIGN_IN: "/sign-in",
  SIGN_UP: "/sign-up",
  VERIFY_EMAIL: "/verify-email",
  DEMO_INBOX: "/demo-inbox",
  // Where members land after signing in. Matches config.app.afterSignInPath.
  DASHBOARD: "/dashboard",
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
