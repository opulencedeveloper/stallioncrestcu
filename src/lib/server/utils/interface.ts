import { NextRequest, NextResponse } from "next/server";
import { MessageResponse } from "./enum";

export interface CustomHttpResponse<T = unknown> {
  status: number;
  message: MessageResponse;
  description: string;
  data: T;
}

export type Handler<C = unknown> = (req: NextRequest, context: C) => Promise<Response>;

export type LogMetadata = Record<string, unknown>;

// Who made the request and from where; filled once per request by
// utils.withErrorHandling and read by the logger and the audit log.
export interface IRequestContext {
  requestId: string;
  ip: string;
  userAgent: string;
}

// Every guard (validation, rate limit, CSRF, session) answers in this
// shape, so route handlers read as a list of checks.
export type GuardCheck = { valid: true } | { valid: false; response: NextResponse };

export type ValueCheck<T> = { valid: true; value: T } | { valid: false; response: NextResponse };

export interface IEmailMessage {
  to: string;
  template: string;
  subject: string;
  text: string;
  // Ties the message to the demo inbox of the browser that caused it.
  inboxTokenHash?: string | null;
}
