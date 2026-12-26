import "server-only";
import { BRAND, SITE_NOTICE } from "../../../constants/brand";
import { NO_LIMIT_CENTS } from "../../../constants/limits";
import { AccountType } from "../account/enum";
import { EmailTransport } from "../email/enum";
import { Permission, StaffRole } from "../staff/enum";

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

const optionalEnv = (name: string) => process.env[name]?.trim() || null;

const MINUTE_MS = 60_000;

// Variables that hosts set by themselves. Any of them means the server's
// output is somebody's log, not the owner's terminal (D48).
const HOSTING_VARIABLES = [
  "VERCEL", "VERCEL_ENV", "NETLIFY", "RENDER", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME", "DYNO", "K_SERVICE", "GAE_ENV",
  "AWS_LAMBDA_FUNCTION_NAME", "AWS_EXECUTION_ENV", "ECS_CONTAINER_METADATA_URI_V4", "WEBSITE_SITE_NAME", "KUBERNETES_SERVICE_HOST", "CF_PAGES", "HEROKU_APP_ID",
];

const config = {
  isProduction: process.env.NODE_ENV === "production",
  app: {
    // One name, from src/constants/brand.ts (owner, 2026-12-21).
    name: BRAND.NAME,
    shortName: BRAND.NAME,
    // The safeguard sentence, at the end of every email. Mirrors siteNotice
    // in src/resources/layout.ts (a test compares them).
    notice: SITE_NOTICE,
    get url() {
      return requireEnv("APP_URL");
    },
    // The same, or null when it isn't set: the seed and the reset judge
    // where they run by it (Phase 7D, scripts/seed-guards.ts).
    get urlIfSet() {
      return optionalEnv("APP_URL");
    },
    // Where members land after signing in, unless sign-in was started from
    // another page (`redirectTo`).
    afterSignInPath: "/dashboard",
    signInPath: "/sign-in",
    redirectToParam: "redirectTo",
    // Pages only signed-in members can open (see src/proxy.ts).
    memberPaths: ["/dashboard", "/accounts", "/move-money", "/security", "/notifications", "/cards", "/disputes"],
    // The code step of a member's sign-in: opens only with a pending one.
    mfaPath: "/mfa",
    // The staff console. Everything under /staff needs a staff session,
    // except its own sign-in steps (see src/proxy.ts).
    staff: {
      homePath: "/staff",
      signInPath: "/staff/sign-in",
      mfaPath: "/staff/mfa",
      setupMfaPath: "/staff/setup-mfa",
    },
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
    // The test and walkthrough databases, by name alone. Only there: no
    // email is sent or printed (D48), and the clock can be moved (D49).
    get isPractice() {
      return /_(test|walkthrough)$/.test(this.name);
    },
    serverSelectionTimeoutMs: 10_000,
    // Transactions that lose a write conflict are retried this many times
    // by db.withTransaction (with jitter), on top of the driver's own retry.
    transactionRetries: 5,
    transactionRetryBaseMs: 20,
  },
  // Safeguards (PROJECT_SPEC.md). Never weaken these. Nothing a user sees
  // says "demo" (owner, 2026-12-15); code names may.
  demo: {
    // Prefix 99 is outside every valid ABA range and the number fails the
    // ABA checksum, so it can never be a real bank's (architecture.md D3).
    routingNumber: "990000001",
    // The Member number, "XXXX-XXXX": letters and digits, never a 9-digit
    // SSN-shaped number (architecture.md D93). Members from before
    // 2026-12-15 are stored with this prefix and shown without it.
    oldDemoIdPrefix: "DEMO-",
    demoIdAlphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
    demoIdGroupLength: 4,
    demoIdGroups: 2,
    // Fictional US phone numbers: 555-0100 to 555-0199.
    phonePattern: /^\(?([2-9]\d{2})\)?[\s.-]?555[\s.-]?(01\d{2})$/,
    minAgeYears: 18,
    maxAgeYears: 120,
  },
  ledger: {
    // Dates on entries and statements are calendar dates here (D36).
    timeZone: "America/New_York",
    maxMemoLength: 140,
    // "To <first name> <initial>. · <note>"
    maxDescriptionLength: 240,
    // A money transaction that loses a race (an account version, the next
    // audit number) runs again from the start (D33). Many sign-ups fund from
    // one account at once, so it may lose often.
    transactionRetries: 40,
    transactionMaxDelayMs: 250,
    // Public journal references: no look-alikes, and no letter O.
    referenceAlphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
    referenceLength: 12,
  },
  calendar: {
    // Money to or from another bank sent from this hour on, in New York,
    // counts as sent on the next business day (Q5).
    cutoffHour: 16,
  },
  accounts: {
    // "SC" + 9 random digits + a Luhn check digit (D4).
    numberPrefix: "SC",
    numberDigits: 10,
    publicIdAlphabet: "abcdefghjkmnpqrstuvwxyz23456789",
    publicIdLength: 20,
    // Shown as the interest rate. No interest is calculated yet.
    savingsInterestRateBps: 200,
    openingDeposits: {
      // New members open at $0.00 (owner, 2026-12-25): money comes in by
      // cash at the counter, a check deposit or a transfer.
      member: { [AccountType.Checking]: 0, [AccountType.Savings]: 0 },
      seed: { [AccountType.Checking]: 5_000_00, [AccountType.Savings]: 10_000_00 },
    },
  },
  // Mirrored in src/constants/transfers.ts (a test compares them).
  transfers: {
    // No limit on any transfer (owner, 2026-12-25): each is capped only by
    // the available balance. The rules that count them stay in place.
    internal: { perTransferCents: NO_LIMIT_CENTS },
    // Per member, not per account (D40).
    p2p: {
      perTransferCents: NO_LIMIT_CENTS,
      perDayCents: NO_LIMIT_CENTS,
      // All transfers to someone new together, in the first 24 hours (D47).
      newRecipientCents: NO_LIMIT_CENTS,
      newRecipientMs: 24 * 60 * MINUTE_MS,
    },
    // To and from another bank, each on its own (D50). Per member.
    external: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS },
    externalIn: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS },
    // To payees, counted apart from transfers with other banks (D53).
    billPay: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS },
    // To banks abroad, counted on their own (owner, 2026-12-25).
    international: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS },
    maxNoteLength: 100,
    pageSize: 25,
    // How long a found recipient can be paid without looking again (D43).
    confirmationMs: 15 * MINUTE_MS,
  },
  // Members and their applications (Phase 7B, D95-D98).
  members: {
    maxOccupationLength: 60,
    // An application whose email was never verified, this long after its
    // last code (real time).
    keepUnverifiedMs: 7 * 24 * 60 * MINUTE_MS,
  },
  linkedAccounts: {
    max: 10,
    maxNicknameLength: 30,
    maxBankNameLength: 60,
    // The invented banks (D100). Members now type any bank (owner,
    // 2026-12-25); these name the accounts linked before that, and the bank
    // on the check the app draws. No name belongs to a real bank or credit
    // union, and no routing number
    // can: the first two digits are outside every range that is given out
    // (00-12, 21-32, 61-72, 80) and the check digit is wrong
    // (tests/unit/transfers/linked-banks.test.ts).
    banks: [
      { id: "larkmoor", name: "Larkmoor Bank", routingNumber: "960000003" },
      { id: "tarnwick", name: "Tarnwick Bank", routingNumber: "950000004" },
      { id: "ferrowmere", name: "Ferrowmere Bank", routingNumber: "940000006" },
      // Also the bank on the check the app draws (D101).
      { id: "osterfell", name: "Osterfell Bank", routingNumber: "970000002" },
      { id: "brindlecove", name: "Brindlecove Bank", routingNumber: "930000007" },
    ],
  },
  // At invented billers (D52).
  payees: {
    max: 25,
    maxNicknameLength: 30,
  },
  // Scheduled and recurring transfers (D54).
  schedules: {
    // Active at once, per member.
    max: 25,
    // The first or next date: from tomorrow up to this many days ahead.
    maxDaysAhead: 365,
    // "After a number of dates": 1 to this.
    maxCount: 120,
    // Shown on the list and the details.
    upcomingShown: 5,
    pageSize: 25,
  },
  jobs: {
    // The host's scheduler shows one of them (architecture.md §8). None
    // set: the route doesn't exist. Vercel sends CRON_SECRET's value on its
    // own calls, so it works also when JOBS_SECRET is set to something else.
    get secrets() {
      return [optionalEnv("JOBS_SECRET"), optionalEnv("CRON_SECRET")].filter((secret): secret is string => secret !== null);
    },
    // Overlapping runs skip a job for this long. Nothing depends on it.
    lockMs: 5 * MINUTE_MS,
    // The whole run's lock (Phase 7D): two runs never overlap. It runs out
    // this long after its last renewal, so a run that died lets go; a
    // working run renews it this often; and a run that hangs stops renewing
    // after the longest time, so the next runs can go on.
    runLockMs: 3 * MINUTE_MS,
    runRenewEveryMs: MINUTE_MS,
    runLongestMs: 60 * MINUTE_MS,
    keepRunsDays: 90,
    watchEveryMs: MINUTE_MS,
  },
  // Virtual debit cards (D56). No full number is ever made.
  cards: {
    yearsValid: 4,
    // New York days.
    maxLostReportsPerDay: 3,
    publicIdLength: 16,
    maxNameLength: 26,
  },
  // Savings interest (D57). Rates in basis points, each from its date (New
  // York), so a later change applies from that day. The APY is 2.00%
  // compounded monthly; a unit test checks it with Regulation DD's formula.
  interest: {
    savingsRates: [{ from: "2020-01-01", rateBps: 200, apyBps: 202 }] as readonly { from: string; rateBps: number; apyBps: number }[],
    // Millionths of a dollar in a cent.
    microsPerCent: 10_000,
  },
  // Share certificates (D60-D62). Rates in basis points from their date
  // (New York), locked on a term when it starts. The APY is 3.50%
  // compounded monthly; a unit test checks it with Regulation DD's formula.
  certificates: {
    rates: [{ from: "2020-01-01", rateBps: 350, apyBps: 356 }] as readonly { from: string; rateBps: number; apyBps: number }[],
    termMonths: 12,
    minOpenCents: 500_00,
    // The own-account limit (config.transfers.internal).
    maxOpenCents: 25_000_00,
    maxOpen: 5,
    // 90 days of interest on the term's starting balance (D62).
    penaltyDays: 90,
    penaltyDaysInYear: 365,
    // A renewed term's first days, the first one included (D61).
    graceDays: 10,
    noticeDays: 30,
  },
  // Mobile check deposit (D63-D66, D101).
  checkDeposits: {
    // No limit (owner, 2026-12-25).
    perCheckCents: NO_LIMIT_CENTS,
    perDayCents: NO_LIMIT_CENTS,
    // On the check the app makes (D101): the invented bank and the invented
    // payer (searched on the web 2026-12-19, D63). Neither is a real company.
    bankId: "osterfell",
    payer: "Thornquell Supply Co.",
    // One that no deposit took is deleted after this.
    unusedCheckMs: 24 * 60 * MINUTE_MS,
    checksShown: 20,
    claimMs: 30 * MINUTE_MS,
    // Regulation CC's next-day amount since 2025-07-01 (Q18, D64).
    firstReleaseCents: 275_00,
    // An approval at or after this hour, New York time, counts on the next
    // business day (D64).
    bankingDayCutoffHour: 17,
    pageSize: 20,
    recentShown: 5,
    publicIdLength: 16,
    maxNoteLength: 500,
  },
  // Checking monthly fee (D58). No NSF or overdraft fees, ever.
  fees: {
    monthlyCents: 500,
    // Not charged when the average daily balance is at least this.
    minimumAverageCents: 50_000,
  },
  // Member disputes (D76).
  disputes: {
    // Calendar days after the transaction's date, by the money clock.
    windowDays: 60,
    maxOpen: 10,
    maxDescriptionLength: 500,
    publicIdLength: 16,
  },
  idempotency: {
    header: "idempotency-key",
    // How long the first answer is kept (D39).
    keepMs: 48 * 60 * MINUTE_MS,
  },
  transactions: {
    pageSize: 25,
    maxPageSize: 50,
    maxSearchLength: 100,
    // Above this the export is refused with a message, never cut short.
    maxExportRows: 5_000,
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
    staff: {
      idleTimeoutMs: 15 * MINUTE_MS,
      absoluteLifetimeMs: 8 * 60 * MINUTE_MS,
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
      "welcome12345", "administrator", "changeme1234", "stallioncrest", BRAND.NAME,
    ],
  },
  otp: {
    length: 6,
    expiresInSeconds: 10 * 60,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
  passwordReset: {
    expiresInSeconds: 15 * 60,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  },
  // Too many wrong passwords or codes for one email lock its sign-in
  // (architecture.md §5.4, D27).
  lockout: {
    maxFailures: 5,
    windowMs: 15 * MINUTE_MS,
    lockMs: 15 * MINUTE_MS,
  },
  // Two-factor sign-in (TOTP, RFC 6238).
  mfa: {
    // Shown in the authenticator app next to the account.
    issuer: BRAND.NAME,
    digits: 6,
    periodSeconds: 30,
    // Codes one step early or late are accepted (clocks differ).
    windowSteps: 1,
    // RFC 4226 recommends 160 bits.
    secretBytes: 20,
    qrCodeWidthPx: 240,
    // An unconfirmed setup expires and changes nothing.
    setupExpiresInSeconds: 10 * 60,
    // Time to enter the code after the password.
    pendingSeconds: 5 * 60,
    // Staff's first sign-in: time to set up an authenticator app.
    staffSetupSeconds: 10 * 60,
    recoveryCodes: {
      count: 10,
      // No look-alikes (0/O, 1/I). 10 characters are 50 random bits.
      alphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
      groupLength: 5,
      groups: 2,
    },
  },
  notifications: {
    maxListed: 50,
    // The notification center, a page at a time (D55).
    pageSize: 20,
    // Emails about money that didn't move as planned (task 1b).
    alertEmails: {
      // Each job run tries every due one once, until one goes out.
      maxTries: 3,
      // A run holds the one it tries for this long, by the real time: a
      // crashed run doesn't keep it from the next. Resend takes at most two
      // tries of 5 s.
      claimMs: 2 * MINUTE_MS,
      perRun: 500,
    },
  },
  staff: {
    // Member search and the member page (D67, D68).
    members: {
      pageSize: 20,
      minNameLetters: 3,
      maxQueryLength: 100,
      publicIdLength: 16,
    },
    // Staff holds (D69, D70).
    holds: {
      maxUntilDays: 90,
      maxNoteLength: 500,
      publicIdLength: 16,
    },
    // Reversals (D75). A journal whose total is this or more needs a second
    // approver (Q6: $1,000.00).
    reversals: {
      secondApproverFromCents: 100_000,
      maxNoteLength: 500,
      publicIdLength: 16,
      pageSize: 20,
    },
    // Cash at the counter (D106): each and per member per New York day,
    // both ways apart; a Manager must approve when the amount and what was
    // already posted that way that day reach the threshold.
    cash: {
      // Owner, 2026-12-25: no limit either way (a withdrawal slip at the
      // counter, not an ATM), a withdrawal only up to the available balance.
      // Deposits post at once; a withdrawal of $1,000.00 or more in the day
      // still waits for a Manager (D106).
      deposit: { perRequestCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS, secondApproverFromCents: null as number | null },
      withdrawal: { perRequestCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS, secondApproverFromCents: 100_000 as number | null },
      maxNoteLength: 500,
      publicIdLength: 16,
      pageSize: 20,
    },
    // Past activity a Manager adds to a member's history (owner,
    // 2026-12-25): up to two years back, any amount (owner,
    // 2026-12-26); a debit up to the available balance.
    pastActivity: {
      maxDaysBack: 730,
      maxAmountCents: NO_LIMIT_CENTS,
      maxDescriptionLength: 100,
    },
    // Staff side of disputes (D77).
    disputes: {
      maxNoteLength: 500,
      pageSize: 20,
    },
    // The audit log viewer (D78).
    audit: {
      pageSize: 50,
      publicIdLength: 16,
    },
    // Who may do what: exactly the table in architecture.md §6 (a test
    // compares them). No permission sets or edits a balance: none exists.
    rolePermissions: {
      [StaffRole.Teller]: [
        Permission.StaffHome,
        Permission.MembersRead,
        Permission.HoldsManage,
        Permission.CheckDepositsReview,
        Permission.ReversalsRequest,
        Permission.CashPost,
      ],
      [StaffRole.Support]: [
        Permission.StaffHome,
        Permission.MembersRead,
        Permission.MembersLock,
        Permission.MemberSessionsRevoke,
        Permission.AuditReadOwn,
      ],
      [StaffRole.ComplianceAdmin]: [
        Permission.StaffHome,
        Permission.MembersRead,
        Permission.HoldsManage,
        Permission.CheckDepositsReview,
        Permission.MembersLock,
        Permission.MemberSessionsRevoke,
        Permission.ReversalsRequest,
        Permission.ReversalsApprove,
        Permission.DisputesResolve,
        Permission.AuditReadAll,
        Permission.CashPost,
        Permission.CashApprove,
        Permission.PastActivityPost,
        Permission.MembersDelete,
      ],
    } as Record<StaffRole, readonly Permission[]>,
  },
  // Who gets to see an email (architecture.md §5.8, D48). What is allowed
  // where is decided in email/settings.ts.
  email: {
    // No value, and the older "log", mean the terminal. Null: not a value
    // we know.
    get transport(): EmailTransport.Terminal | EmailTransport.Resend | null {
      const value = (optionalEnv("EMAIL_TRANSPORT") ?? "terminal").toLowerCase();
      if (value === "terminal" || value === "log") return EmailTransport.Terminal;
      return value === "resend" ? EmailTransport.Resend : null;
    },
    get from() {
      return optionalEnv("MAIL_FROM");
    },
    get apiKey() {
      return optionalEnv("RESEND_API_KEY");
    },
    // Names only, never values.
    get hostingVariables() {
      return HOSTING_VARIABLES.filter((name) => optionalEnv(name) !== null);
    },
    outboxRetentionDays: 30,
    // For the whole app, per UTC day: Resend's free plan allows 100 a day
    // and counts them by the UTC day.
    perDay: 90,
    practiceFaults: "practice_email_faults",
    resend: {
      url: "https://api.resend.com/emails",
      // Required by Resend.
      userAgent: `${BRAND.NAME}/1.0`,
      timeoutMs: 5_000,
      retryAfterMs: 300,
      maxWaitMs: 1_500,
    },
  },
  // TOTP secrets of members and staff are sealed with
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
    // Prefix of the stored form, so the format can change later. "v2" is
    // bound to its owner and field, under a derived key (D94).
    version: "v1",
    boundVersion: "v2",
    derivedKeyBytes: 32,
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
    get staff() {
      return [
        { role: StaffRole.ComplianceAdmin, prefix: "SEED_ADMIN" },
        { role: StaffRole.Teller, prefix: "SEED_TELLER" },
        { role: StaffRole.Support, prefix: "SEED_SUPPORT" },
      ].map(({ role, prefix }) => ({
        role,
        prefix,
        email: requireEnv(`${prefix}_EMAIL`),
        password: requireEnv(`${prefix}_PASSWORD`),
      }));
    },
    // A second Manager, optional (Phase 7C, D111): null for a variable that
    // isn't set. The seed judges the pair (scripts/seed-staff.ts).
    get secondManager() {
      return { prefix: "SEED_ADMIN_2", email: optionalEnv("SEED_ADMIN_2_EMAIL"), password: optionalEnv("SEED_ADMIN_2_PASSWORD") };
    },
    // The seed refuses databases whose names end like these: tests and the
    // walkthrough build their own data.
    refusedDbNamePattern: /_(test|walkthrough)$/,
    // The staff-only seed (Phase 7D) also refuses the laptop's development
    // database, which keeps the seeded members' money.
    staffOnlyRefusedDbNamePattern: /_(test|walkthrough|dev)$/,
  },
  // The hosted app (Phase 7D; owner, 2026-12-22). Not secrets.
  hosting: {
    // The production database on Atlas. The full seed (members with
    // opening deposits) refuses it; the weekly reset works only on it.
    productionDbName: "stallioncrestcu_prod",
    // The weekly reset refuses to run before this moment, 00:00 New York
    // time on 2026-12-29: nothing may empty the database before the
    // presentation of 2026-12-28 is over (owner, Phase 7D prompt).
    resetNotBefore: "2026-12-29T05:00:00.000Z",
    // What the reset keeps: the staff (their two-factor set-ups stay) and
    // the count of emails sent per UTC day (so Resend's daily limit holds
    // across a reset). Everything else is emptied.
    resetKeepsCollections: ["staff", "email_days"],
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
      me: { limit: 600, windowMs: 15 * MINUTE_MS },
      memberDetails: { limit: 30, windowMs: 60 * MINUTE_MS },
      memberDetailsAccount: { limit: 10, windowMs: 60 * MINUTE_MS },
      mfa: { limit: 20, windowMs: 15 * MINUTE_MS },
      mfaAccount: { limit: 10, windowMs: 15 * MINUTE_MS },
      forgotPassword: { limit: 10, windowMs: 60 * MINUTE_MS },
      forgotPasswordAccount: { limit: 5, windowMs: 60 * MINUTE_MS },
      resetPassword: { limit: 20, windowMs: 15 * MINUTE_MS },
      resetPasswordAccount: { limit: 10, windowMs: 15 * MINUTE_MS },
      mfaSettings: { limit: 60, windowMs: 15 * MINUTE_MS },
      sessions: { limit: 300, windowMs: 15 * MINUTE_MS },
      notifications: { limit: 300, windowMs: 15 * MINUTE_MS },
      accounts: { limit: 600, windowMs: 15 * MINUTE_MS },
      transactions: { limit: 600, windowMs: 15 * MINUTE_MS },
      statements: { limit: 300, windowMs: 15 * MINUTE_MS },
      transactionsExport: { limit: 20, windowMs: 15 * MINUTE_MS },
      transfers: { limit: 60, windowMs: 15 * MINUTE_MS },
      transfersAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      recipientLookup: { limit: 40, windowMs: 60 * MINUTE_MS },
      recipientLookupAccount: { limit: 20, windowMs: 60 * MINUTE_MS },
      transferHistory: { limit: 600, windowMs: 15 * MINUTE_MS },
      linkedAccounts: { limit: 300, windowMs: 15 * MINUTE_MS },
      linkedAccountChanges: { limit: 60, windowMs: 15 * MINUTE_MS },
      linkedAccountChangesAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      payees: { limit: 300, windowMs: 15 * MINUTE_MS },
      payeeChanges: { limit: 60, windowMs: 15 * MINUTE_MS },
      payeeChangesAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      schedules: { limit: 600, windowMs: 15 * MINUTE_MS },
      // Setting up, changing, skipping and cancelling: money-route checks (D54).
      scheduleChanges: { limit: 60, windowMs: 15 * MINUTE_MS },
      scheduleChangesAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      jobs: { limit: 60, windowMs: 15 * MINUTE_MS },
      // Cards (D56). Setting a PIN: at most 5 tries an hour per member.
      cards: { limit: 600, windowMs: 15 * MINUTE_MS },
      cardChanges: { limit: 60, windowMs: 15 * MINUTE_MS },
      cardChangesAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      cardPin: { limit: 20, windowMs: 60 * MINUTE_MS },
      cardPinAccount: { limit: 5, windowMs: 60 * MINUTE_MS },
      accountSettings: { limit: 60, windowMs: 15 * MINUTE_MS },
      accountSettingsAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      staffSignIn: { limit: 20, windowMs: 15 * MINUTE_MS },
      staffSignInAccount: { limit: 10, windowMs: 15 * MINUTE_MS },
      staffMfa: { limit: 20, windowMs: 15 * MINUTE_MS },
      staffMfaAccount: { limit: 10, windowMs: 15 * MINUTE_MS },
      staffMfaSetup: { limit: 30, windowMs: 15 * MINUTE_MS },
      staffRefresh: { limit: 60, windowMs: 15 * MINUTE_MS },
      staffMe: { limit: 600, windowMs: 15 * MINUTE_MS },
      // Phase 5B: certificates (D60) and check deposits (D63, D66). Opening,
      // closing and submitting also count as money writes per member.
      certificates: { limit: 300, windowMs: 15 * MINUTE_MS },
      certificateChanges: { limit: 60, windowMs: 15 * MINUTE_MS },
      certificateChangesAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      checkDeposits: { limit: 300, windowMs: 15 * MINUTE_MS },
      checkCreate: { limit: 60, windowMs: 60 * MINUTE_MS },
      // At most 20 new checks an hour per member (D101).
      checkCreateAccount: { limit: 20, windowMs: 60 * MINUTE_MS },
      staffCheckDeposits: { limit: 600, windowMs: 15 * MINUTE_MS },
      staffCheckReview: { limit: 120, windowMs: 15 * MINUTE_MS },
      staffCheckReviewAccount: { limit: 60, windowMs: 15 * MINUTE_MS },
      // Phase 6A (D67-D73). Searching is kept slow enough that nobody can
      // walk through the membership; reads cover a member page's parts.
      staffMemberSearch: { limit: 120, windowMs: 15 * MINUTE_MS },
      staffMemberSearchAccount: { limit: 60, windowMs: 15 * MINUTE_MS },
      staffMemberRead: { limit: 600, windowMs: 15 * MINUTE_MS },
      staffMemberReadAccount: { limit: 300, windowMs: 15 * MINUTE_MS },
      staffHolds: { limit: 60, windowMs: 15 * MINUTE_MS },
      staffHoldsAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      staffPastActivity: { limit: 300, windowMs: 15 * MINUTE_MS },
      staffPastActivityAccount: { limit: 200, windowMs: 15 * MINUTE_MS },
      // Lock, unlock and session revoke.
      staffMemberAccess: { limit: 60, windowMs: 15 * MINUTE_MS },
      staffMemberAccessAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      // Phase 6B: staff writes and reads of reversals and disputes (D75,
      // D77), the audit viewer (D78), and the member's disputes (D76: reads,
      // then submit and withdraw with the money-route checks).
      staffReversals: { limit: 300, windowMs: 15 * MINUTE_MS },
      staffReversalsAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      staffDisputes: { limit: 300, windowMs: 15 * MINUTE_MS },
      staffDisputesAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
      staffAudit: { limit: 240, windowMs: 15 * MINUTE_MS },
      staffAuditAccount: { limit: 120, windowMs: 15 * MINUTE_MS },
      disputes: { limit: 600, windowMs: 15 * MINUTE_MS },
      disputeChanges: { limit: 40, windowMs: 15 * MINUTE_MS },
      disputeChangesAccount: { limit: 20, windowMs: 15 * MINUTE_MS },
      // Phase 7C: cash at the counter (D108), its writes and reads.
      staffCash: { limit: 300, windowMs: 15 * MINUTE_MS },
      staffCashAccount: { limit: 30, windowMs: 15 * MINUTE_MS },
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
