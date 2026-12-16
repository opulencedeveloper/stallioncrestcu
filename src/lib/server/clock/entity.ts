import mongoose, { Schema } from "mongoose";
import { IClock } from "./interface";

// Not in database-setup.ts: it exists only once a script moved the clock.
const clockSchema = new Schema<IClock>({ _id: { type: String, required: true }, offsetMs: { type: Number, required: true, min: 0, validate: Number.isSafeInteger } }, { versionKey: false, collection: "clock" });

const ClockRecord = (mongoose.models.Clock as mongoose.Model<IClock>) || mongoose.model<IClock>("Clock", clockSchema);

export default ClockRecord;
