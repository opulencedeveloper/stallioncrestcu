import config from "../config";
import { CookieName, CookiePrefix } from "./enum";

// Cookie names and attributes (architecture.md §5.1). Kept free of database
// and native modules so src/proxy.ts can use it.

// Each refresh cookie is sent to its own refresh route only.
const REFRESH_PATHS: Partial<Record<CookieName, string>> = {
  [CookieName.MemberRefresh]: "/api/v1/auth/refresh",
  [CookieName.StaffRefresh]: "/api/v1/staff/auth/refresh",
};

class Cookies {
  // "__Host-sc_at" everywhere except http://localhost, where browsers refuse
  // Secure and prefixed cookies and the bare name is used. The refresh
  // cookies are "__Secure-": "__Host-" would force Path=/.
  public name(name: CookieName) {
    if (config.security.isLocalHttp) return name;
    return `${REFRESH_PATHS[name] ? CookiePrefix.Secure : CookiePrefix.Host}${name}`;
  }

  public options(name: CookieName, maxAgeSeconds: number) {
    return {
      // The CSRF token must be readable by the page to send it back as a
      // header (double submit); every other cookie is hidden from scripts.
      httpOnly: name !== CookieName.Csrf,
      secure: !config.security.isLocalHttp,
      sameSite: "strict" as const,
      path: REFRESH_PATHS[name] ?? "/",
      maxAge: maxAgeSeconds,
    };
  }
}

export const cookies = new Cookies();
