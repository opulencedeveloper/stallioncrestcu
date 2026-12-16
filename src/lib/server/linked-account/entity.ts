import mongoose, { Schema } from "mongoose";
import { ILinkedAccount } from "./interface";

const linkedAccountSchema = new Schema<ILinkedAccount>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    bankId: { type: String, required: true },
    sampleId: { type: String, required: true },
    nickname: { type: String, default: null },
    slot: { type: Number, required: true, min: 1 },
    uses: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "linked_accounts" },
);
linkedAccountSchema.index({ memberId: 1, bankId: 1, sampleId: 1 }, { unique: true });
linkedAccountSchema.index({ memberId: 1, slot: 1 }, { unique: true });

const LinkedAccount = (mongoose.models.LinkedAccount as mongoose.Model<ILinkedAccount>) || mongoose.model<ILinkedAccount>("LinkedAccount", linkedAccountSchema);

export default LinkedAccount;
