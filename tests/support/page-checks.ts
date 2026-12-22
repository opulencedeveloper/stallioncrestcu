// Checks the walkthrough and the live check (npm run check:live, Phase 7D)
// share, so a page is held to the same rules in both. Moved here from
// tests/walkthrough/support.ts unchanged; nothing in it needs a browser.

// Security headers every page must carry (SEC-010, SAFE-005).
export function headerProblems(pathname: string, headers: Record<string, string>): string[] {
  const csp = headers["content-security-policy"] ?? "";
  const directive = (name: string) => csp.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) ?? "";
  const checks: [string, boolean][] = [
    ["script-src nonce", /'nonce-[A-Za-z0-9+/=]{16,}'/.test(directive("script-src"))],
    ["script-src strict-dynamic", directive("script-src").includes("'strict-dynamic'")],
    ["no script unsafe-inline", !directive("script-src").includes("'unsafe-inline'")],
    ["frame-ancestors 'none'", directive("frame-ancestors") === "frame-ancestors 'none'"],
    ["object-src 'none'", directive("object-src") === "object-src 'none'"],
    ["nosniff", headers["x-content-type-options"] === "nosniff"],
    ["referrer policy", headers["referrer-policy"] === "no-referrer"],
    ["X-Robots-Tag noindex", (headers["x-robots-tag"] ?? "").includes("noindex")],
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => `${pathname}: ${name} missing`);
}

export const REGULATOR_TERMS = /\b(FDIC|NCUA)\b|Equal Housing|federally insured|insured by|NCUSIF/i;

// Keeps codes, keys, tokens and emails out of the results file.
export function scrub(text: string) {
  return text
    // Identity and account numbers, the ones this app accepts included.
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[number]")
    .replace(/\b\d{9,17}\b/g, "[number]")
    .replace(/\b\d{6}\b/g, "[code]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt]")
    // TOTP keys as shown (groups of four) and recovery codes.
    .replace(/\b(?:[A-Z2-7]{4} ){3,}[A-Z2-7]{1,4}\b/g, "[key]")
    .replace(/\b[A-Z2-9]{5}-[A-Z2-9]{5}\b/g, "[recovery code]")
    .replace(/\b\d{3} \d{3}\b/g, "[code]")
    .replace(/nonce-[A-Za-z0-9+/=]+/g, "nonce-[…]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[token]");
}
