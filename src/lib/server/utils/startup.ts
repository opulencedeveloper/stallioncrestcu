import { emailSettingsProblem } from "../email/settings";
import { connectDB } from "./db";
import { logger } from "./logger";

// Once, when the server starts (src/instrumentation.ts).
export async function startServer() {
  // Printing codes where they end up in a host's logs, or a transport that
  // can't work: the server doesn't start (D48). Names the setting, no value.
  const problem = emailSettingsProblem();
  if (problem) {
    console.error(`\nThe server did not start: ${problem}.\n`);
    process.exit(1);
  }
  // Collections and unique indexes exist before the first request (see
  // database-setup.ts). If MongoDB isn't reachable yet, the first request
  // connects and prepares it instead, and fails until then.
  try {
    await connectDB();
  } catch (error) {
    logger.error("The database could not be prepared at startup", error);
  }
}
