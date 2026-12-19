import mongoose, { Schema } from "mongoose";
import { InterestPostingKind } from "./enum";
import { IInterestAccrual, IInterestPosting } from "./interface";

const whole = { type: Number, required: true, validate: Number.isSafeInteger };

const accrualSchema = new Schema<IInterestAccrual>(
  {
    accountId: { type: Schema.Types.ObjectId, required: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    date: { type: String, required: true },
    month: { type: String, required: true },
    endOfDayCents: whole,
    rateBps: whole,
    daysInYear: whole,
    accruedMicros: { ...whole, min: 0 },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "interest_accruals" },
);
// Each account and day accrues exactly once (D57).
accrualSchema.index({ accountId: 1, date: 1 }, { unique: true });
accrualSchema.index({ accountId: 1, month: 1 });

const postingSchema = new Schema<IInterestPosting>(
  {
    accountId: { type: Schema.Types.ObjectId, required: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    month: { type: String, required: true },
    accruedMicros: { ...whole, min: 0 },
    carryInMicros: { ...whole, min: 0 },
    paidCents: { ...whole, min: 0 },
    carryOutMicros: { ...whole, min: 0 },
    journalId: { type: Schema.Types.ObjectId, default: null },
    postedOn: { type: String, required: true },
    // Phase 5B: a certificate's last posting (D62). Records from before
    // have none and are monthly.
    kind: { type: String, enum: Object.values(InterestPostingKind), default: InterestPostingKind.Monthly },
    term: { type: Number, default: null },
    notPaidMicros: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "interest_postings" },
);
// One per account and month (D57).
postingSchema.index({ accountId: 1, month: 1 }, { unique: true });

export const InterestAccrual =
  (mongoose.models.InterestAccrual as mongoose.Model<IInterestAccrual>) || mongoose.model<IInterestAccrual>("InterestAccrual", accrualSchema);
export const InterestPosting =
  (mongoose.models.InterestPosting as mongoose.Model<IInterestPosting>) || mongoose.model<IInterestPosting>("InterestPosting", postingSchema);
