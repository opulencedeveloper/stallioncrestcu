// The staff side of reversals (D75). Kept with the staff screens: no
// member or public file names a staff address. Relative to /api/v1.
const request = (id: string) => `/staff/reversals/${encodeURIComponent(id)}`;

export const STAFF_REVERSAL_API = {
  QUOTE: (reference: string) => `/staff/reversals/quote?${new URLSearchParams({ reference })}`,
  REQUEST: "/staff/reversals",
  LIST: (view: string, cursor?: string | null) => `/staff/reversals?${new URLSearchParams({ view, ...(cursor && { cursor }) })}`,
  DETAIL: request,
  APPROVE: (id: string) => `${request(id)}/approve`,
  REJECT: (id: string) => `${request(id)}/reject`,
  CANCEL: (id: string) => `${request(id)}/cancel`,
} as const;

// The address's mark that a request was just sent: "posted" or "pending".
export const DONE_PARAM = "done";
