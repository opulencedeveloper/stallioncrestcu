import mongoose from "mongoose";
import { vi } from "vitest";

// Counts every write command the transaction sends and, when told to,
// lets one go through and then fails, as if the server stopped there.
const WRITES = ["insertOne", "insertMany", "updateOne", "findOneAndUpdate", "findOneAndReplace", "findOneAndDelete", "deleteOne", "bulkWrite"] as const;

export async function withWrites<T>(failAfter: number, work: () => Promise<T>) {
  const proto = mongoose.mongo.Collection.prototype as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  const seen: string[] = [];
  const spies = WRITES.map((name) => {
    const real = proto[name];
    return vi.spyOn(proto, name).mockImplementation(async function (this: { collectionName: string }, ...args: unknown[]) {
      const inTransaction = args.some((arg) => (arg as { session?: { inTransaction(): boolean } } | undefined)?.session?.inTransaction());
      const result = await real.apply(this, args);
      if (inTransaction) {
        seen.push(this.collectionName);
        if (seen.length === failAfter) throw new Error("power cut");
      }
      return result;
    });
  });
  try {
    return { result: await work(), seen };
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
}
