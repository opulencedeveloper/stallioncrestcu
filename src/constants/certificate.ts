// Relative to /api/v1, which useHttp prepends.
export const CERTIFICATE_API = {
  OPEN: "/certificates",
  QUOTE: (amountCents?: number) => `/certificates/quote${amountCents ? `?amountCents=${amountCents}` : ""}`,
  DETAIL: (id: string) => `/certificates/${encodeURIComponent(id)}`,
  MATURITY: (id: string) => `/certificates/${encodeURIComponent(id)}/maturity`,
  CLOSE: (id: string) => `/certificates/${encodeURIComponent(id)}/close`,
  CLOSE_QUOTE: (id: string) => `/certificates/${encodeURIComponent(id)}/close-quote`,
} as const;

// Matches config.certificates: what the page can say before it asks.
export const CERTIFICATE_LIMITS = { minOpenCents: 500_00, maxOpenCents: 25_000_00 } as const;
