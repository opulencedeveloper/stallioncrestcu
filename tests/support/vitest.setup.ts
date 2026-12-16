import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";
import Account from "@/lib/server/account/entity";
import { clock } from "@/lib/server/clock/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { connectDB, disconnectDB } from "@/lib/server/utils/db";
import { assertTestDatabase } from "./db-guard";
import { ledgerCheck, WITHOUT_TRANSFER } from "./ledger";
import { blockedConnections, installNetworkGuard } from "./network-guard";

assertTestDatabase(process.env.MONGODB_DB_NAME, "_test");
installNetworkGuard();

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
  await clock.refresh();
});

// A test that tried to reach anything but this computer fails.
afterEach(() => {
  expect(blockedConnections()).toEqual([]);
});

// After every test that moved money: the ledger must still add up. Tests
// that plant a mistake on purpose say so (tests/support/ledger.ts).
afterEach(async () => {
  const { skipNext, directPostings } = ledgerCheck;
  Object.assign(ledgerCheck, { skipNext: false, directPostings: false });
  const problems = skipNext || !(await Account.exists({})) ? [] : (await ledgerVerifier.run()).problems;
  if (skipNext || directPostings) {
    // Nothing of it stays behind for ledger:verify after the suite.
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  }
  expect(problems.filter((problem) => !directPostings || !WITHOUT_TRANSFER.test(problem))).toEqual([]);
});

afterAll(async () => {
  await disconnectDB();
});
