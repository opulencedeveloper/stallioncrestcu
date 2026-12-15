import "server-only";

// The only place environment variables are read (CONVENTIONS.md §7).
// Read lazily so a missing variable fails the request that needs it,
// not `next build` (which imports route modules without runtime env).
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const MINUTE_MS = 60_000;

const config = {
  isProduction: process.env.NODE_ENV === "production",
  app: {
    name: "Stallion Crest Credit Union",
    shortName: "Stallion Crest",
    get url() {
      return requireEnv("APP_URL");
    },
    // Where members land after signing in, unless sign-in was started from
    // another page (`redirectTo`).
    afterSignInPath: "/dashboard",
    signInPath: "/sign-in",
    redirectToParam: "redirectTo",
    // Pages only signed-in members can open (see src/proxy.ts).
    memberPaths: ["/dashboard"],
    // Pages a signed-in member is sent away from, to the dashboard.
    signedOutOnlyPaths: ["/sign-in", "/sign-up"],
  },
  db: {
    get uri() {
      return requireEnv("MONGODB_URI");
    },
    // The database name is separate from the URI, so dev, test and
    // walkthrough share one URI and switching to Atlas is an env change only.
    get name() {
      return requireEnv("MONGODB_DB_NAME");
    },
    serverSelectionTimeoutMs: 10_000,
    // Transactions that lose a write conflict are retried this many times
    // by db.withTransaction (with jitter), on top of the driver's own retry.
    transactionRetries: 5,
    transactionRetryBaseMs: 20,
  },
  // Demo safeguards (PROJECT_SPEC.md). Never weaken these.
  demo: {
    bannerText: "Demo project. Not a real bank. No real money.",
    // Prefix 99 is outside every valid ABA range and the number fails the
    // ABA checksum, so it can never be a real bank's (architecture.md D3).
    routingNumber: "990000001",
    routingLabel: "DEMO",
    // "DEMO-XXXX-XXXX": letters and digits, never a 9-digit SSN-shaped
    // number (architecture.md D1).
    demoIdPrefix: "DEMO",
    demoIdAlphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
    demoIdGroupLength: 4,
    demoIdGroups: 2,
    // Fictional US phone numbers: 555-0100 to 555-0199.
    phonePattern: /^\(?([2-9]\d{2})\)?[\s.-]?555[\s.-]?(01\d{2})$/,
    minAgeYears: 18,
    maxAgeYears: 120,
  },
  jwt: {
    get secret() {
      const secret = requireEnv("JWT_SECRET");
      if (secret.length < 32) {
        throw new Error("JWT_SECRET must be at least 32 characters");
      }
      return new TextEncoder().encode(secret);
    },
    issuer: "stallioncrestcu",
    // Short access tokens: a stolen one is useful for minutes only, and
    // every request also checks the session in the database.
    accessTokenSeconds: 10 * 60,
  },
  session: {
    member: {
      // Signed out after this long without a request or refresh (Q16).
      idleTimeoutMs: 30 * MINUTE_MS,
      // Signed out this long after sign-in, whatever the activity (Q16).
      absoluteLifetimeMs: 12 * 60 * MINUTE_MS,
    },
    // Two tabs refreshing at once both present the same refresh token; the
    // loser gets a 401 without the session being revoked, if it comes within
    // this window. Later reuse of a rotated token revokes the family.
    refreshReuseGraceMs: 10_000,
    refreshTokenBytes: 32,
    // How many rotated refresh token hashes a session remembers, so reuse of
    // any of them (not only the last) is detected.
    retiredTokenHashesKept: 50,
    // A session's lastUsedAt is written at most this often, to save writes.
    touchIntervalMs: MINUTE_MS,
    deviceCookieMaxAgeSeconds: 365 * 24 * 60 * 60,
  },
  password: {
    minLength: 12,
    // Caps hashing work per request; well above any real passphrase.
    maxLength: 128,
    // OWASP minimum for argon2id: m=19 MiB, t=2, p=1 (architecture.md §5.2).
    argon2: { memoryCost: 19_456, timeCost: 2, parallelism: 1 },
    // A few common passwords refused at sign-up (no composition rules).
    commonPasswords: [
      "123456789012", "password1234", "qwertyuiopas", "passwordpassword",
      "111111111111", "000000000000", "letmeinletmein", "iloveyou1234",
      "welcome12345", "administrator", "changeme1234", "stallioncrest",
    ],
  },
  otp: {
    length: 6,
    expiresInSeconds: 10 * 60,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
  demoInbox: {
    // The cookie that ties this browser to the messages of the sign-ups it
    // started. Short-lived: the inbox is only for finishing a sign-up.
    cookieMaxAgeSeconds: 60 * 60,
    tokenBytes: 32,
    maxMessages: 20,
  },
  email: {
    // "log" writes to email_outbox and the logger; nothing leaves the app
    // (Q4: no real email, everywhere).
    transport: "log" as const,
    outboxRetentionDays: 30,
  },
  // Secrets stored for members (TOTP secrets, Phase 1B) are sealed with
  // this key: 32 random bytes, base64 (openssl rand -base64 32).
  secrets: {
    get encryptionKey() {
      const key = Buffer.from(requireEnv("TOKEN_ENCRYPTION_KEY"), "base64");
      if (key.length !== 32) {
        throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
      }
      return key;
    },
    algorithm: "aes-256-gcm" as const,
    ivBytes: 12,
    // Prefix of the stored form, so the format can change later.
    version: "v1",
  },
  // Seed script only (npm run seed). Values are set by the owner in
  // .env.local and are never printed or logged.
  seed: {
    get members() {
      return [1, 2].map((n) => ({
        email: requireEnv(`SEED_MEMBER_${n}_EMAIL`),
        password: requireEnv(`SEED_MEMBER_${n}_PASSWORD`),
      }));
    },
    // The seed refuses databases whose names end like these: tests and the
    // walkthrough build their own data.
    refusedDbNamePattern: /_(test|walkthrough)$/,
  },
  audit: {
    // Retries when two writers race for the next sequence number.
    appendRetries: 10,
  },
  security: {
    // Requests allowed per window, counted in MongoDB (Q2) so every server
    // instance shares them.
    rateLimits: {
      signUp: { limit: 10, windowMs: 60 * MINUTE_MS },
      verifyEmail: { limit: 20, windowMs: 15 * MINUTE_MS },
      verifyEmailAccount: { limit: 10, windowMs: 15 * MINUTE_MS },
      resendCode: { limit: 10, windowMs: 60 * MINUTE_MS },
      resendCodeAccount: { limit: 5, windowMs: 60 * MINUTE_MS },
      signIn: { limit: 20, windowMs: 15 * MINUTE_MS },
      signInAccount: { limit: 10, windowMs: 15 * MINUTE_MS },
      refresh: { limit: 60, windowMs: 15 * MINUTE_MS },
      demoInbox: { limit: 60, windowMs: 15 * MINUTE_MS },
      me: { limit: 600, windowMs: 15 * MINUTE_MS },
    },
    // Each argon2 hash takes 19 MiB; more at once wait their turn.
    maxConcurrentHashes: 4,
    // JSON bodies larger than this are refused before parsing.
    maxJsonBodyBytes: 32 * 1024,
    // Cookie names and flags (architecture.md §5.1). On http://localhost
    // only, browsers refuse Secure and prefixed cookies, so both are dropped
    // there; everywhere else they are always on.
    get isLocalHttp() {
      const url = new URL(config.app.url);
      return url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    },
    csrfHeader: "x-csrf-token",
    requestIdHeader: "x-request-id",
    nonceHeader: "x-nonce",
    // Over HTTPS only: browsers then refuse plain HTTP for two years.
    hsts: "max-age=63072000; includeSubDomains",
    headers: {
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      // Safeguard: nothing is indexed (PROJECT_SPEC.md).
      "X-Robots-Tag": "noindex, nofollow",
    } as Record<string, string>,
  },
};

export default config;
