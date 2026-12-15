import { defineConfig } from "@playwright/test";
import { assertTestDatabase } from "./tests/support/db-guard";

// Playwright only ever runs against the walkthrough database
// (architecture.md §10). The app under test is started with
// MONGODB_DB_NAME set to it, by scripts/walkthrough.ts or by webServer below.
const walkthroughDb = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(walkthroughDb, "_walkthrough");

const port = Number(process.env.WALKTHROUGH_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
// scripts/walkthrough.ts starts its own server (dev or production build).
const externalServer = process.env.WALKTHROUGH_EXTERNAL_SERVER === "1";

export default defineConfig({
  testDir: "tests/walkthrough",
  globalSetup: "./tests/walkthrough/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // One test is a whole run (about 5 minutes). The other limits leave room
  // for a dev server to compile a page on its first visit.
  timeout: 20 * 60_000,
  expect: { timeout: 30_000 },
  outputDir: "test-results/playwright",
  reporter: [["list"], ["json", { outputFile: "test-results/playwright/results.json" }]],
  use: {
    baseURL,
    browserName: "chromium",
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } },
    { name: "tablet", use: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: externalServer
    ? undefined
    : {
        command: `npx next dev -p ${port}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 180_000,
        env: { MONGODB_DB_NAME: walkthroughDb!, APP_URL: baseURL, PORT: String(port) },
      },
});
