// Plain JavaScript, not TypeScript (Phase 7D, found on the host on
// 2026-12-25): the host's Linux is too old for Next.js's compiler, which a
// next.config.ts needs at start-up. Node.js reads this file by itself; the
// comment below keeps the editor's type checking.
/** @type {import("next").NextConfig} */
const nextConfig = {
  // D24: Cache Components stay off. A nonce CSP makes every page render per
  // request, so prerendering and partial prefetching give nothing here.
  poweredByHeader: false,
  // Phase 7A: Next.js's own redirect of "/page/" to "/page" answered before
  // src/proxy.ts, so without the security headers and noindex. The proxy
  // does the same 308 itself, with them.
  skipTrailingSlashRedirect: true,
  // Development only: Next.js's badge grew over "Sign out" in the sidebar and
  // sat on "Home" in the phone's navigation. Errors still show.
  devIndicators: false,
  // argon2 is a native module: loaded from node_modules at run time.
  serverExternalPackages: ["@node-rs/argon2"],
};

export default nextConfig;
