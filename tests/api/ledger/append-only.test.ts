import mongoose, { type Model } from "mongoose";
import { describe, expect, it } from "vitest";
import AuditLog from "@/lib/server/audit/entity";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { openAccounts } from "../../support/ledger";

const MODELS = { journals: Journal, ledger_entries: LedgerEntry, audit_logs: AuditLog } as unknown as Record<string, Model<Record<string, unknown>>>;

// Every way Mongoose has to change or remove a stored document.
const PATHS: Record<string, (model: Model<Record<string, unknown>>, id: unknown) => Promise<unknown>> = {
  updateOne: async (m, id) => m.updateOne({ _id: id }, { $set: { memo: "x" } }),
  "updateOne with upsert": async (m, id) => m.updateOne({ _id: id }, { $set: { memo: "x" } }, { upsert: true }),
  updateMany: async (m) => m.updateMany({}, { $set: { memo: "x" } }),
  findOneAndUpdate: async (m, id) => m.findOneAndUpdate({ _id: id }, { $set: { memo: "x" } }),
  findByIdAndUpdate: async (m, id) => m.findByIdAndUpdate(id, { $set: { memo: "x" } }),
  replaceOne: async (m, id) => m.replaceOne({ _id: id }, { memo: "x" }),
  findOneAndReplace: async (m, id) => m.findOneAndReplace({ _id: id }, { memo: "x" }),
  deleteOne: async (m, id) => m.deleteOne({ _id: id }),
  deleteMany: async (m) => m.deleteMany({}),
  findOneAndDelete: async (m, id) => m.findOneAndDelete({ _id: id }),
  findByIdAndDelete: async (m, id) => m.findByIdAndDelete(id),
  "bulkWrite update": async (m, id) => m.bulkWrite([{ updateOne: { filter: { _id: id }, update: { $set: { memo: "x" } } } }]),
  "bulkWrite delete": async (m, id) => m.bulkWrite([{ deleteOne: { filter: { _id: id } } }]),
  bulkSave: async (m, id) => {
    const doc = (await m.findById(id))!;
    doc.set("effectiveDate", "2000-01-01", { strict: false });
    doc.set("reason", "x", { strict: false });
    return m.bulkSave([doc]);
  },
  "save() on an existing document": async (m, id) => {
    const doc = (await m.findById(id))!;
    doc.set("effectiveDate", "2000-01-01", { strict: false });
    doc.set("reason", "x", { strict: false });
    return doc.save();
  },
  "document updateOne": async (m, id) => (await m.findById(id))!.updateOne({ $set: { memo: "x" } }),
  "document replaceOne": async (m, id) => (await m.findById(id))!.replaceOne({ memo: "x" }),
  "document deleteOne": async (m, id) => (await m.findById(id))!.deleteOne(),
};

describe.each(Object.keys(MODELS))("%s is append-only (LED-004)", (name) => {
  it.each(Object.keys(PATHS))("refuses %s", async (path) => {
    await openAccounts();
    const raw = mongoose.connection.db!.collection(name);
    const before = await raw.find().sort({ _id: 1 }).toArray();
    expect(before.length).toBeGreaterThan(0);
    await expect(PATHS[path](MODELS[name], before[0]._id)).rejects.toThrow(`${name} is append-only`);
    expect(await raw.find().sort({ _id: 1 }).toArray()).toEqual(before);
  });
});
