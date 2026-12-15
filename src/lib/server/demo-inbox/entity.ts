import mongoose, { Schema } from "mongoose";
import { EmailTemplate, EmailTransport } from "./enum";
import { IEmailOutbox } from "./interface";

// Every email the app "sends" (Q4: log-only transport everywhere). The demo
// inbox page reads its own browser's messages from here (Q10).
const emailOutboxSchema = new Schema<IEmailOutbox>(
  {
    to: { type: String, required: true, lowercase: true, trim: true },
    template: { type: String, enum: Object.values(EmailTemplate), required: true },
    subject: { type: String, required: true },
    text: { type: String, required: true },
    transport: { type: String, enum: Object.values(EmailTransport), required: true },
    inboxTokenHash: { type: String, default: null },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "email_outbox" },
);

emailOutboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
emailOutboxSchema.index({ inboxTokenHash: 1, createdAt: -1 });

const EmailOutbox =
  (mongoose.models.EmailOutbox as mongoose.Model<IEmailOutbox>) ||
  mongoose.model<IEmailOutbox>("EmailOutbox", emailOutboxSchema);

export default EmailOutbox;
