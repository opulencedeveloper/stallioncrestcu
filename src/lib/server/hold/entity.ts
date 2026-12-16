import mongoose, { Schema } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { HoldReason, HoldStatus } from "./enum";
import { IHold } from "./interface";

const personSchema = new Schema({ type: { type: String, enum: Object.values(AuditActorType), required: true }, id: { type: String, default: null } }, { _id: false });

const holdSchema = new Schema<IHold>(
  {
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
  },
  { timestamps: true, collection: "holds" },
);
holdSchema.index({ accountId: 1, status: 1 });

const Hold = (mongoose.models.Hold as mongoose.Model<IHold>) || mongoose.model<IHold>("Hold", holdSchema);

export default Hold;
