import mongoose, { Schema } from "mongoose";
import { CheckDepositStatus, CheckImageSide, CheckRejectReason } from "./enum";
import { ICheckDeposit, ICheckImage } from "./interface";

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
    frontImageId: { type: Schema.Types.ObjectId, required: true },
    backImageId: { type: Schema.Types.ObjectId, required: true },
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
    imagesDeleteAfter: { type: Date, default: null },
    imagesDeletedAt: { type: Date, default: null },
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
// The collection job and the image retention job.
checkDepositSchema.index({ status: 1, collectedAt: 1, secondReleaseOn: 1 });
checkDepositSchema.index({ imagesDeletedAt: 1, imagesDeleteAfter: 1 });
// Each image belongs to one deposit at most.
checkDepositSchema.index({ frontImageId: 1 }, { unique: true });
checkDepositSchema.index({ backImageId: 1 }, { unique: true });

const checkImageSchema = new Schema<ICheckImage>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, ref: "Member", required: true },
    side: { type: String, enum: Object.values(CheckImageSide), required: true },
    fileId: { type: Schema.Types.ObjectId, default: null },
    sha256: { type: String, required: true },
    receivedBytes: { ...whole, min: 1 },
    width: { ...whole, min: 1 },
    height: { ...whole, min: 1 },
    depositId: { type: Schema.Types.ObjectId, default: null },
    uploadedAt: { type: Date, required: true },
    deleteAfter: { type: Date, required: true },
    deletedAt: { type: Date, default: null },
  },
  { collection: "check_images" },
);
checkImageSchema.index({ sha256: 1 });
checkImageSchema.index({ memberId: 1, uploadedAt: -1 });
checkImageSchema.index({ deletedAt: 1, deleteAfter: 1 });

export const CheckDeposit = (mongoose.models.CheckDeposit as mongoose.Model<ICheckDeposit>) || mongoose.model<ICheckDeposit>("CheckDeposit", checkDepositSchema);
export const CheckImage = (mongoose.models.CheckImage as mongoose.Model<ICheckImage>) || mongoose.model<ICheckImage>("CheckImage", checkImageSchema);
