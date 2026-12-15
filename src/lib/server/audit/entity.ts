import mongoose, { Schema } from "mongoose";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "./enum";
import { IAuditLog } from "./interface";

const auditLogSchema = new Schema<IAuditLog>(
  {
    seq: { type: Number, required: true, unique: true },
    at: { type: Date, required: true },
    actor: {
      type: new Schema(
        {
          type: { type: String, enum: Object.values(AuditActorType), required: true },
          id: { type: String, default: null },
          role: { type: String, default: null },
        },
        { _id: false },
      ),
      required: true,
    },
    action: { type: String, enum: Object.values(AuditAction), required: true },
    outcome: { type: String, enum: Object.values(AuditOutcome), required: true },
    target: {
      type: new Schema(
        {
          type: { type: String, enum: Object.values(AuditTargetType), required: true },
          id: { type: String, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    requestId: { type: String, default: null },
    sessionId: { type: String, default: null },
    reason: { type: String, default: null },
    details: { type: Schema.Types.Mixed, default: null },
    prevHash: { type: String, required: true },
    hash: { type: String, required: true },
  },
  { versionKey: false, collection: "audit_logs" },
);

auditLogSchema.index({ "actor.type": 1, "actor.id": 1, at: -1 });
auditLogSchema.index({ "target.type": 1, "target.id": 1, at: -1 });
auditLogSchema.index({ action: 1, at: -1 });

// Append-only (architecture.md §4 rule 4): every update and delete through
// Mongoose throws. Phase 7 adds a database role without update/remove on
// this collection, which also covers writes that bypass Mongoose.
const APPEND_ONLY_ERROR = "audit_logs is append-only: records can't be updated or deleted";
const blockedQueryOps = [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const;
for (const op of blockedQueryOps) {
  auditLogSchema.pre(op, function () {
    throw new Error(APPEND_ONLY_ERROR);
  });
}
auditLogSchema.pre("save", function () {
  if (!this.isNew) throw new Error(APPEND_ONLY_ERROR);
});
auditLogSchema.pre("deleteOne", { document: true, query: false }, function () {
  throw new Error(APPEND_ONLY_ERROR);
});
auditLogSchema.pre("updateOne", { document: true, query: false }, function () {
  throw new Error(APPEND_ONLY_ERROR);
});
auditLogSchema.pre("bulkWrite", function () {
  throw new Error(APPEND_ONLY_ERROR);
});

const AuditLog =
  (mongoose.models.AuditLog as mongoose.Model<IAuditLog>) ||
  mongoose.model<IAuditLog>("AuditLog", auditLogSchema);

export default AuditLog;
