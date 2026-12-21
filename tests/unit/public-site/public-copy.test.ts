import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { factsOn } from "@/lib/server/public-site/facts";
import { mfaContent, signInContent } from "@/resources/auth";
import { helpContent, PUBLIC_PAGES } from "@/resources/public-site";

// Phase 7A: the Help answers name what a visitor finds on the page, and the
// four public pages' addresses can't be taken for a member or staff page.

describe("public copy", () => {
  it("every name a Help answer quotes is on the sign-in pages, word for word", () => {
    const quoted = helpContent(factsOn("2027-01-20")).groups.flatMap((group) => group.items).flatMap(({ a }) => [...a.matchAll(/"([^"]+)"/g)].map(([, words]) => words));
    expect(quoted.length).toBeGreaterThan(0);
    const shown: string[] = [...Object.values(signInContent), ...Object.values(mfaContent)].filter((value) => typeof value === "string");
    expect(quoted.filter((words) => !shown.includes(words))).toEqual([]);
  });
});

describe("public addresses", () => {
  it("none is a member, staff, auth or API path, or sits under one", () => {
    const { memberPaths, signedOutOnlyPaths, mfaPath, signInPath, afterSignInPath, staff } = config.app;
    const guarded = [...memberPaths, ...signedOutOnlyPaths, mfaPath, signInPath, afterSignInPath, ...Object.values(staff), "/api"];
    for (const address of Object.values(PUBLIC_PAGES)) {
      expect(guarded.filter((path) => address === path || address.startsWith(`${path}/`) || path.startsWith(`${address}/`)), address).toEqual([]);
    }
  });
});
