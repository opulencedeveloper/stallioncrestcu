import mongoose, { Schema } from "mongoose";
import { ISignInLock } from "./interface";

const signInLockSchema = new Schema<ISignInLock>(
  {
    key: { type: String, required: true, unique: true },
    tries: {
      type: [new Schema({ id: { type: String, required: true }, at: { type: Date, required: true } }, { _id: false })],
      default: [],
    },
    lockedUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "sign_in_locks" },
);

signInLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SignInLock =
  (mongoose.models.SignInLock as mongoose.Model<ISignInLock>) ||
  mongoose.model<ISignInLock>("SignInLock", signInLockSchema);

export default SignInLock;
