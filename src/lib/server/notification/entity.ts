import mongoose, { Schema } from "mongoose";
import { SessionSubjectType } from "../session/enum";
import { AlertEmailState, NotificationKind, NotificationLinkType } from "./enum";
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
    link: {
      type: new Schema(
        {
          type: { type: String, enum: Object.values(NotificationLinkType), required: true },
          id: { type: String, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    journalId: { type: Schema.Types.ObjectId, default: null },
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
// The center pages by _id, newest first, and counts what is unread (D55).
notificationSchema.index({ subjectType: 1, subjectId: 1, _id: -1 });
notificationSchema.index({ subjectType: 1, subjectId: 1, readAt: 1 });
// ledger:verify finds each money notification's journal.
notificationSchema.index({ journalId: 1 }, { partialFilterExpression: { journalId: { $type: "objectId" } } });
// What the job runs still have to email.
notificationSchema.index({ "email.state": 1, _id: 1 }, { partialFilterExpression: { "email.state": AlertEmailState.Due } });

const Notification =
  (mongoose.models.Notification as mongoose.Model<INotification>) ||
  mongoose.model<INotification>("Notification", notificationSchema);

export default Notification;
