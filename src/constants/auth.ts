import { ROUTES } from "@/constants/routes";
import { AuthRealm, ClientCookie } from "@/utils/enum";

// Relative to /api/v1, which useHttp prepends.
export const AUTH_API = {
  SIGN_UP: "/auth/sign-up",
  VERIFY_EMAIL: "/auth/verify-email",
  RESEND_CODE: "/auth/resend-code",
  SIGN_IN: "/auth/sign-in",
  SIGN_OUT: "/auth/sign-out",
  REFRESH: "/auth/refresh",
  MFA: "/auth/mfa",
  FORGOT_PASSWORD: "/auth/forgot-password",
  RESET_PASSWORD: "/auth/reset-password",
} as const;

export const STAFF_API = {
  SIGN_IN: "/staff/auth/sign-in",
  MFA: "/staff/auth/mfa",
  MFA_SETUP: "/staff/auth/mfa-setup",
  MFA_SETUP_CONFIRM: "/staff/auth/mfa-setup/confirm",
  REFRESH: "/staff/auth/refresh",
  SIGN_OUT: "/staff/auth/sign-out",
  ME: "/staff/me",
} as const;

// A signed-in member's Security page.
export const SECURITY_API = {
  MFA: "/mfa",
  MFA_SETUP: "/mfa/setup",
  MFA_CONFIRM: "/mfa/confirm",
  MFA_DISABLE: "/mfa/disable",
  MFA_RECOVERY_CODES: "/mfa/recovery-codes",
  SESSIONS: "/sessions",
  SESSIONS_REVOKE_OTHERS: "/sessions/revoke-others",
  ALERTS: "/notifications",
  ALERTS_READ: "/notifications/read",
} as const;

// Members and staff sign in separately, and one browser can hold both
// sessions (architecture.md §5.7). Each refreshes its own cookie under its
// own lock and goes back to its own sign-in page.
export const AUTH_REALMS = {
  [AuthRealm.Member]: {
    // Endpoints that answer 401 for their own reasons.
    AUTH_PREFIX: "/auth/",
    REFRESH_URL: AUTH_API.REFRESH,
    REFRESH_LOCK: "sc-refresh",
    MFA_URL: AUTH_API.MFA,
    SIGN_IN_PATH: ROUTES.SIGN_IN,
    HOME_PATH: ROUTES.DASHBOARD,
  },
  [AuthRealm.Staff]: {
    AUTH_PREFIX: "/staff/auth/",
    REFRESH_URL: STAFF_API.REFRESH,
    REFRESH_LOCK: "sc-staff-refresh",
    MFA_URL: STAFF_API.MFA,
    SIGN_IN_PATH: ROUTES.STAFF_SIGN_IN,
    HOME_PATH: ROUTES.STAFF_HOME,
  },
} as const;


export const MEMBER_API = {
  ME: "/members/me",
  DETAILS: "/members/me/details",
} as const;

export const AUTH_RULES = {
  PASSWORD_MIN_LENGTH: 12,
  PASSWORD_MAX_LENGTH: 128,
  // Matches config.demo.minAgeYears.
  MIN_AGE_YEARS: 18,
  CODE_LENGTH: 6,
  TOTP_PATTERN: /^\d{3}\s?\d{3}$/,
  // Matches config.mfa.recoveryCodes; the API ignores case and the dash.
  RECOVERY_CODE_PATTERN: /^[A-Z0-9]{5}[\s-]?[A-Z0-9]{5}$/,
  RESEND_COOLDOWN_SECONDS: 60,
  // Stricter than type="email" ("a@b"), so the UI only accepts what the API
  // accepts.
  EMAIL_PATTERN: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  // Fictional numbers only: 555-0100 to 555-0199.
  PHONE_PATTERN: /^\(?[2-9]\d{2}\)?[\s.-]?555[\s.-]?01\d{2}$/,
  ZIP_PATTERN: /^\d{5}$/,
} as const;

// Six empty inputs (CodeInput).
export const EMPTY_CODE: string[] = Array(AUTH_RULES.CODE_LENGTH).fill("");

export const AUTH_QUERY_KEYS = {
  REDIRECT_TO: "redirectTo",
  EMAIL: "email",
} as const;

export const CSRF = {
  HEADER: "X-CSRF-Token",
  // The cookie is "__Host-sc_csrf" over HTTPS and "sc_csrf" on
  // http://localhost (architecture.md §5.1).
  COOKIE_NAMES: [`__Host-${ClientCookie.Csrf}`, ClientCookie.Csrf],
} as const;

// sessionStorage key: the email a verification code was sent to, so the
// verify page can be reloaded. Not a secret, and never a token.
export const PENDING_EMAIL_KEY = "sc.pendingVerificationEmail";
export const EMAIL_NOT_SENT_KEY = "sc.verificationEmailNotSent";
// The same for a password reset requested in this tab.
export const RESET_EMAIL_KEY = "sc.passwordResetEmail";
// Set after a finished reset, so the sign-in page can say so once.
export const RESET_DONE_KEY = "sc.passwordResetDone";
