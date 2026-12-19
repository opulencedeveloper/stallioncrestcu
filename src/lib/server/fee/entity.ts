import mongoose, { Schema } from "mongoose";
import { FeeResult } from "./enum";
import { IFeeDecision } from "./interface";

const whole = { type: Number, required: true, validate: Number.isSafeInteger };

const feeDecisionSchema = new Schema<IFeeDecision>(
  {
    accountId: { type: Schema.Types.ObjectId, required: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    month: { type: String, required: true },
    result: { type: String, enum: Object.values(FeeResult), required: true },
    days: whole,
    balanceSumCents: whole,
    averageCents: whole,
    availableCents: whole,
    feeCents: { ...whole, min: 0 },
    journalId: { type: Schema.Types.ObjectId, default: null },
    decidedOn: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "fee_decisions" },
);
// One decision per account and month, whatever it is (D58).
feeDecisionSchema.index({ accountId: 1, month: 1 }, { unique: true });

const FeeDecision = (mongoose.models.FeeDecision as mongoose.Model<IFeeDecision>) || mongoose.model<IFeeDecision>("FeeDecision", feeDecisionSchema);

export default FeeDecision;
