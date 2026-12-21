import mongoose, { Schema } from "mongoose";
import config from "../config";
import { StaffRole } from "../staff/enum";
import { randomCode } from "../utils/random-code";
import { CashDirection, CashRejectReason, CashStatus } from "./enum";
import { ICashDay, ICashRequest } from "./interface";

const staffRefSchema = new Schema({ staffId: { type: Schema.Types.ObjectId, ref: "Staff", required: true }, role: { type: String, enum: Object.values(StaffRole), required: true } }, { _id: false });
const cents = { type: Number, required: true, validate: Number.isSafeInteger };

// A cash deposit or withdrawal at the counter (D104-D108). Changed only
// with its revision, so two actions at once give exactly one result.
const cashRequestSchema = new Schema<ICashRequest>(
  {
    publicId: { type: String, required: true, default: () => randomCode(config.accounts.publicIdAlphabet, config.staff.cash.publicIdLength) },
    memberId: { type: Schema.Types.ObjectId, ref: "Member", required: true },
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    direction: { type: String, enum: Object.values(CashDirection), required: true },
    amountCents: { ...cents, min: 1 },
    note: { type: String, default: null },
    idChecked: { type: Boolean, default: null },
    requestedBy: { type: staffRefSchema, required: true },
    requestedAt: { type: Date, required: true },
    requestedOn: { type: String, required: true },
    postedBeforeCents: { ...cents, min: 0 },
    requiresSecondApprover: { type: Boolean, required: true },
    status: { type: String, enum: Object.values(CashStatus), required: true },
    approvedBy: { type: staffRefSchema, default: null },
    approvalNote: { type: String, default: null },
    rejectedBy: { type: staffRefSchema, default: null },
    rejectReason: { type: String, enum: [...Object.values(CashRejectReason), null], default: null },
    rejectNote: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
    decidedAt: { type: Date, default: null },
    journalId: { type: Schema.Types.ObjectId, ref: "Journal", default: null },
    postedOn: { type: String, default: null },
    availableBeforeCents: { type: Number, default: null, validate: (value: number | null) => value === null || Number.isSafeInteger(value) },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: "cash_requests" },
);
cashRequestSchema.index({ publicId: 1 }, { unique: true });
cashRequestSchema.index({ status: 1, createdAt: 1 });
cashRequestSchema.index({ "requestedBy.staffId": 1, createdAt: -1 });
cashRequestSchema.index({ memberId: 1, createdAt: -1 });
cashRequestSchema.index({ journalId: 1 }, { unique: true, partialFilterExpression: { journalId: { $type: "objectId" } } });
cashRequestSchema.index({ postedOn: 1 });

export const CashRequest = (mongoose.models.CashRequest as mongoose.Model<ICashRequest>) || mongoose.model<ICashRequest>("CashRequest", cashRequestSchema);

// The cash posted for one member on one New York day (D106). Every cash
// posting updates it only if it still holds what was read, so two at once
// write the same document and one starts over. Holds no money.
const cashDaySchema = new Schema<ICashDay>(
  {
    memberId: { type: Schema.Types.ObjectId, ref: "Member", required: true },
    date: { type: String, required: true },
    depositedCents: { ...cents, min: 0 },
    withdrawnCents: { ...cents, min: 0 },
    postings: { type: Number, required: true, min: 0 },
  },
  { collection: "cash_days", versionKey: false },
);
cashDaySchema.index({ memberId: 1, date: 1 }, { unique: true });

export const CashDay = (mongoose.models.CashDay as mongoose.Model<ICashDay>) || mongoose.model<ICashDay>("CashDay", cashDaySchema);
