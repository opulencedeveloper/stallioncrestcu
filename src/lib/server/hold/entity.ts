import mongoose, { Schema } from "mongoose";
import { AuditActorType } from "../audit/enum";
import config from "../config";
import { randomCode } from "../utils/random-code";
import { HoldReason, HoldReleaseReason, HoldStatus, StaffHoldReason } from "./enum";
import { IHold } from "./interface";

const personSchema = new Schema({ type: { type: String, enum: Object.values(AuditActorType), required: true }, id: { type: String, default: null } }, { _id: false });

const holdSchema = new Schema<IHold>(
  {
    // Random, the only hold id outside the server (D68). Every hold placed
    // from Phase 6A on has one.
    publicId: { type: String, default: () => randomCode(config.accounts.publicIdAlphabet, config.staff.holds.publicIdLength) },
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    amountCents: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    reason: { type: String, enum: Object.values(HoldReason), required: true },
    status: { type: String, enum: Object.values(HoldStatus), required: true, default: HoldStatus.Active },
    note: { type: String, default: null },
    placedBy: { type: personSchema, required: true },
    releaseOn: { type: String, default: null },
    relatedId: { type: Schema.Types.ObjectId, default: null },
    endedBy: { type: personSchema, default: null },
    endedAt: { type: Date, default: null },
    // Staff holds only (D69, D70). The notes are for staff only.
    staffReason: { type: String, enum: Object.values(StaffHoldReason), default: undefined },
    availableAtPlacingCents: { type: Number, default: undefined, validate: Number.isSafeInteger },
    releaseReason: { type: String, enum: Object.values(HoldReleaseReason), default: undefined },
    releaseNote: { type: String, default: undefined },
  },
  { timestamps: true, collection: "holds" },
);
holdSchema.index({ accountId: 1, status: 1 });
holdSchema.index({ publicId: 1 }, { unique: true, partialFilterExpression: { publicId: { $type: "string" } } });
// The until dates of staff holds, for hold-release (D70).
holdSchema.index({ reason: 1, status: 1, releaseOn: 1 });

const Hold = (mongoose.models.Hold as mongoose.Model<IHold>) || mongoose.model<IHold>("Hold", holdSchema);

export default Hold;
