// npm run db:walkthrough-email-fault
//
// Makes the next email of the walkthrough's app fail, by leaving one record
// in the walkthrough database. The app looks for it only there
// (email/service.ts): no route or variable can do this.
import { assertTestDatabase } from "../tests/support/db-guard";

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const { default: config } = await import("../src/lib/server/config");
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { connection } = await connectDB();
  try {
    await connection.db!.collection(config.email.practiceFaults).insertOne({ createdAt: new Date() });
    console.log("The next email will fail");
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Walkthrough email fault failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
