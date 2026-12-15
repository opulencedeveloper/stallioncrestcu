import { execFileSync } from "node:child_process";
import { assertTestDatabase } from "../support/db-guard";
import { createWalkthroughStaff } from "../support/walkthrough-staff";

// Every walkthrough starts from an empty walkthrough database.
export default function globalSetup() {
  assertTestDatabase(process.env.MONGODB_WALKTHROUGH_DB_NAME, "_walkthrough");
  if (process.env.WALKTHROUGH_SKIP_RESET === "1") return; // scripts/walkthrough.ts resets it itself
  execFileSync("npm", ["run", "--silent", "db:reset-walkthrough"], { stdio: "inherit" });
  // Playwright passes this on to the test workers.
  process.env.WALKTHROUGH_STAFF = createWalkthroughStaff();
}
