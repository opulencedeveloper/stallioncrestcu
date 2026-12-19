// Relative to /api/v1, which useHttp prepends.
export const CHECK_DEPOSIT_API = {
  LIST: "/check-deposits",
  SUBMIT: "/check-deposits",
  DETAIL: (id: string) => `/check-deposits/${encodeURIComponent(id)}`,
  UPLOAD: (side: string) => `/check-deposits/images?side=${encodeURIComponent(side)}`,
} as const;

// Plain addresses (an <img> or a download link): the full path.
export const sampleCheckHref = (side: string, amountCents: number) => `/api/v1/check-deposits/sample?side=${side}&amountCents=${amountCents}`;
export const checkImageHref = (id: string, side: string) => `/api/v1/check-deposits/${encodeURIComponent(id)}/images/${side}`;

// Matches config.checkDeposits: what the page can check before it sends.
export const CHECK_LIMITS = { maxImageBytes: 2 * 1024 * 1024, maxImageSide: 4000, perCheckCents: 5_000_00, perDayCents: 10_000_00 } as const;
