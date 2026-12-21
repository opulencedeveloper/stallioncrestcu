import mongoose, { Schema } from "mongoose";
import { CheckDepositStatus, CheckRejectReason } from "./enum";
import { ICheck, ICheckDeposit } from "./interface";

const whole = { type: Number, required: true, validate: Number.isSafeInteger };

const claimSchema = new Schema({ staffId: { type: Schema.Types.ObjectId, required: true }, staffName: { type: String, required: true }, at: { type: Date, required: true }, until: { type: Date, required: true } }, { _id: false });
const historySchema = new Schema(
  { status: { type: String, enum: Object.values(CheckDepositStatus), required: true }, at: { type: Date, required: true }, by: { type: { type: String, required: true }, id: { type: String, default: null } } },
  { _id: false },
);

const checkDepositSchema = new Schema<ICheckDeposit>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, ref: "Member", required: true },
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    amountCents: { ...whole, min: 1 },
    checkId: { type: Schema.Types.ObjectId, ref: "Check", required: true },
    // Until a rejection lets go of the check (D101).
    holdsCheck: { type: Boolean, required: true },
    status: { type: String, enum: Object.values(CheckDepositStatus), required: true },
    submittedAt: { type: Date, required: true },
    submittedOn: { type: String, required: true },
    claim: { type: claimSchema, default: null },
    reviewedAmountCents: { type: Number, default: null },
    rejectReason: { type: String, enum: [...Object.values(CheckRejectReason), null], default: null },
    staffNote: { type: String, default: null },
    decidedBy: { type: Schema.Types.ObjectId, default: null },
    // Their short name, as staff see it (D66).
    decidedByName: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    bankingDay: { type: String, default: null },
    firstReleaseOn: { type: String, default: null },
    secondReleaseOn: { type: String, default: null },
    journalId: { type: Schema.Types.ObjectId, default: null },
    holdIds: { type: [Schema.Types.ObjectId], default: [] },
    collectionJournalId: { type: Schema.Types.ObjectId, default: null },
    collectedAt: { type: Date, default: null },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    revision: { type: Number, required: true, default: 0 },
    history: { type: [historySchema], default: [] },
    createdAt: { type: Date, required: true },
  },
  { collection: "check_deposits" },
);
// The queue, oldest first; a member's own list; one deposit per key.
checkDepositSchema.index({ status: 1, submittedAt: 1 });
checkDepositSchema.index({ memberId: 1, createdAt: -1 });
checkDepositSchema.index({ memberId: 1, idempotencyKey: 1 }, { unique: true });
// The collection job.
checkDepositSchema.index({ status: 1, collectedAt: 1, secondReleaseOn: 1 });
// A check is in one submitted, in-review or approved deposit at most (D101);
// and every deposit of a check, for the note about an earlier rejection.
checkDepositSchema.index({ checkId: 1 }, { unique: true, partialFilterExpression: { holdsCheck: true }, name: "one_live_deposit_per_check" });
checkDepositSchema.index({ checkId: 1, submittedAt: -1 });

// A check the app made for a member (D101): every value the page draws,
// fixed when it was made and never edited. Only `deleteAfter` changes: null
// from the moment a deposit takes the check.
const checkSchema = new Schema<ICheck>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, ref: "Member", required: true },
    payee: { type: String, required: true },
    amountCents: { ...whole, min: 1 },
    checkNumber: { type: String, required: true },
    writtenOn: { type: String, required: true },
    bankName: { type: String, required: true },
    routingNumber: { type: String, required: true },
    payer: { type: String, required: true },
    accountNumber: { type: String, required: true },
    backNumber: { type: String, required: true },
    createdAt: { type: Date, required: true },
    deleteAfter: { type: Date, default: null },
  },
  { collection: "checks" },
);
checkSchema.index({ memberId: 1, createdAt: -1 });
checkSchema.index({ deleteAfter: 1 });

export const Check = (mongoose.models.Check as mongoose.Model<ICheck>) || mongoose.model<ICheck>("Check", checkSchema);
export const CheckDeposit = (mongoose.models.CheckDeposit as mongoose.Model<ICheckDeposit>) || mongoose.model<ICheckDeposit>("CheckDeposit", checkDepositSchema);
