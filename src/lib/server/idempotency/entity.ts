import mongoose, { Schema } from "mongoose";
import { IIdempotencyKey } from "./interface";

const idempotencyKeySchema = new Schema<IIdempotencyKey>(
  {
    scope: { type: String, required: true },
    key: { type: String, required: true },
    requestHash: { type: String, required: true },
    responseStatus: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, minimize: false, collection: "idempotency_keys" },
);
idempotencyKeySchema.index({ scope: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const IdempotencyKey =
  (mongoose.models.IdempotencyKey as mongoose.Model<IIdempotencyKey>) || mongoose.model<IIdempotencyKey>("IdempotencyKey", idempotencyKeySchema);

export default IdempotencyKey;
