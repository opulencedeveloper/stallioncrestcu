import mongoose, { Schema } from "mongoose";
import { mfaSchema } from "../mfa/entity";
import { StaffRole, StaffStatus } from "./enum";
import { IStaff } from "./interface";

// A collection of its own (D6): a member can never be staff by a changed
// field, and the two kinds of token never mix.
const staffSchema = new Schema<IStaff>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(StaffRole), required: true },
    status: { type: String, enum: Object.values(StaffStatus), required: true, default: StaffStatus.Active },
    mfa: { type: mfaSchema, select: false, default: () => ({}) },
    securityVersion: { type: Number, required: true, default: 0 },
    lastSignInAt: { type: Date, default: null },
    publicId: { type: String, unique: true, sparse: true },
  },
  {
    timestamps: true,
    collection: "staff",
    toJSON: {
      versionKey: false,
      transform: (_doc, ret) => {
        const out = ret as Record<string, unknown>;
        delete out.passwordHash;
        delete out.mfa;
        return out;
      },
    },
  },
);

const Staff = (mongoose.models.Staff as mongoose.Model<IStaff>) || mongoose.model<IStaff>("Staff", staffSchema);

export default Staff;
