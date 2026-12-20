import mongoose, { Schema } from "mongoose";
import { AuditActorType } from "../audit/enum";
import config from "../config";
import { JournalType } from "../ledger/enum";
import { StaffRole } from "../staff/enum";
import { randomCode } from "../utils/random-code";
import { DisputeAction, DisputeReason, DisputeStatus } from "./enum";
import { IDispute } from "./interface";

const stepSchema = new Schema(
  {
    action: { type: String, enum: Object.values(DisputeAction), required: true },
    at: { type: Date, required: true },
    by: {
      type: new Schema({ type: { type: String, enum: Object.values(AuditActorType), required: true }, id: { type: String, default: null }, role: { type: String, enum: [...Object.values(StaffRole), null], default: null } }, { _id: false }),
      required: true,
    },
    reason: { type: String, default: null },
    note: { type: String, default: null },
  },
  { _id: false },
);

const cents = { type: Number, validate: Number.isSafeInteger };
// Set only once a dispute is resolved for the credit union with credit.
const maybeCents = { type: Number, default: null, validate: (value: number | null) => value === null || Number.isSafeInteger(value) };

// A member's dispute of one debit (D76) and what staff decided (D77).
// Changed only with its revision, so two actions at once give one result.
const disputeSchema = new Schema<IDispute>(
  {
    publicId: { type: String, required: true, default: () => randomCode(config.accounts.publicIdAlphabet, config.disputes.publicIdLength) },
    memberId: { type: Schema.Types.ObjectId, ref: "Member", required: true },
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    journalId: { type: Schema.Types.ObjectId, ref: "Journal", required: true },
    journalReference: { type: String, required: true },
    journalType: { type: String, enum: Object.values(JournalType), required: true },
    entryId: { type: Schema.Types.ObjectId, ref: "LedgerEntry", required: true },
    counts: { type: Boolean, default: undefined },
    entryAmountCents: { ...cents, required: true, min: 1 },
    entryDate: { type: String, required: true },
    entryText: { type: String, required: true },
    amountCents: { ...cents, required: true, min: 1 },
    reason: { type: String, enum: Object.values(DisputeReason), required: true },
    description: { type: String, required: true },
    status: { type: String, enum: Object.values(DisputeStatus), required: true },
    slot: { type: Number, default: undefined },
    submittedOn: { type: String, required: true },
    provisionalCents: { ...cents, required: true, default: 0, min: 0 },
    provisionalJournalId: { type: Schema.Types.ObjectId, ref: "Journal", default: null },
    resolutionJournalId: { type: Schema.Types.ObjectId, ref: "Journal", default: null },
    takenBackCents: { ...maybeCents, min: 0 },
    shortfallCents: { ...maybeCents, min: 0 },
    availableAtResolutionCents: maybeCents,
    resolvedAt: { type: Date, default: null },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    revision: { type: Number, required: true, default: 0 },
    history: { type: [stepSchema], default: [] },
  },
  { timestamps: true, collection: "disputes" },
);
disputeSchema.index({ publicId: 1 }, { unique: true });
// One dispute that counts per entry, for good (owner, 2026-12-20).
disputeSchema.index({ entryId: 1 }, { unique: true, partialFilterExpression: { counts: true } });
// At most 10 open per member, under parallel requests (as D51).
disputeSchema.index({ memberId: 1, slot: 1 }, { unique: true, partialFilterExpression: { slot: { $type: "number" } } });
disputeSchema.index({ memberId: 1, idempotencyKey: 1 }, { unique: true });
disputeSchema.index({ status: 1, createdAt: 1 });
disputeSchema.index({ memberId: 1, createdAt: -1 });
disputeSchema.index({ journalId: 1 });

export const Dispute = (mongoose.models.Dispute as mongoose.Model<IDispute>) || mongoose.model<IDispute>("Dispute", disputeSchema);
