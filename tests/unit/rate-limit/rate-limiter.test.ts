import { describe, expect, it } from "vitest";
import RateLimit from "@/lib/server/rate-limit/entity";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import config from "@/lib/server/config";

describe("MongoDB rate limiter (Q2, C5)", () => {
  it("allows the limit, then answers 429 with Retry-After", async () => {
    const { limit } = config.security.rateLimits.signInAccount;
    for (let i = 0; i < limit; i++) {
      expect((await rateLimiter.byAccount(RateLimitBucket.SignInAccount, "a@example.com")).valid).toBe(true);
    }
    const blocked = await rateLimiter.byAccount(RateLimitBucket.SignInAccount, "a@example.com");
    expect(blocked.valid).toBe(false);
    if (!blocked.valid) {
      expect(blocked.response.status).toBe(429);
      expect(Number(blocked.response.headers.get("retry-after"))).toBeGreaterThan(0);
    }
    // Another account has its own window.
    expect((await rateLimiter.byAccount(RateLimitBucket.SignInAccount, "b@example.com")).valid).toBe(true);
  });

  it("counts atomically: parallel requests never lose a count", async () => {
    const results = await Promise.all(
      Array.from({ length: 40 }, () => rateLimiter.byAccount(RateLimitBucket.Refresh, "parallel")),
    );
    const allowed = results.filter((r) => r.valid).length;
    expect(allowed).toBe(Math.min(40, config.security.rateLimits.refresh.limit));
    const doc = await RateLimit.findOne({ key: /^refresh:/ }).lean();
    expect(doc!.count).toBe(40);
  });

  it("starts a new window once the old one is over", async () => {
    for (let i = 0; i < 11; i++) await rateLimiter.byAccount(RateLimitBucket.SignInAccount, "c@example.com");
    await RateLimit.collection.updateMany({}, { $set: { resetAt: new Date(Date.now() - 1000) } });
    expect((await rateLimiter.byAccount(RateLimitBucket.SignInAccount, "c@example.com")).valid).toBe(true);
  });

  it("stores no email: account keys are hashed, and windows expire by TTL", async () => {
    await rateLimiter.byAccount(RateLimitBucket.SignInAccount, "secret.person@example.com");
    const doc = await RateLimit.findOne().lean();
    expect(doc!.key).not.toContain("example.com");
    const indexes = await RateLimit.collection.indexes();
    expect(indexes.find((i) => i.key.resetAt === 1)?.expireAfterSeconds).toBe(0);
  });
});
