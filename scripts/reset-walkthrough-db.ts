// npm run db:reset-walkthrough
//
// Empties the walkthrough database (MONGODB_WALKTHROUGH_DB_NAME) and creates
// every index, so each walkthrough starts from the same state. Refuses any
// database whose name does not end in "_walkthrough": the development
// database with the seeded money can never be the target.
import mongoose from "mongoose";
import { assertTestDatabase } from "../tests/support/db-guard";

// This entry point always targets the walkthrough database.
process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  // Every model and its indexes, the same way the app prepares them.
  const { prepareDatabase } = await import("../src/lib/server/utils/database-setup");

  // Emptied before any index is built: records an earlier version left behind
  // may break a newer unique index, and mustn't stop their own removal.
  await connectDB({ prepare: false });
  try {
    const db = mongoose.connection.db!;
    assertTestDatabase(db.databaseName, "_walkthrough");
    await db.dropDatabase();
    await prepareDatabase();
    console.log(`Walkthrough database reset: ${db.databaseName} (empty, indexes created)`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Reset failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
