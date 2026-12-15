import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";
import Account from "@/lib/server/account/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { connectDB, disconnectDB } from "@/lib/server/utils/db";
import { assertTestDatabase } from "./db-guard";
import { ledgerCheck } from "./ledger";

assertTestDatabase(process.env.MONGODB_DB_NAME, "_test");

beforeAll(async () => {
  // Creates every collection and index, as the app does.
  await connectDB();
  assertTestDatabase(mongoose.connection.db?.databaseName, "_test");
});

// A clean slate per test. Native deleteMany (not Mongoose's) because the
// audit log's append-only hooks refuse deletes, as they should in the app.
beforeEach(async () => {
  const db = mongoose.connection.db!;
  assertTestDatabase(db.databaseName, "_test");
  const collections = await db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

// After every test that moved money: the ledger must still add up. Tests
// that plant a mistake on purpose say so (tests/support/ledger.ts).
afterEach(async () => {
  if (ledgerCheck.skipNext) {
    ledgerCheck.skipNext = false;
    // Nothing broken stays behind for ledger:verify after the suite.
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
    return;
  }
  if (!(await Account.exists({}))) return;
  expect((await ledgerVerifier.run()).problems).toEqual([]);
});

afterAll(async () => {
  await disconnectDB();
});
