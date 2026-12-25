import { NO_LIMIT_CENTS } from "@/constants/limits";
// Relative to /api/v1, which useHttp prepends.
export const CHECK_DEPOSIT_API = {
  LIST: "/check-deposits",
  SUBMIT: "/check-deposits",
  DETAIL: (id: string) => `/check-deposits/${encodeURIComponent(id)}`,
  // Making a check, and the ones that can still be deposited (D101).
  CHECKS: "/check-deposits/checks",
} as const;

// Matches config.checkDeposits: what the page can check before it sends.
// No limit (owner, 2026-12-25).
export const CHECK_LIMITS = { perCheckCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS } as const;
