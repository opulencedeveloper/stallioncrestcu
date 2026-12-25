// Relative to /api/v1, which useHttp prepends.
export const NOTIFICATION_API = {
  LIST: "/notifications",
  UNREAD_COUNT: "/notifications/unread-count",
  DETAIL: (id: string) => `/notifications/${encodeURIComponent(id)}`,
  READ: "/notifications/read",
  READ_ALL: "/notifications/read-all",
} as const;

// The bell asks again this often while a page stays open (D55).
export const UNREAD_REFRESH_MS = 60_000;

// Tells the bell that something was read on this page.
export const UNREAD_CHANGED_EVENT = "Tavren Holt:unread-changed";
