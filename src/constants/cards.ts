// Relative to /api/v1, which useHttp prepends.
export const CARD_API = {
  LIST: "/cards",
  DETAIL: (id: string) => `/cards/${encodeURIComponent(id)}`,
  FREEZE: (id: string) => `/cards/${encodeURIComponent(id)}/freeze`,
  UNFREEZE: (id: string) => `/cards/${encodeURIComponent(id)}/unfreeze`,
  REPORT_LOST: (id: string) => `/cards/${encodeURIComponent(id)}/report-lost`,
  PIN: (id: string) => `/cards/${encodeURIComponent(id)}/pin`,
} as const;

export const PIN_PATTERN = /^\d{4}$/;
