// The audit log viewer (D78). Relative to /api/v1.
export const STAFF_AUDIT_API = {
  PAGE: (query: string) => `/staff/audit${query ? `?${query}` : ""}`,
  CHOICES: "/staff/audit/actors",
} as const;
