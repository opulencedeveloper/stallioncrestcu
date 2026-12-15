import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // D24: Cache Components stay off. A nonce CSP makes every page render per
  // request, so prerendering and partial prefetching give nothing here.
  poweredByHeader: false,
  // argon2 is a native module: loaded from node_modules at run time.
  serverExternalPackages: ["@node-rs/argon2"],
};

export default nextConfig;
