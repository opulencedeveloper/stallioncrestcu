import mongoose, { Schema } from "mongoose";
import { SessionRevokedReason, SessionSubjectType } from "./enum";
import { ISession } from "./interface";

// Database-backed sessions (D7): every request checks its session here, so
// signing out (or reuse detection) takes effect at once.
const sessionSchema = new Schema<ISession>(
  {
    subjectType: { type: String, enum: Object.values(SessionSubjectType), required: true },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    familyId: { type: String, required: true },
    refreshTokenHash: { type: String, required: true, unique: true },
    previousTokenHash: { type: String, default: null },
    retiredTokenHashes: { type: [String], default: [], select: false },
    rotatedAt: { type: Date, default: null },
    deviceIdHash: { type: String, default: null },
    userAgent: { type: String, default: "" },
    ipPrefix: { type: String, default: "unknown" },
    label: { type: String, default: "Browser" },
    mfaVerifiedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, enum: [...Object.values(SessionRevokedReason), null], default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, collection: "sessions" },
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ subjectType: 1, subjectId: 1, revokedAt: 1 });
sessionSchema.index({ familyId: 1 });
sessionSchema.index({ retiredTokenHashes: 1 });

const Session =
  (mongoose.models.Session as mongoose.Model<ISession>) || mongoose.model<ISession>("Session", sessionSchema);

export default Session;
