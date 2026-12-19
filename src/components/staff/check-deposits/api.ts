// The staff side of check deposits (D66). Kept with the staff screens: no
// member or public file names a staff address.

// Relative to /api/v1, which useHttp prepends.
export const STAFF_CHECK_API = {
  QUEUE: (page = 1) => `/staff/check-deposits${page > 1 ? `?page=${page}` : ""}`,
  WAITING: "/staff/check-deposits/waiting",
  DETAIL: (id: string) => `/staff/check-deposits/${encodeURIComponent(id)}`,
  CLAIM: (id: string) => `/staff/check-deposits/${encodeURIComponent(id)}/claim`,
  APPROVE: (id: string) => `/staff/check-deposits/${encodeURIComponent(id)}/approve`,
  REJECT: (id: string) => `/staff/check-deposits/${encodeURIComponent(id)}/reject`,
} as const;

// A plain address for an <img>: the full path.
export const staffCheckImageHref = (id: string, side: string) => `/api/v1/staff/check-deposits/${encodeURIComponent(id)}/images/${side}`;
