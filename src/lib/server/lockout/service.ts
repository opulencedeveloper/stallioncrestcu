import crypto from "node:crypto";
import config from "../config";
import { SessionSubjectType } from "../session/enum";
import SignInLock from "./entity";
import { ISignInLock, SignInAttempt } from "./interface";

const DUPLICATE_KEY = 11000;

// Locks sign-in for an email after too many failures (architecture.md §5.4,
// D27). Every try is counted before the password or code is checked, in one
// atomic update, so twenty guesses sent at once still get only five tries.
// Nothing here knows whether the email has an account.
class LockoutService {
  // Counts a try. While locked nothing is counted, so more failures never
  // extend the lock.
  public async begin(subjectType: SessionSubjectType, email: string, retried = false): Promise<SignInAttempt> {
    const { maxFailures, windowMs, lockMs } = config.lockout;
    const key = this.key(subjectType, email);
    const id = crypto.randomUUID();
    const now = new Date();
    const isLocked = { $gt: ["$lockedUntil", now] };
    const isLockOver = { $and: [{ $ne: [{ $ifNull: ["$lockedUntil", null] }, null] }, { $lte: ["$lockedUntil", now] }] };
    const recentTries = {
      $filter: {
        input: { $ifNull: ["$tries", []] },
        as: "entry",
        cond: { $gt: ["$$entry.at", new Date(now.getTime() - windowMs)] },
      },
    };
    try {
      const doc = (await SignInLock.collection.findOneAndUpdate(
        { key },
        [
          {
            $set: {
              tries: {
                $cond: [
                  isLocked,
                  "$tries",
                  // A lock that has run out starts a clean count.
                  { $concatArrays: [{ $cond: [isLockOver, [], recentTries] }, [{ id, at: now }]] },
                ],
              },
            },
          },
          {
            $set: {
              lockedUntil: {
                $cond: [
                  isLocked,
                  "$lockedUntil",
                  { $cond: [{ $gte: [{ $size: "$tries" }, maxFailures] }, new Date(now.getTime() + lockMs), null] },
                ],
              },
              expiresAt: new Date(now.getTime() + windowMs + lockMs),
            },
          },
        ],
        { upsert: true, returnDocument: "after" },
      )) as unknown as ISignInLock;
      const allowed = doc.tries.some((entry) => entry.id === id);
      return { id, key, allowed, locks: allowed && doc.tries.length >= maxFailures };
    } catch (error) {
      // Two first tries for an email can race to insert the counter.
      if (!retried && (error as { code?: number }).code === DUPLICATE_KEY) return this.begin(subjectType, email, true);
      throw error;
    }
  }

  // Gives a try back: the password was right, but the sign-in isn't
  // complete (a code or an email check is still to come). Other failures
  // stay counted, so a right password never buys more code guesses.
  public async release(attempt: SignInAttempt) {
    if (!attempt.allowed) return;
    await SignInLock.collection.updateOne({ key: attempt.key }, [
      { $set: { tries: { $filter: { input: "$tries", as: "entry", cond: { $ne: ["$$entry.id", attempt.id] } } } } },
      { $set: { lockedUntil: { $cond: [{ $gte: [{ $size: "$tries" }, config.lockout.maxFailures] }, "$lockedUntil", null] } } },
    ]);
  }

  // After a completed sign-in or a password reset.
  public async clear(subjectType: SessionSubjectType, email: string) {
    await SignInLock.deleteOne({ key: this.key(subjectType, email) });
  }

  private key(subjectType: SessionSubjectType, email: string) {
    return `${subjectType}:${crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;
  }
}

export const lockoutService = new LockoutService();
