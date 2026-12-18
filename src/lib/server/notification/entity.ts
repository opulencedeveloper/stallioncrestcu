import mongoose, { Schema } from "mongoose";
import { SessionSubjectType } from "../session/enum";
import { AlertEmailState, NotificationKind } from "./enum";
import { INotification } from "./interface";

const notificationSchema = new Schema<INotification>(
  {
    subjectType: { type: String, enum: Object.values(SessionSubjectType), required: true },
    subjectId: { type: Schema.Types.ObjectId, required: true },
    kind: { type: String, enum: Object.values(NotificationKind), required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    email: {
      type: new Schema(
        {
          state: { type: String, enum: Object.values(AlertEmailState), required: true },
          tries: { type: Number, required: true, min: 0 },
          claimedUntil: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: undefined,
    },
  },
  { versionKey: false, collection: "notifications" },
);

notificationSchema.index({ subjectType: 1, subjectId: 1, createdAt: -1 });
// What the job runs still have to email.
notificationSchema.index({ "email.state": 1, _id: 1 }, { partialFilterExpression: { "email.state": AlertEmailState.Due } });

const Notification =
  (mongoose.models.Notification as mongoose.Model<INotification>) ||
  mongoose.model<INotification>("Notification", notificationSchema);

export default Notification;
