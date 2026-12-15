import { CSRF } from "@/constants/auth";

// The CSRF token is the value of the (non-httpOnly) CSRF cookie, sent back
// as a header on every write: the double submit (architecture.md §9).
export function readCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if ((CSRF.COOKIE_NAMES as readonly string[]).includes(name)) return decodeURIComponent(rest.join("="));
  }
  return null;
}
