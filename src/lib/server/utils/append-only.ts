import { Schema } from "mongoose";

const QUERY_OPERATIONS = [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const;

// Append-only collections (architecture.md §4 rule 4): every update, delete,
// replace and bulk write through Mongoose throws. Phase 7 adds a database
// role without update/remove, which also covers writes that bypass Mongoose.
export function makeAppendOnly<T>(schema: Schema<T>, collection: string) {
  const refuse = () => {
    throw new Error(`${collection} is append-only: records can't be updated or deleted`);
  };
  for (const operation of QUERY_OPERATIONS) schema.pre(operation, refuse);
  schema.pre("save", function () {
    if (!this.isNew) refuse();
  });
  schema.pre("deleteOne", { document: true, query: false }, refuse);
  schema.pre("updateOne", { document: true, query: false }, refuse);
  schema.pre("bulkWrite", refuse);
}
