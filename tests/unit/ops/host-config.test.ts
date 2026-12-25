import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Phase 7D, found on the host (2026-12-25): its Linux has glibc older than
// 2.29, so Next.js's compiler (SWC) can't load there, and a next.config.ts
// needs it to be read at start-up ("Failed to load next.config.ts"). The
// app is built on the laptop; the host only runs it, so the settings file
// must be plain JavaScript that Node.js reads by itself.
describe("the settings file the host reads at start-up", () => {
  const root = path.resolve(".");
  it("is next.config.mjs, and there is no TypeScript one", () => {
    expect(fs.existsSync(path.join(root, "next.config.mjs"))).toBe(true);
    for (const name of ["next.config.ts", "next.config.mts", "next.config.cts"]) expect(fs.existsSync(path.join(root, name)), name).toBe(false);
  });
  it("needs nothing but Node.js to load: no TypeScript syntax and no import but types", async () => {
    const text = fs.readFileSync(path.join(root, "next.config.mjs"), "utf8");
    expect(text).not.toMatch(/^\s*import\s(?!type)/m);
    expect(text).not.toMatch(/:\s*NextConfig\b|\bas\s+NextConfig\b/);
    const loaded = (await import(path.join(root, "next.config.mjs"))).default;
    expect(loaded).toMatchObject({ poweredByHeader: false, skipTrailingSlashRedirect: true, devIndicators: false, serverExternalPackages: ["@node-rs/argon2"] });
  });
});
