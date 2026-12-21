// Relative to /api/v1, which useHttp prepends.
export const CHECK_DEPOSIT_API = {
  LIST: "/check-deposits",
  SUBMIT: "/check-deposits",
  DETAIL: (id: string) => `/check-deposits/${encodeURIComponent(id)}`,
  // Making a check, and the ones that can still be deposited (D101).
  CHECKS: "/check-deposits/checks",
} as const;

// Matches config.checkDeposits: what the page can check before it sends.
export const CHECK_LIMITS = { perCheckCents: 5_000_00, perDayCents: 10_000_00 } as const;
