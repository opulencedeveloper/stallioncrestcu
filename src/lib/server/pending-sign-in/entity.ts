import mongoose, { Schema } from "mongoose";
import { PendingSignInKind } from "./enum";
import { IPendingSignIn } from "./interface";

// The server side of the mfa_pending and staff setup cookies (D28): without
// a live record here the cookie opens nothing.
const pendingSignInSchema = new Schema<IPendingSignIn>(
  {
    kind: { type: String, enum: Object.values(PendingSignInKind), required: true },
    subjectId: { type: Schema.Types.ObjectId, required: true, index: true },
    tokenId: { type: String, required: true, unique: true },
    securityVersion: { type: Number, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "pending_sign_ins" },
);

pendingSignInSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const PendingSignIn =
  (mongoose.models.PendingSignIn as mongoose.Model<IPendingSignIn>) ||
  mongoose.model<IPendingSignIn>("PendingSignIn", pendingSignInSchema);

export default PendingSignIn;
