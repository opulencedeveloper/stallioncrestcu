import mongoose, { Schema } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { makeAppendOnly } from "../utils/append-only";
import { Currency, EntrySide, JournalType } from "./enum";
import { IJournal, ILedgerEntry } from "./interface";

const journalSchema = new Schema<IJournal>(
  {
    reference: { type: String, required: true, unique: true },
    type: { type: String, enum: Object.values(JournalType), required: true },
    memo: { type: String, required: true },
    currency: { type: String, enum: Object.values(Currency), required: true },
    postedAt: { type: Date, required: true },
    effectiveDate: { type: String, required: true },
    initiator: {
      type: new Schema({ type: { type: String, enum: Object.values(AuditActorType), required: true }, id: { type: String, default: null } }, { _id: false }),
      required: true,
    },
    idempotencyKey: { type: String, required: true, unique: true },
    contentHash: { type: String, required: true },
    entryCount: { type: Number, required: true },
    reversesJournalId: { type: Schema.Types.ObjectId, ref: "Journal" },
    relatedId: { type: Schema.Types.ObjectId },
    requestId: { type: String, default: null },
  },
  { versionKey: false, collection: "journals" },
);
// A journal can be reversed once.
journalSchema.index({ reversesJournalId: 1 }, { unique: true, sparse: true });
makeAppendOnly(journalSchema, "journals");

const ledgerEntrySchema = new Schema<ILedgerEntry>(
  {
    journalId: { type: Schema.Types.ObjectId, ref: "Journal", required: true },
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    side: { type: String, enum: Object.values(EntrySide), required: true },
    amountCents: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    accountVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    balanceAfterCents: { type: Number, required: true, validate: Number.isSafeInteger },
    effectiveDate: { type: String, required: true },
    description: { type: String },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "ledger_entries" },
);
// Two writers that read the same version can't both commit.
ledgerEntrySchema.index({ accountId: 1, accountVersion: 1 }, { unique: true });
ledgerEntrySchema.index({ accountId: 1, effectiveDate: 1, accountVersion: 1 });
ledgerEntrySchema.index({ journalId: 1 });
makeAppendOnly(ledgerEntrySchema, "ledger_entries");

export const Journal = (mongoose.models.Journal as mongoose.Model<IJournal>) || mongoose.model<IJournal>("Journal", journalSchema);
export const LedgerEntry =
  (mongoose.models.LedgerEntry as mongoose.Model<ILedgerEntry>) || mongoose.model<ILedgerEntry>("LedgerEntry", ledgerEntrySchema);
