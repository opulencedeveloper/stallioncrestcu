import mongoose, { Schema } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { TransferKind } from "../transfer/enum";
import { ScheduleAction, ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleSkipReason, ScheduleStatus } from "./enum";
import { IScheduleDate, ISchedule } from "./interface";

const scheduleSchema = new Schema<ISchedule>(
  {
    publicId: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    kind: { type: String, enum: Object.values(TransferKind), required: true },
    fromAccountId: Schema.Types.ObjectId,
    toAccountId: Schema.Types.ObjectId,
    recipientMemberId: Schema.Types.ObjectId,
    recipientName: String,
    note: String,
    linkedAccountId: Schema.Types.ObjectId,
    payeeId: Schema.Types.ObjectId,
    otherName: { type: String, default: null },
    amountCents: { type: Number, required: true, min: 1 },
    frequency: { type: String, enum: Object.values(ScheduleFrequency), required: true },
    // A number from 1 to 28, or "last".
    monthDay: Schema.Types.Mixed,
    end: {
      type: { type: String, enum: Object.values(ScheduleEndType), required: true },
      count: Number,
      date: String,
    },
    startDate: { type: String, required: true },
    nextDate: { type: String, default: null },
    datesRun: { type: Number, required: true, default: 0 },
    status: { type: String, enum: Object.values(ScheduleStatus), required: true },
    slot: { type: Number, min: 1 },
    // Raised by every change, skip, cancel and date, so two of them at once
    // can't both win (D54).
    revision: { type: Number, required: true, default: 0 },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    changeKeys: { type: [String], default: [] },
    history: [
      {
        _id: false,
        action: { type: String, enum: Object.values(ScheduleAction), required: true },
        at: { type: Date, required: true },
        by: { type: { type: String, enum: Object.values(AuditActorType), required: true }, id: { type: String, default: null } },
        date: String,
      },
    ],
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false }, collection: "schedules" },
);
scheduleSchema.index({ memberId: 1, idempotencyKey: 1 }, { unique: true });
// The limit of 25 active ones holds under parallel requests (D54).
scheduleSchema.index({ memberId: 1, slot: 1 }, { unique: true, partialFilterExpression: { slot: { $exists: true } } });
scheduleSchema.index({ memberId: 1, createdAt: -1 });
// What the job looks at.
scheduleSchema.index({ status: 1, nextDate: 1 });
// Removing a linked account or payee asks whether an active one uses it.
scheduleSchema.index({ linkedAccountId: 1, status: 1 }, { partialFilterExpression: { linkedAccountId: { $exists: true } } });
scheduleSchema.index({ payeeId: 1, status: 1 }, { partialFilterExpression: { payeeId: { $exists: true } } });

const scheduleDateSchema = new Schema<IScheduleDate>(
  {
    scheduleId: { type: Schema.Types.ObjectId, required: true },
    memberId: { type: Schema.Types.ObjectId, required: true },
    date: { type: String, required: true },
    ranAt: { type: Date, required: true },
    result: { type: String, enum: Object.values(ScheduleDateResult), required: true },
    reason: { type: String, enum: Object.values(ScheduleSkipReason) },
    transferId: Schema.Types.ObjectId,
    idempotencyKey: { type: String, required: true },
  },
  { versionKey: false, collection: "schedule_dates" },
);
// One result per date, whatever runs at once.
scheduleDateSchema.index({ scheduleId: 1, date: 1 }, { unique: true });

export const Schedule = (mongoose.models.Schedule as mongoose.Model<ISchedule>) || mongoose.model<ISchedule>("Schedule", scheduleSchema);
export const ScheduleDate = (mongoose.models.ScheduleDate as mongoose.Model<IScheduleDate>) || mongoose.model<IScheduleDate>("ScheduleDate", scheduleDateSchema);
