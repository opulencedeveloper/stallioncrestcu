import { spawnSync } from "node:child_process";
import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it } from "vitest";
import { connectDB, disconnectDB } from "@/lib/server/utils/db";

// The walkthrough's reset must work on what an earlier version left behind:
// records that a newer unique index refuses can't stop it from emptying the
// database. A database of its own, dropped at the end.
const database = process.env.MONGODB_DB_NAME!.replace(/_test$/, "_reset_walkthrough");
const other = () => mongoose.connection.useDb(database, { useCache: true });

beforeAll(async () => {
  expect(database).toMatch(/_reset_walkthrough$/);
  await connectDB();
  await other().dropDatabase();
});
afterAll(async () => {
  await other().dropDatabase();
  await disconnectDB();
});

it("empties a database whose old records a new unique index refuses, and creates the indexes", async () => {
  // Phase 7A's form of a linked account: no account number, so two of one
  // member's are the same to the index on memberId and number.hash.
  const memberId = new mongoose.Types.ObjectId();
  await other().collection("linked_accounts").insertMany(["a", "b"].map((sampleId) => ({ publicId: `old-${sampleId}`, memberId, sampleId })));

  const result = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/reset-walkthrough-db.ts"], {
    encoding: "utf8",
    env: { ...process.env, MONGODB_WALKTHROUGH_DB_NAME: database },
  });

  expect(result.status, result.stderr).toBe(0);
  expect(await other().collection("linked_accounts").countDocuments()).toBe(0);
  const indexes = await other().collection("linked_accounts").indexes();
  expect(indexes.some(({ key, unique }) => unique && "number.hash" in key)).toBe(true);
});
