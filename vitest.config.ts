import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Unit and API tests (architecture.md §10). Env comes from .env.local (the
// owner sets it; never read by hand), and the app's database name is
// swapped for the test database. tests/support/vitest.setup.ts refuses to
// run unless that name ends in "_test", so tests never touch seeded money.
const env = loadEnv("test", process.cwd(), "");

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // Server modules start with `import "server-only"`; outside Next.js it
      // has nothing to guard.
      "server-only": path.resolve(__dirname, "tests/support/empty-module.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/api/**/*.test.ts"],
    setupFiles: ["tests/support/vitest.setup.ts"],
    // Files share one test database, so they run one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      ...env,
      NODE_ENV: "test",
      MONGODB_DB_NAME: env.MONGODB_TEST_DB_NAME ?? "",
    },
    reporters: ["default", ["json", { outputFile: "test-results/vitest/results.json" }]],
  },
});
