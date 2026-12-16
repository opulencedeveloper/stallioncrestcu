import mongoose, { Schema } from "mongoose";
import { EmailFailure, EmailResult, EmailTemplate, EmailTransport } from "./enum";
import { IEmailDay, IEmailOutbox } from "./interface";

// What happened to each email (D48): never its text, a code or the full
// address, except in the test and walkthrough databases.
const emailOutboxSchema = new Schema<IEmailOutbox>(
  {
    template: { type: String, enum: Object.values(EmailTemplate), required: true },
    to: { type: String, required: true },
    transport: { type: String, enum: Object.values(EmailTransport), required: true },
    result: { type: String, enum: Object.values(EmailResult), required: true },
    reason: { type: String, enum: [...Object.values(EmailFailure), null], default: null },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    recipient: { type: String, lowercase: true, trim: true },
    subject: { type: String },
    text: { type: String },
    html: { type: String },
  },
  { versionKey: false, collection: "email_outbox" },
);

emailOutboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const emailDaySchema = new Schema<IEmailDay>(
  { date: { type: String, required: true, unique: true }, count: { type: Number, required: true } },
  { versionKey: false, collection: "email_days" },
);

const EmailOutbox =
  (mongoose.models.EmailOutbox as mongoose.Model<IEmailOutbox>) ||
  mongoose.model<IEmailOutbox>("EmailOutbox", emailOutboxSchema);

export const EmailDay =
  (mongoose.models.EmailDay as mongoose.Model<IEmailDay>) || mongoose.model<IEmailDay>("EmailDay", emailDaySchema);

export default EmailOutbox;
