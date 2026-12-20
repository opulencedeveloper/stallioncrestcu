import mongoose, { ClientSession, Schema, Types } from "mongoose";

interface IJournalClaim {
  _id: Types.ObjectId;
  writes: number;
}

// One document per journal that a reversal or a dispute was made for
// (D75, D76). Both raise its counter in their transaction, so they write
// the same document and one of two at once is aborted and starts over:
// under snapshot isolation each would otherwise miss the other. Holds no
// money.
const journalClaimSchema = new Schema<IJournalClaim>({ writes: { type: Number, required: true, default: 0 } }, { collection: "journal_claims", versionKey: false });

export const JournalClaim = (mongoose.models.JournalClaim as mongoose.Model<IJournalClaim>) || mongoose.model<IJournalClaim>("JournalClaim", journalClaimSchema);

export async function claimJournal(journalId: Types.ObjectId | string, session: ClientSession) {
  await JournalClaim.updateOne({ _id: journalId }, { $inc: { writes: 1 } }, { session, upsert: true });
}
