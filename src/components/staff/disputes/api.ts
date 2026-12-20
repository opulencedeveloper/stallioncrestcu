// The staff side of disputes (D77). Relative to /api/v1.
const dispute = (id: string) => `/staff/disputes/${encodeURIComponent(id)}`;

export const STAFF_DISPUTE_API = {
  QUEUE: (cursor?: string | null) => `/staff/disputes${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`,
  DETAIL: dispute,
  CREDIT: (id: string) => `${dispute(id)}/provisional-credit`,
  RESOLVE: (id: string) => `${dispute(id)}/resolve`,
} as const;
