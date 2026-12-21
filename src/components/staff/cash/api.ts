// The staff side of cash at the counter (D104-D110). Kept with the staff
// screens: no member or public file names a staff address. Relative to
// /api/v1.
const request = (id: string) => `/staff/cash/${encodeURIComponent(id)}`;

export const STAFF_CASH_API = {
  QUOTE: (member: string) => `/staff/cash/quote?${new URLSearchParams({ member })}`,
  POST: "/staff/cash",
  LIST: (view: string, cursor?: string | null) => `/staff/cash?${new URLSearchParams({ view, ...(cursor && { cursor }) })}`,
  DETAIL: request,
  APPROVE: (id: string) => `${request(id)}/approve`,
  REJECT: (id: string) => `${request(id)}/reject`,
  CANCEL: (id: string) => `${request(id)}/cancel`,
} as const;
