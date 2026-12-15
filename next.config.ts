import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // D24: Cache Components stay off. A nonce CSP makes every page render per
  // request, so prerendering and partial prefetching give nothing here.
  poweredByHeader: false,
  // Development only: Next.js's badge grew over "Sign out" in the sidebar and
  // sat on "Home" in the phone's navigation. Errors still show.
  devIndicators: false,
  // argon2 is a native module: loaded from node_modules at run time.
  serverExternalPackages: ["@node-rs/argon2"],
};

export default nextConfig;
