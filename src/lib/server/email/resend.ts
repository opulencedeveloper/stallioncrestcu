import config from "../config";
import { EmailFailure } from "./enum";
import { EmailSendResult, IEmailContent } from "./interface";
import { emailLogo } from "./logo";

interface Attempt {
  result: EmailSendResult;
  // Worth one more try with the same key.
  retry: boolean;
  waitMs?: number;
}

const failed = (reason: EmailFailure, retry = false, waitMs?: number): Attempt => ({ result: { sent: false, reason }, retry, waitMs });

// Resend's HTTPS API (https://resend.com/docs/api-reference/emails/send-email,
// read 2026-12-16). Nothing from an answer is logged or kept: only which
// EmailFailure it was.
class Resend {
  // One more try after a time-out, a network error, a 5xx, a rate limit or
  // an answer we can't read. It carries the same Idempotency-Key and the
  // same body, so if the first one did arrive, Resend answers with its
  // result and doesn't send a second email.
  async send(to: string, { subject, text, html }: IEmailContent, idempotencyKey: string): Promise<EmailSendResult> {
    const body = JSON.stringify({ from: config.email.from, to: [to], subject, text, html, attachments: [emailLogo] });
    const first = await this.attempt(body, idempotencyKey);
    if (!first.retry) return first.result;
    await new Promise((resolve) => setTimeout(resolve, first.waitMs ?? config.email.resend.retryAfterMs));
    return (await this.attempt(body, idempotencyKey)).result;
  }

  private async attempt(body: string, idempotencyKey: string): Promise<Attempt> {
    const { url, timeoutMs, userAgent, maxWaitMs } = config.email.resend;
    let status: number;
    let answer: unknown;
    let retryAfter: string | null;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.email.apiKey}`,
          "Content-Type": "application/json",
          "User-Agent": userAgent,
          "Idempotency-Key": idempotencyKey,
        },
        body,
        redirect: "error",
        // Covers the answer's body too.
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = response.status;
      retryAfter = response.headers.get("retry-after");
      answer = await response.text().then((value) => {
        try {
          return JSON.parse(value) as unknown;
        } catch {
          return null;
        }
      });
    } catch {
      return failed(EmailFailure.NoAnswer, true);
    }

    const { id, name } = (answer !== null && typeof answer === "object" ? answer : {}) as { id?: unknown; name?: unknown };
    if (status >= 200 && status < 300) {
      return typeof id === "string" && id ? { result: { sent: true }, retry: false } : failed(EmailFailure.UnreadableAnswer, true);
    }
    if (status === 429) {
      if (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded") return failed(EmailFailure.QuotaUsedUp);
      const seconds = Number(retryAfter);
      return failed(EmailFailure.RateLimited, true, Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, maxWaitMs) : undefined);
    }
    // The first try is still running over there.
    if (status === 409 && name === "concurrent_idempotent_requests") return failed(EmailFailure.ServiceError, true);
    return status >= 500 ? failed(EmailFailure.ServiceError, true) : failed(EmailFailure.Refused);
  }
}

export const resend = new Resend();
