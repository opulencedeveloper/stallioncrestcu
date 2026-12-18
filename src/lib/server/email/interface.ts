import { EmailFailure, EmailResult, EmailTemplate, EmailTransport } from "./enum";

// One email as it goes out: plain text and HTML from the same paragraphs.
export interface IEmailContent {
  subject: string;
  text: string;
  html: string;
}

export interface IEmailOutbox {
  template: EmailTemplate;
  // Masked: "j***@example.com".
  to: string;
  transport: EmailTransport;
  result: EmailResult;
  reason: EmailFailure | null;
  createdAt: Date;
  // MongoDB removes the record then (30 days).
  expiresAt: Date;
  // Only in the test and walkthrough databases, so tests can read them (D48).
  recipient?: string;
  subject?: string;
  text?: string;
  html?: string;
}

// How many emails went to Resend on a UTC day, the day Resend counts by.
export interface IEmailDay {
  date: string;
  count: number;
}

export type EmailSendResult = { sent: true } | { sent: false; reason: EmailFailure };
