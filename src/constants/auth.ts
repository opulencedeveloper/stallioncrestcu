import { ClientCookie } from "@/utils/enum";

// Relative to /api/v1, which useHttp prepends.
export const AUTH_API = {
  SIGN_UP: "/auth/sign-up",
  VERIFY_EMAIL: "/auth/verify-email",
  RESEND_CODE: "/auth/resend-code",
  SIGN_IN: "/auth/sign-in",
  SIGN_OUT: "/auth/sign-out",
  REFRESH: "/auth/refresh",
} as const;

export const MEMBER_API = {
  ME: "/members/me",
} as const;

export const DEMO_INBOX_API = {
  LIST: "/demo-inbox",
} as const;

export const AUTH_RULES = {
  PASSWORD_MIN_LENGTH: 12,
  PASSWORD_MAX_LENGTH: 128,
  // Matches config.demo.minAgeYears.
  MIN_AGE_YEARS: 18,
  CODE_LENGTH: 6,
  RESEND_COOLDOWN_SECONDS: 60,
  // Stricter than type="email" ("a@b"), so the UI only accepts what the API
  // accepts.
  EMAIL_PATTERN: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  // Fictional numbers only: 555-0100 to 555-0199.
  PHONE_PATTERN: /^\(?[2-9]\d{2}\)?[\s.-]?555[\s.-]?01\d{2}$/,
  ZIP_PATTERN: /^\d{5}$/,
} as const;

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
