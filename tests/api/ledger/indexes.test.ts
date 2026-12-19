import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { register } from "@/instrumentation";
import { connectDB, disconnectDB } from "@/lib/server/utils/db";

const uniqueIndexes = async (name: string) => {
  const indexes = await mongoose.connection.db!.collection(name).indexes();
  return indexes.filter((index) => index.unique).map((index) => Object.keys(index.key).join("+")).sort();
};

describe("collections and unique indexes exist before the first request", () => {
  it("starting the server on an empty database creates them", async () => {
    await mongoose.connection.db!.dropDatabase();
    await disconnectDB();
    const before = process.env.NEXT_RUNTIME;
    process.env.NEXT_RUNTIME = "nodejs";
    try {
      await register();
    } finally {
      if (before === undefined) delete process.env.NEXT_RUNTIME;
      else process.env.NEXT_RUNTIME = before;
    }
    await connectDB();
    expect(await uniqueIndexes("accounts")).toEqual(["accountNumber", "glCode", "memberId+certificate.openKey", "memberId+certificate.slot", "memberId+type", "publicId"]);
    expect(await uniqueIndexes("journals")).toEqual(["idempotencyKey", "reference", "reversesJournalId"]);
    expect(await uniqueIndexes("ledger_entries")).toEqual(["accountId+accountVersion"]);
    expect(await uniqueIndexes("audit_logs")).toEqual(["seq"]);
    expect(await uniqueIndexes("members")).toContain("email");
    const names = (await mongoose.connection.db!.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["accounts", "audit_logs", "holds", "journals", "ledger_entries", "members"]));
  });
});
