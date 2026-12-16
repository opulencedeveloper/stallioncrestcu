import mongoose, { Schema } from "mongoose";
import { TransferKind, TransferStatus } from "./enum";
import { IP2pRecipient, IRecipientConfirmation, ITransfer, ITransferUsage } from "./interface";

const id = { type: Schema.Types.ObjectId, required: true };
const cents = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };

const transferSchema = new Schema<ITransfer>(
  {
    reference: { type: String, required: true, unique: true },
    kind: { type: String, enum: Object.values(TransferKind), required: true },
    status: { type: String, enum: Object.values(TransferStatus), required: true },
    memberId: id,
    fromAccountId: id,
    toAccountId: id,
    recipientMemberId: { type: Schema.Types.ObjectId },
    recipientName: { type: String },
    amountCents: { ...cents, min: 1 },
    overdraftCents: cents,
    note: { type: String },
    effectiveDate: { type: String, required: true },
    journalIds: { type: [Schema.Types.ObjectId], required: true },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "transfers" },
);
// One transfer per key, also long after the stored answer is gone (D39).
transferSchema.index({ memberId: 1, idempotencyKey: 1 }, { unique: true });

const transferUsageSchema = new Schema<ITransferUsage>(
  {
    memberId: id,
    kind: { type: String, enum: Object.values(TransferKind), required: true },
    date: { type: String, required: true },
    sentCents: cents,
    count: cents,
  },
  { versionKey: false, collection: "transfer_usage" },
);
transferUsageSchema.index({ memberId: 1, kind: 1, date: 1 }, { unique: true });

const p2pRecipientSchema = new Schema<IP2pRecipient>(
  { memberId: id, recipientMemberId: id, firstTransferId: id, firstDayCents: { ...cents, required: false } },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "p2p_recipients" },
);
p2pRecipientSchema.index({ memberId: 1, recipientMemberId: 1 }, { unique: true });

const recipientConfirmationSchema = new Schema<IRecipientConfirmation>(
  {
    tokenHash: { type: String, required: true, unique: true },
    memberId: id,
    recipientMemberId: { type: Schema.Types.ObjectId, default: null },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "recipient_confirmations" },
);
recipientConfirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Transfer = (mongoose.models.Transfer as mongoose.Model<ITransfer>) || mongoose.model<ITransfer>("Transfer", transferSchema);
export const TransferUsage =
  (mongoose.models.TransferUsage as mongoose.Model<ITransferUsage>) || mongoose.model<ITransferUsage>("TransferUsage", transferUsageSchema);
export const P2pRecipient =
  (mongoose.models.P2pRecipient as mongoose.Model<IP2pRecipient>) || mongoose.model<IP2pRecipient>("P2pRecipient", p2pRecipientSchema);
export const RecipientConfirmation =
  (mongoose.models.RecipientConfirmation as mongoose.Model<IRecipientConfirmation>) ||
  mongoose.model<IRecipientConfirmation>("RecipientConfirmation", recipientConfirmationSchema);
