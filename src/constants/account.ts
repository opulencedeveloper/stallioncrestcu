// Relative to /api/v1, which useHttp prepends.
export const ACCOUNT_API = {
  LIST: "/accounts",
  DETAIL: (id: string) => `/accounts/${encodeURIComponent(id)}`,
  TRANSACTIONS: (id: string) => `/accounts/${encodeURIComponent(id)}/transactions`,
  STATEMENTS: (id: string) => `/accounts/${encodeURIComponent(id)}/statements`,
  STATEMENT: (id: string, period: string) => `/accounts/${encodeURIComponent(id)}/statements/${encodeURIComponent(period)}`,
  OVERDRAFT_PROTECTION: (id: string) => `/accounts/${encodeURIComponent(id)}/overdraft-protection`,
} as const;

// A plain link, not useHttp (CONVENTIONS.md §11): the full address.
export const exportHref = (id: string, query: string) => `/api/v1${ACCOUNT_API.TRANSACTIONS(id)}/export${query && `?${query}`}`;

// The filters an address can hold, named as the API names them.
export const TRANSACTION_FILTERS = ["search", "type", "direction", "from", "to", "minCents", "maxCents"] as const;
// Matches config.transactions.maxSearchLength.
export const MAX_SEARCH_LENGTH = 100;
// Added to the address when a download opened by hand was refused.
export const EXPORT_FAILED_PARAM = "exportFailed";

export const RECENT_TRANSACTIONS = 5;
