import mongoose, { Schema } from "mongoose";
import { CardStatus } from "./enum";
import { ICard } from "./interface";

const cardSchema = new Schema<ICard>(
  {
    publicId: { type: String, required: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    accountId: { type: Schema.Types.ObjectId, required: true },
    last4: { type: String, required: true, match: /^\d{4}$/ },
    expMonth: { type: Number, required: true, min: 1, max: 12 },
    expYear: { type: Number, required: true },
    nameOnCard: { type: String, required: true },
    status: { type: String, enum: Object.values(CardStatus), required: true },
    current: { type: Boolean },
    pinHash: { type: String, default: null, select: false },
    pinSetAt: { type: Date, default: null },
    replacesCardId: { type: Schema.Types.ObjectId, default: null },
    replacedById: { type: Schema.Types.ObjectId, default: null },
    lostAt: { type: Date, default: null },
    revision: { type: Number, required: true, default: 0 },
    createdAt: { type: Date, required: true },
  },
  {
    versionKey: false,
    collection: "cards",
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.pinHash;
        return ret;
      },
    },
  },
);

cardSchema.index({ publicId: 1 }, { unique: true });
// Exactly one card that isn't lost per checking account (D56): of two
// replacements made at once, one can commit.
cardSchema.index({ accountId: 1 }, { unique: true, partialFilterExpression: { current: true } });
// A new card's last 4 is never one of an earlier card of the member.
cardSchema.index({ memberId: 1, last4: 1 }, { unique: true });
cardSchema.index({ memberId: 1, createdAt: -1 });

const Card = (mongoose.models.Card as mongoose.Model<ICard>) || mongoose.model<ICard>("Card", cardSchema);

export default Card;
