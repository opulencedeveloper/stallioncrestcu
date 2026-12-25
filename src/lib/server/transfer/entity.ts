import mongoose, { Schema } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { ReturnCode, TransferFailure } from "../external-transfer/enum";
import { TransferKind, TransferStatus, UsageKind } from "./enum";
import { IP2pRecipient, IRecipientConfirmation, ITransfer, ITransferUsage } from "./interface";

const id = { type: Schema.Types.ObjectId, required: true };
const cents = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };

const stepSchema = new Schema(
  {
    status: { type: String, enum: Object.values(TransferStatus), required: true },
    at: { type: Date, required: true },
    by: { type: new Schema({ type: { type: String, enum: Object.values(AuditActorType), required: true }, id: { type: String, default: null } }, { _id: false }), required: true },
  },
  { _id: false },
);
const date = { type: String };

const transferSchema = new Schema<ITransfer>(
  {
    reference: { type: String, required: true, unique: true },
    kind: { type: String, enum: Object.values(TransferKind), required: true },
    status: { type: String, enum: Object.values(TransferStatus), required: true },
    memberId: id,
    fromAccountId: { type: Schema.Types.ObjectId },
    toAccountId: { type: Schema.Types.ObjectId },
    recipientMemberId: { type: Schema.Types.ObjectId },
    recipientName: { type: String },
    amountCents: { ...cents, min: 1 },
    overdraftCents: cents,
    note: { type: String },
    effectiveDate: { type: String, required: true },
    journalIds: { type: [Schema.Types.ObjectId], required: true },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    // With another bank only, so no defaults: the others don't have them.
    linkedAccountId: { type: Schema.Types.ObjectId },
    bankName: { type: String },
    otherAccount: { type: new Schema({ name: { type: String, required: true }, maskedNumber: { type: String, required: true } }, { _id: false }) },
    businessDate: date,
    settlesOn: date,
    returnsOn: date,
    availableOn: date,
    otherBankResult: { type: String, enum: [...Object.values(ReturnCode), null] },
    returnCode: { type: String, enum: Object.values(ReturnCode) },
    failure: { type: String, enum: Object.values(TransferFailure) },
    holdId: { type: Schema.Types.ObjectId },
    history: { type: [stepSchema], default: undefined },
    completedAt: { type: Date },
    cancelKey: { type: String },
    // To a payee only (D53): kept as it was, the payee can go later.
    payeeId: { type: Schema.Types.ObjectId },
    billerName: { type: String },
    payeeAccount: {
      type: new Schema({ category: { type: String, required: true }, maskedNumber: { type: String, required: true }, nickname: { type: String, default: null } }, { _id: false }),
    },
    // Made by a schedule, for this date of it (D54).
    scheduleId: { type: Schema.Types.ObjectId },
    scheduledFor: date,
    // Abroad only (owner, 2026-12-25).
    foreign: {
      type: new Schema(
        {
          country: { type: String, required: true },
          currency: { type: String, required: true },
          swift: { type: String, required: true },
          rateMicros: { ...cents, min: 1 },
          recipientAmountMinor: cents,
        },
        { _id: false },
      ),
    },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "transfers" },
);
// One transfer per key, also long after the stored answer is gone (D39).
transferSchema.index({ memberId: 1, idempotencyKey: 1 }, { unique: true });
// The member's list, newest first, and what the jobs look for.
transferSchema.index({ memberId: 1, _id: -1 });
transferSchema.index({ status: 1, completedAt: 1 }, { partialFilterExpression: { linkedAccountId: { $exists: true } } });
transferSchema.index({ linkedAccountId: 1 }, { sparse: true });
transferSchema.index({ payeeId: 1 }, { sparse: true });
transferSchema.index({ scheduleId: 1, scheduledFor: 1 }, { sparse: true });
// What the jobs look for: every transfer that goes through steps (D50, D53).
transferSchema.index({ status: 1, completedAt: 1 }, { partialFilterExpression: { businessDate: { $exists: true } }, name: "stepped_status_completedAt" });

const transferUsageSchema = new Schema<ITransferUsage>(
  {
    memberId: id,
    kind: { type: String, enum: [...Object.values(TransferKind), ...Object.values(UsageKind)], required: true },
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
