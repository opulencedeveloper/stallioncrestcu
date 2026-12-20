import mongoose, { Schema } from "mongoose";
import { mfaSchema } from "../mfa/entity";
import { MemberLockReason, MemberStatus } from "./enum";
import { IEmailVerification, IMember, IMemberAddress, IPasswordReset } from "./interface";

const addressSchema = new Schema<IMemberAddress>(
  {
    line1: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    zip: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const emailVerificationSchema = new Schema<IEmailVerification>(
  {
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    sentAt: { type: Date, required: true },
    attempts: { type: Number, required: true, default: 0 },
  },
  { _id: false },
);

const passwordResetSchema = new Schema<IPasswordReset>(
  {
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    sentAt: { type: Date, required: true },
    attempts: { type: Number, required: true, default: 0 },
  },
  { _id: false },
);

// A staff lock (D71): present only while the status is "locked". The note
// is for staff only.
const staffLockSchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: "Staff", required: true },
    reason: { type: String, enum: Object.values(MemberLockReason), required: true },
    note: { type: String, default: null },
  },
  { _id: false },
);

const memberSchema = new Schema<IMember>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    // The generated Member number (D1). Older records: "DEMO-XXXX-XXXX".
    demoId: { type: String, required: true, unique: true },
    // Random, the only member id in staff addresses and answers (D68).
    // Members from before Phase 6A get one at their next sign-in or from
    // the seed.
    publicId: { type: String, unique: true, sparse: true },
    dateOfBirth: { type: String, required: true },
    address: { type: addressSchema, required: true },
    phone: { type: String, required: true },
    status: {
      type: String,
      enum: Object.values(MemberStatus),
      required: true,
      default: MemberStatus.PendingVerification,
    },
    emailVerifiedAt: { type: Date, default: null },
    // Present only while a sign-up waits for its code.
    emailVerification: { type: emailVerificationSchema, select: false, default: null },
    // When this address last got the notice that someone tried to sign up
    // with it; null when none went out.
    existingNoticeAt: { type: Date, select: false, default: null },
    // Present only while a reset waits for its code.
    passwordReset: { type: passwordResetSchema, select: false, default: null },
    mfa: { type: mfaSchema, select: false, default: () => ({}) },
    // Raised by a password reset: a sign-in begun before it can't finish (D28).
    securityVersion: { type: Number, required: true, default: 0 },
    termsAcceptedAt: { type: Date, required: true },
    lastSignInAt: { type: Date, default: null },
    lockedByStaff: { type: staffLockSchema, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret) => {
        const out = ret as Record<string, unknown>;
        delete out.passwordHash;
        delete out.emailVerification;
        delete out.passwordReset;
        delete out.existingNoticeAt;
        delete out.mfa;
        return out;
      },
    },
  },
);

// Member search (D67): by name, case ignored, in this order.
memberSchema.index({ lastName: 1, firstName: 1, publicId: 1 }, { collation: { locale: "en", strength: 2 } });

const Member =
  (mongoose.models.Member as mongoose.Model<IMember>) || mongoose.model<IMember>("Member", memberSchema);

export default Member;
