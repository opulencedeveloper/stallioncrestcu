import mongoose, { Schema } from "mongoose";
import { IRateLimit } from "./interface";

// One fixed window per key (Q2). Counters live in MongoDB so every server
// instance shares them; MongoDB deletes each one once its window is over.
const rateLimitSchema = new Schema<IRateLimit>(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, required: true },
    resetAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "rate_limits" },
);

// TTL: removed when the window ends (MongoDB's TTL monitor runs every 60 s;
// expired windows are also ignored by the limiter itself).
rateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

const RateLimit =
  (mongoose.models.RateLimit as mongoose.Model<IRateLimit>) ||
  mongoose.model<IRateLimit>("RateLimit", rateLimitSchema);

export default RateLimit;
