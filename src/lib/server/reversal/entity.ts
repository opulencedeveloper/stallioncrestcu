import mongoose, { Schema } from "mongoose";
import config from "../config";
import { JournalType } from "../ledger/enum";
import { StaffRole } from "../staff/enum";
import { randomCode } from "../utils/random-code";
import { ReversalRejectReason, ReversalReason, ReversalStatus } from "./enum";
import { IReversalRequest } from "./interface";

const staffRefSchema = new Schema({ staffId: { type: Schema.Types.ObjectId, ref: "Staff", required: true }, role: { type: String, enum: Object.values(StaffRole), required: true } }, { _id: false });
const debitSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    amountCents: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    availableBeforeCents: { type: Number, required: true, validate: Number.isSafeInteger },
  },
  { _id: false },
);

// A staff request to reverse one posted journal (D75). Changed only with
// its revision, so two actions at once give exactly one result.
const reversalRequestSchema = new Schema<IReversalRequest>(
  {
    publicId: { type: String, required: true, default: () => randomCode(config.accounts.publicIdAlphabet, config.staff.reversals.publicIdLength) },
    journalId: { type: Schema.Types.ObjectId, ref: "Journal", required: true },
    journalReference: { type: String, required: true },
    journalType: { type: String, enum: Object.values(JournalType), required: true },
    amountCents: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    memberIds: { type: [Schema.Types.ObjectId], default: [] },
    reason: { type: String, enum: Object.values(ReversalReason), required: true },
    note: { type: String, default: null },
    requestedBy: { type: staffRefSchema, required: true },
    requestedAt: { type: Date, required: true },
    requiresSecondApprover: { type: Boolean, required: true },
    status: { type: String, enum: Object.values(ReversalStatus), required: true },
    active: { type: Boolean, default: undefined },
    approvedBy: { type: staffRefSchema, default: null },
    approvalNote: { type: String, default: null },
    rejectedBy: { type: staffRefSchema, default: null },
    rejectReason: { type: String, enum: [...Object.values(ReversalRejectReason), null], default: null },
    rejectNote: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
    decidedAt: { type: Date, default: null },
    reversalJournalId: { type: Schema.Types.ObjectId, ref: "Journal", default: null },
    debits: { type: [debitSchema], default: [] },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: "reversal_requests" },
);
reversalRequestSchema.index({ publicId: 1 }, { unique: true });
// One pending or posted request per journal, under parallel requests.
reversalRequestSchema.index({ journalId: 1 }, { unique: true, partialFilterExpression: { active: true } });
reversalRequestSchema.index({ status: 1, createdAt: 1 });
reversalRequestSchema.index({ "requestedBy.staffId": 1, createdAt: -1 });
reversalRequestSchema.index({ journalId: 1, createdAt: -1 });

export const ReversalRequest = (mongoose.models.ReversalRequest as mongoose.Model<IReversalRequest>) || mongoose.model<IReversalRequest>("ReversalRequest", reversalRequestSchema);
