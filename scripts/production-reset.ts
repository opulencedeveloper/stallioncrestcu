import mongoose from "mongoose";
import config from "../src/lib/server/config";

// The weekly reset's emptying step (Phase 7D, task 6c), apart from the
// script so the tests can run it on the test database. Every collection is
// emptied except those config.hosting.resetKeepsCollections names (the
// staff, and the day's email count). Documents are deleted, collections and
// their indexes stay, so the app needs nothing rebuilt. Records go with it:
// the audit log too, whose chain starts again with the reset's own record.
export async function emptyMemberData(): Promise<{ collections: number; records: number }> {
  // The owner's rule (2026-12-22): nothing empties member data on or before
  // 2026-12-28, whoever runs this and however it is started. Checked here,
  // by the real time, and again by the command (scripts/seed-guards.ts).
  assertAfterPresentation(new Date());
  const db = mongoose.connection.db;
  if (!db) throw new Error("Not connected to the database");
  const keep = new Set<string>(config.hosting.resetKeepsCollections);
  let collections = 0;
  let records = 0;
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (keep.has(name) || name.startsWith("system.")) continue;
    const { deletedCount } = await db.collection(name).deleteMany({});
    collections += 1;
    records += deletedCount;
  }
  return { collections, records };
}

// Throws before 00:00 America/New_York on 2026-12-29
// (config.hosting.resetNotBefore).
export function assertAfterPresentation(now: Date) {
  if (now.getTime() < Date.parse(config.hosting.resetNotBefore)) {
    throw new Error(`Refusing to empty member data before ${config.hosting.resetNotBefore} (00:00 New York time on 2026-12-29): the presentation comes first`);
  }
}
