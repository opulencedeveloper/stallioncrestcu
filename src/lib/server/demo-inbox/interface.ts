import { EmailTemplate, EmailTransport } from "./enum";

export interface IEmailOutbox {
  to: string;
  template: EmailTemplate;
  subject: string;
  text: string;
  transport: EmailTransport;
  // SHA-256 of the demo inbox cookie of the browser whose request caused
  // this message; null for messages no browser may read.
  inboxTokenHash: string | null;
  createdAt: Date;
  // MongoDB removes the message then (30 days).
  expiresAt: Date;
}

// One message as the demo inbox shows it.
export interface IDemoInboxMessageDto {
  id: string;
  to: string;
  subject: string;
  text: string;
  sentAt: string;
}
