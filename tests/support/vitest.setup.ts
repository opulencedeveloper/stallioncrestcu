import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { connectDB, disconnectDB } from "@/lib/server/utils/db";
import { assertTestDatabase } from "./db-guard";

assertTestDatabase(process.env.MONGODB_DB_NAME, "_test");

// Every model, so its indexes exist before the tests (unique keys, TTL).
import "@/lib/server/audit/entity";
import "@/lib/server/demo-inbox/entity";
import "@/lib/server/device/entity";
import "@/lib/server/lockout/entity";
import "@/lib/server/member/entity";
import "@/lib/server/notification/entity";
import "@/lib/server/pending-sign-in/entity";
import "@/lib/server/rate-limit/entity";
import "@/lib/server/session/entity";
import "@/lib/server/staff/entity";

beforeAll(async () => {
  await connectDB();
  assertTestDatabase(mongoose.connection.db?.databaseName, "_test");
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
});

// A clean slate per test. Native deleteMany (not Mongoose's) because the
// audit log's append-only hooks refuse deletes, as they should in the app.
beforeEach(async () => {
  const db = mongoose.connection.db!;
  assertTestDatabase(db.databaseName, "_test");
  const collections = await db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await disconnectDB();
});
