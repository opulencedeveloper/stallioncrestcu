import { NextRequest } from "next/server";
import config from "../config";
import RateLimit from "../rate-limit/entity";
import { connectDB } from "./db";
import { utils } from "./index";
import { MessageResponse, RateLimitBucket } from "./enum";
import { GuardCheck } from "./interface";

const DUPLICATE_KEY = 11000;

// Fixed-window request limits in MongoDB (Q2, CONVENTIONS.md C5). Each
// request is one atomic upsert: the window is started or counted in a
// single update, so parallel requests on any server never lose a count.
class RateLimiter {
  // Counts a request from this client (its address) against a bucket.
  public async byClient(req: NextRequest, bucket: RateLimitBucket): Promise<GuardCheck> {
    return this.take(bucket, utils.clientAddress(req));
  }

  // Counts a request against a bucket for one account, e.g. an email. The
  // subject is hashed so no email is stored in the counters.
  public async byAccount(bucket: RateLimitBucket, subject: string): Promise<GuardCheck> {
    return this.take(bucket, utils.sha256(subject.toLowerCase()));
  }

  // Starts an account's window over. Only for someone who has just proved
  // they own the account (a completed password reset, D27).
  public async resetAccount(bucket: RateLimitBucket, subject: string) {
    await RateLimit.deleteOne({ key: `${bucket}:${utils.sha256(subject.toLowerCase())}` });
  }

  private async take(bucket: RateLimitBucket, subject: string): Promise<GuardCheck> {
    const { limit, windowMs } = config.security.rateLimits[bucket];
    await connectDB();
    const window = await this.count(`${bucket}:${subject}`, windowMs);
    if (window.count <= limit) return { valid: true };

    const retryAfterSeconds = Math.max(1, Math.ceil((window.resetAt.getTime() - Date.now()) / 1000));
    const response = utils.customResponse({
      status: 429,
      message: MessageResponse.Error,
      description: "Too many attempts. Please wait a few minutes and try again.",
      data: { retryAfterSeconds },
    });
    response.headers.set("Retry-After", String(retryAfterSeconds));
    return { valid: false, response };
  }

  // An update pipeline: inside a live window the count goes up by one;
  // otherwise (no document, or the window is over) a new window starts at 1.
  private async count(key: string, windowMs: number, retried = false): Promise<{ count: number; resetAt: Date }> {
    const now = new Date();
    const newResetAt = new Date(now.getTime() + windowMs);
    const live = { $gt: ["$resetAt", now] };
    try {
      const doc = await RateLimit.collection.findOneAndUpdate(
        { key },
        [
          {
            $set: {
              count: { $cond: [live, { $add: ["$count", 1] }, 1] },
              resetAt: { $cond: [live, "$resetAt", newResetAt] },
            },
          },
        ],
        { upsert: true, returnDocument: "after" },
      );
      return { count: doc!.count as number, resetAt: doc!.resetAt as Date };
    } catch (error) {
      // Two first requests for a key can race to insert it; the loser
      // counts against the window the winner just started.
      if (!retried && (error as { code?: number }).code === DUPLICATE_KEY) {
        return this.count(key, windowMs, true);
      }
      throw error;
    }
  }
}

export const rateLimiter = new RateLimiter();
