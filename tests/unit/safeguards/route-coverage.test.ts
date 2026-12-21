import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { checkedStates, latestFinalSet, neverChecked, pageRoutes, SPECIAL_PAGES, UNREACHABLE } from "../../support/route-coverage";

// OPS-005 (D90): every page in src/app was seen by at least one design check
// of the latest final walkthrough set, on the phone and on the desktop. A
// new page fails here until a walkthrough checks it.
describe("every page is design-checked at phone and desktop", () => {
  it("finds the pages from the files, each with its own address", () => {
    const addresses = pageRoutes().map(({ address }) => address);
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(addresses).toEqual(expect.arrayContaining(["/", "/help", "/sign-in", "/accounts/[id]/statements/[period]", "/staff/members/[id]/accounts/[id]/statements/[period]"]));
    for (const { file } of SPECIAL_PAGES) expect(fs.existsSync(file), file).toBe(true);
    for (const file of UNREACHABLE) expect(fs.existsSync(file), file).toBe(true);
  });

  it("names a page nobody checked, or only on one size, or only as not found", () => {
    const all = ["prod-phone", "prod-desktop"].flatMap((size) => [
      ...pageRoutes().map(({ address }) => ({ size, page: address, state: "default" })),
      { size, page: "/no-such-page", state: "default" },
      { size, page: "/accounts", state: "error page" },
    ]);
    expect(neverChecked(all)).toEqual([]);
    expect(neverChecked(all.filter(({ size, page }) => !(size === "prod-phone" && page === "/help")))).toEqual(["prod-phone: /help"]);
    expect(neverChecked(all.map((each) => (each.page === "/disputes/[id]" ? { ...each, state: "dispute not found" } : each)))).toEqual(["prod-phone: /disputes/[id]", "prod-desktop: /disputes/[id]"]);
    expect(neverChecked(all.filter(({ state }) => state !== "error page"))).toEqual(["prod-phone: src/app/error.tsx", "prod-desktop: src/app/error.tsx"]);
  });

  it("the latest final set checked them all", () => {
    expect(neverChecked(checkedStates(latestFinalSet()))).toEqual([]);
  });
});
