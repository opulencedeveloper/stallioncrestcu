import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Owner, Phase 5A review (2026-12-19): signed-in pages show only the footer
// line, never the public footer with "Sign in" and "Open an account". The
// public footer belongs to the pages of signed-out visitors: the landing
// pages and the member and staff sign-in pages. Not-found and error pages,
// which anyone can reach, signed in or not, show only the line too.
// Owner, 2026-12-25 (Phase 7D): the member and staff sign-in, sign-up and
// code pages show only the footer line too; the public footer stays on the
// landing pages alone.
const read = (file: string) => fs.readFileSync(path.resolve(file), "utf8");
const renders = (file: string) => /<SiteFooter\s*\/>/.test(read(file));

describe("the public footer (SAFE-001)", () => {
  it("is on the landing pages", () => {
    expect(renders("src/app/(landing)/layout.tsx")).toBe(true);
  });

  it("is not on the sign-in pages, signed-in pages, the root layout, or not-found and error pages", () => {
    for (const file of ["src/app/(auth)/layout.tsx", "src/app/staff/(auth)/layout.tsx", "src/app/layout.tsx", "src/app/(dashboard)/layout.tsx", "src/app/staff/(console)/layout.tsx", "src/app/not-found.tsx", "src/app/error.tsx", "src/app/global-error.tsx"]) {
      expect(renders(file), file).toBe(false);
    }
  });

  it("no other file renders it", () => {
    const files = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx$/.test(entry.name) ? [path.join(dir, entry.name)] : []));
    const users = files(path.resolve("src")).filter((file) => /<SiteFooter\s*\/>/.test(fs.readFileSync(file, "utf8"))).map((file) => path.relative(process.cwd(), file)).sort();
    expect(users).toEqual(["src/app/(landing)/layout.tsx"]);
  });
});
