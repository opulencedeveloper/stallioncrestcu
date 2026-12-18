import mongoose, { Schema } from "mongoose";
import { IPayee } from "./interface";

const payeeSchema = new Schema<IPayee>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    billerId: { type: String, required: true },
    sampleId: { type: String, required: true },
    nickname: { type: String, default: null },
    slot: { type: Number, required: true, min: 1 },
    uses: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "payees" },
);
payeeSchema.index({ memberId: 1, billerId: 1, sampleId: 1 }, { unique: true });
payeeSchema.index({ memberId: 1, slot: 1 }, { unique: true });

const Payee = (mongoose.models.Payee as mongoose.Model<IPayee>) || mongoose.model<IPayee>("Payee", payeeSchema);

export default Payee;
