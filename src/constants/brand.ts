// The product's name, in one place (owner, 2026-12-21: "Tavren Holt", the
// short and the full name alike, with nothing after it). The browser reads
// it from here and the server through config.app (src/lib/server/config),
// which reads it from here too, so changing this one line renames every
// page, title, email, notification and the authenticator entry. Names users
// never see (databases, cookies, the token issuer, the account number
// prefix, the key labels) are listed in docs/architecture.md §2 and don't
// follow it.
export const BRAND = {
  NAME: "Tavren Holt",
  // Where members and visitors write to us (owner, 2026-12-25): the landing
  // page and the public footer show it.
  SUPPORT_EMAIL: "support@tavrenholt.com",
} as const;

// The footer line (SAFE-001, owner 2026-12-25): on every page, in every
// page description, in emails and on printed statements. The only text
// that says "demo".
export const SITE_NOTICE = `${BRAND.NAME} · DEMO: STUDENT PROJECT`;
// · DEMO: STUDENT PROJECT