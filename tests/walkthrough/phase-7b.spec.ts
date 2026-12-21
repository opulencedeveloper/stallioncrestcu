import { expect, test } from "@playwright/test";
import { ready, visit } from "./actions";
import { Walkthrough } from "./support";

// Phase 7B browser walkthrough (PROJECT_SPEC.md, design.md §14, architecture.md
// D93 onwards): account opening, linked accounts by routing and account
// number, check deposit with the check the app draws. Runs last, on the clock
// the earlier specs left.

const S = {
  header: "The public header is one row at 840, 900, 999, 1000 and 1100 px: the menu button below 1000 px, the page links from there on",
} as const;

test("phase 7b walkthrough", async ({ browser }, info) => {
  test.setTimeout(45 * 60_000);
  const viewport = info.project.use.viewport!;
  let lastAddress = 160;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "7B", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));

  // ── The public header ────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.header, async () => {
      for (const width of [840, 900, 999, 1000, 1100]) {
        await page.setViewportSize({ width, height: 900 });
        await visit(page, "/");
        const bar = page.getByRole("banner");
        const wide = width >= 1000;
        await expect(bar.getByRole("button", { name: "Open menu" })).toHaveCount(wide ? 0 : 1);
        await expect(bar.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(wide ? 4 : 0);
        // One row: 64 px and its hairline, and everything in it on one line.
        expect((await bar.boundingBox())!.height, `${width} px`).toBeLessThanOrEqual(65);
        const middles = await bar.locator("a:visible, button:visible").evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => Math.round(r.top + r.height / 2)));
        expect(Math.max(...middles) - Math.min(...middles), `${width} px`).toBeLessThanOrEqual(2);
        await ready(page);
        await w.design(page, `${width} px`);
      }
    });
  });

  w.finish();
});
