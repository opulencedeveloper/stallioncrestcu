import mongoose, { Schema } from "mongoose";
import { IDevice } from "./interface";

const deviceSchema = new Schema<IDevice>(
  {
    memberId: { type: Schema.Types.ObjectId, required: true },
    deviceIdHash: { type: String, required: true },
    label: { type: String, required: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "devices" },
);

deviceSchema.index({ memberId: 1, deviceIdHash: 1 }, { unique: true });

const Device =
  (mongoose.models.Device as mongoose.Model<IDevice>) || mongoose.model<IDevice>("Device", deviceSchema);

export default Device;
