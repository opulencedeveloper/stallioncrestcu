// The member's disputes (D76). Relative to /api/v1, which useHttp prepends.
export const DISPUTE_API = {
  LIST: "/disputes",
  SUBMIT: "/disputes",
  DETAIL: (id: string) => `/disputes/${encodeURIComponent(id)}`,
  WITHDRAW: (id: string) => `/disputes/${encodeURIComponent(id)}/withdraw`,
  QUOTE: (accountId: string, reference: string) => `/disputes/quote?${new URLSearchParams({ accountId, reference })}`,
} as const;

// Matches config.disputes: the description's length.
export const DISPUTE_RULES = {
  MAX_DESCRIPTION_LENGTH: 500,
} as const;
