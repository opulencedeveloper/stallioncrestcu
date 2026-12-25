import mongoose, { Schema } from "mongoose";
import { LinkedAccountType } from "./enum";
import { ILinkedAccount, ILinkedNumber } from "./interface";

const linkedAccountSchema = new Schema<ILinkedAccount>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    // Typed by the member (owner, 2026-12-25); bankId on older ones.
    bankName: { type: String },
    bankId: { type: String, default: null },
    type: { type: String, enum: Object.values(LinkedAccountType), required: true },
    // The number itself, sealed for this member, and a keyed hash of it: no
    // route, page or script opens it (D94). Never the routing number.
    number: {
      type: new Schema<ILinkedNumber>({ sealed: { type: String, required: true, select: false }, last4: { type: String, required: true }, hash: { type: String, required: true, select: false } }, { _id: false }),
      required: true,
    },
    nickname: { type: String, default: null },
    slot: { type: Number, required: true, min: 1 },
    uses: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "linked_accounts" },
);
// The same account once per member, whatever type it was linked as.
linkedAccountSchema.index({ memberId: 1, "number.hash": 1 }, { unique: true });
linkedAccountSchema.index({ memberId: 1, slot: 1 }, { unique: true });

const LinkedAccount = (mongoose.models.LinkedAccount as mongoose.Model<ILinkedAccount>) || mongoose.model<ILinkedAccount>("LinkedAccount", linkedAccountSchema);

export default LinkedAccount;
