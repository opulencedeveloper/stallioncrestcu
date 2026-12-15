// npm run db:reset-walkthrough
//
// Empties the walkthrough database (MONGODB_WALKTHROUGH_DB_NAME) and creates
// every index, so each walkthrough starts from the same state. Refuses any
// database whose name does not end in "_walkthrough": the development
// database with the seeded demo money can never be the target.
import mongoose from "mongoose";
import { assertTestDatabase } from "../tests/support/db-guard";

// This entry point always targets the walkthrough database.
process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  // Every model, so unique and TTL indexes exist before the app writes.
  await import("../src/lib/server/audit/entity");
  await import("../src/lib/server/demo-inbox/entity");
  await import("../src/lib/server/device/entity");
  await import("../src/lib/server/lockout/entity");
  await import("../src/lib/server/member/entity");
  await import("../src/lib/server/notification/entity");
  await import("../src/lib/server/pending-sign-in/entity");
  await import("../src/lib/server/rate-limit/entity");
  await import("../src/lib/server/session/entity");
  await import("../src/lib/server/staff/entity");

  await connectDB();
  try {
    const db = mongoose.connection.db!;
    assertTestDatabase(db.databaseName, "_walkthrough");
    await db.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
    console.log(`Walkthrough database reset: ${db.databaseName} (empty, indexes created)`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Reset failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
