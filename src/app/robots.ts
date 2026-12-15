import type { MetadataRoute } from "next";

// Safeguard SAFE-005: nothing is indexed until the owner decides otherwise.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
