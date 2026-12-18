# Architecture: Stallion Crest Credit Union

Status: **approved by the owner 2026-12-15** with the changes recorded below (§11 Phase 1 split, §12 D21–D25, §13 owner answers). Phase 1A built the foundation and Phase 1B the rest of sign-in security and staff sign-in (both approved by the owner 2026-12-15); Phase 2 added accounts and the ledger (D33–D38, approved by the owner 2026-12-15); Phase 3 added transfers (D39–D46, approved by the owner 2026-12-16); Phase 4A adds real email, the clock, business days, jobs and transfers with other banks (D47–D51, set by the owner's Phase 4A prompt, details for review).
Scope: [PROJECT_SPEC.md](../PROJECT_SPEC.md). Code style: [CONVENTIONS.md](../CONVENTIONS.md). Look: [design.md](design.md).

Recorded versions (2026-12-15, pinned exactly in package.json): Next.js **16.5.2** (from 16.5.1 on 2026-12-16) (App Router, `proxy.ts`; Cache Components off, see D24), React **19.3.1**, TypeScript **5.9.3**, Node **22.16.0**, Docker 29.10.1, gitleaks 8.30.1, MongoDB **8** (Docker image `mongo:8`, single-node replica set). Runtime: @mui/material, @mui/icons-material and @mui/material-nextjs **9.6.0**, @emotion/react **11.14.0**, @emotion/styled **11.14.1**, @emotion/cache **11.14.0**, mongoose **9.13.5**, joi **18.3.2**, jose **6.3.1**, otpauth **9.6.0** and qrcode **1.5.4** (Phase 1B, TOTP), @node-rs/argon2 **2.2.2**, @reduxjs/toolkit **2.16.0**, react-redux **9.3.1**, axios **1.22.0**, server-only 0.0.1. Dev: vitest **5.1.2**, @playwright/test **1.66.0** (Chromium build 1259), @axe-core/playwright **4.14.1**, tsx **4.23.16**, eslint **10.17.0** with eslint-config-next 16.5.2, @types/node 22.20.8, @types/react 19.3.4, @types/react-dom 19.3.0, @types/qrcode 1.5.6. Tailwind and PostCSS removed (D14).

Contents: 1 Overview · 2 Safeguards · 3 Data model · 4 Ledger · 5 Auth · 6 Roles · 7 Money flows · 8 Jobs and time · 9 Security · 10 Testing · 11 Phase plan · 12 Decisions · 13 Owner questions

---

## 1. Overview

One Next.js app serves the public site, member app, staff console and JSON API (`/api/v1`). Server code follows CONVENTIONS.md: route handler → validator → controller → service → entity. MongoDB 8 runs as a **single-node replica set** in Docker locally (multi-document transactions work the same as on Atlas). The connection comes only from env (`MONGODB_URI` + `MONGODB_DB_NAME`); switching to Atlas is an env change.

```
Browser (MUI app) ──axios/useHttp──▶ proxy.ts (headers, CSRF origin check, page guards)
                                        │
                     app/api/v1/**/route.ts (rate limit → auth/role → Joi → connectDB)
                                        │
                     controllers ─▶ services ─▶ Mongoose models ─▶ MongoDB (replica set)
                                        │
                  ledgerService.post() inside db.withTransaction()  ← the only way money moves
Scheduled jobs (npm run jobs:run or jobs:watch; hosted: /api/internal/jobs/due with a secret) ─▶ same services
```

## 2. Safeguards in the design

Owner decision 2026-12-15: the word "demo" and the banner are gone from everything users see, and one footer line replaces them (PROJECT_SPEC.md). Below, and in the older decisions and owner answers of §12 and §13, "Demo ID" is now called Member number, and "Demo opening deposit" is "Opening deposit". The Inbox page ("demo inbox") is gone since Phase 4A (D48). Code names (`demoId`, `DEMO_FUNDING`) stay.

| Safeguard | Where it is enforced |
|---|---|
| Footer line "Student project. Not a real financial institution." on every page (owner, 2026-12-15; it replaced the banner) | Root `app/layout.tsx` renders `SiteNotice` outside every route group, so no layout can omit it; `global-error.tsx`, which replaces the root layout, renders it itself. It is also in the `metadata` description, README.md and printed statements. The walkthrough checks on every page that it is there, visible and not covered, and that no visible text, title, description or accessible name says "demo". |
| No regulator logos or claims | No FDIC/NCUA/"Equal Housing" text or assets. A unit test greps `src/` and `public/` for banned terms. |
| Fake routing number | `config.demo.routingNumber = "990000001"`. Prefix 99 is outside every valid ABA range (00–12, 21–32, 61–72, 80), and it **fails** the ABA checksum (sum 91, not a multiple of 10; verified). Unit tests assert both properties, and that the number is typed nowhere else in `src`. No page shows it yet. |
| No real external transfers | Transfers with other banks are a state machine inside the app (D50). The other banks and their accounts are a fixed list of invented ones; nobody can type an account or routing number (D51). A test finds every outside address in the server code: the only one is Resend's, for email. |
| No balance editing | No model, service, route or UI accepts a balance. Cached balances are written only by `ledgerService.post`. A test enumerates every route and asserts none accepts a `balance*` field. |
| Demo opening funds | Sign-up and seed post journals with memo **"Opening deposit"** from the internal GL account `DEMO_FUNDING`. |
| Fake identity data only | The email address is the one real detail a visitor may use, so the code can reach them (owner, 2026-12-16). **Decision D1:** no SSN field at all. Each member gets a generated **Member number** (`XXXX-XXXX`, letters and digits, never a 9-digit number). Records from before 2026-12-15 are stored as `DEMO-XXXX-XXXX` (field `demoId`), are not edited, and are shown without the prefix. Real ITINs also start with 9, so a 900–999 SSN field could still collect a real ITIN. The sign-up page asks for made-up details only; the phone field accepts only 555-01xx fictional numbers. No document uploads at sign-up. |
| Cards | **Decision D2:** no full card number (PAN) is ever generated or stored. A card stores `last4` (random) and is displayed "•••• 4821". There is nothing to pass Luhn or match an issuer prefix. |
| Check deposit | A downloadable, watermarked sample check image (fictional bank, the fake routing number) in `public/`. Upload page says never to upload a real check. JPEG/PNG only, size limit, re-encoded to strip metadata (§9). |
| Email | Real email only from the hosted app, through Resend. On the laptop it is printed in the terminal, and anywhere else the app refuses to start that way. Reserved example addresses, tests and walkthroughs never send (§5.8, D48). |
| noindex | Root metadata `robots: { index: false, follow: false }`, `X-Robots-Tag: noindex, nofollow` header in `proxy.ts`, `robots.ts` disallows `/`. |

## 3. Data model

All collections have `timestamps: true` unless they are append-only (then only `createdAt`). Money fields are integers in cents, named `...Cents`. Ids are ObjectIds internally; public-facing references (journal reference, transfer reference) are short random strings so ObjectId timing isn't exposed.

### Identity and access
- **members**: `email` (unique, lowercase), `passwordHash` (select:false), `firstName`, `lastName`, `demoId` (unique), `dateOfBirth`, `address{line1,city,state,zip}`, `phone`, `status` (`pending_verification | active | locked | closed`), `emailVerifiedAt`, `emailVerification` (hashed code, expiry, attempts, select:false), `passwordReset` (hashed code, expiry, sent time, attempts, select:false), `mfa{ enabled, enabledAt, secretSealed, lastUsedStep, recoveryCodeHashes, setup{ secretSealed, expiresAt } }` (all select:false), `securityVersion` (raised by a password reset, D28), `lockedByStaff{ at, by, reason }`, `termsAcceptedAt`, `lastLoginAt`.
- **staff**: `email`, `name`, `passwordHash`, `role` (`teller | support | compliance_admin`), `mfa` (same shape; required: no session exists without it), `securityVersion`, `status` (`active | disabled`), `lastSignInAt`. Seeded only (Q7).
- **sessions**: `subjectType` (`member | staff`), `subjectId`, `familyId`, `refreshTokenHash` (SHA-256 of an opaque 32-byte token), `previousTokenHash`, `rotatedAt`, `deviceId` (hash), `userAgent`, `ipPrefix` (/24 or /48), `label` ("Chrome on macOS"), `mfaVerifiedAt`, `createdAt`, `lastUsedAt`, `expiresAt` (TTL index), `revokedAt`, `revokedReason`.
- **devices**: `memberId`, `deviceIdHash`, `firstSeenAt`, `lastSeenAt`, `label`. Written only after a completed sign-in or email verification. Used for new-device alerts (D26).
- **sign_in_locks** (D27): `key` (`member:` or `staff:` + SHA-256 of the normalised email, so unknown emails count too and no email is stored), `tries[{ id, at }]` (the failures of the last 15 minutes, plus tries still being checked), `lockedUntil`, `expiresAt` (TTL).
- **pending_sign_ins** (D28): `kind` (`member_mfa | staff_mfa | staff_mfa_setup`), `subjectId`, `tokenId` (unique), `securityVersion`, `createdAt`, `expiresAt` (TTL). One per password step; deleted when used.

### Accounts and ledger
- **accounts**: `kind` (`member | internal`), `memberId` (member accounts), `type` (`checking | savings | certificate`; internal: `gl`), `glCode` (internal: `DEMO_FUNDING`, `ACH_CLEARING`, `EXTERNAL_SETTLEMENT_SIM` (both from Phase 4A), `BILLPAY_CLEARING`, `CHECK_CLEARING`, `INTEREST_EXPENSE`, `FEE_INCOME`, `DISPUTE_PROVISIONAL`, `DISPUTE_LOSS`), `normalSide` (`credit` for member deposit accounts and income, `debit` for expense, clearing and funding), `accountNumber` (`SC` + 10 digits, the last a Luhn check digit; random, unique, `select: false`: only "••••" + the last 4 ever leaves the server), `publicId` (random, unique: the only account id in addresses and API answers), `nickname`, `status` (`open | frozen | closed`), `balanceCents` (cached posted balance), `holdsCents` (cached sum of active holds), `version` (integer, optimistic lock; counts entries, so holds never change it), `openedOn` and `lastEffectiveDate` (calendar dates, D36), `overdraftProtection{ enabled, fromAccountId }`, `interestRateBps` (savings/certificate), `certificate{ termMonths, maturesOn }`, `openedAt`.
  - Available balance = `balanceCents − holdsCents`. Ledger balance = `balanceCents`.
  - Unique: one checking and one savings account per member, one account per `glCode`. Phase 2 creates only `DEMO_FUNDING`; each later phase adds the GL accounts and journal types it needs.
- **journals** (append-only): `reference` (unique, public), `type` (`opening_deposit | internal_transfer | p2p_transfer | overdraft_protection | reversal | ach_out | ach_in | ach_settlement | ach_return`; later phases add `billpay | check_deposit | interest | fee | dispute_credit | dispute_reversal`), `memo` (neutral: never a name or a note, D41), `postedAt`, `effectiveDate` (calendar date `YYYY-MM-DD` in America/New_York, stored as text, D36), `initiator{ type: member|staff|system|job, id }`, `idempotencyKey` (**unique**, required, D35), `contentHash` (what the key was first used for), `entryCount`, `reversesJournalId` (**unique sparse**, so a journal can be reversed only once), `relatedId` (the transfer, from Phase 3; later a deposit or dispute), `requestId`.
- **ledger_entries** (append-only): `journalId`, `accountId`, `side` (`debit | credit`), `amountCents` (> 0), `accountVersion` (the account's version after this entry), `balanceAfterCents` (running balance), `effectiveDate`, `description` (optional, what this side sees, D41), `createdAt`. **Unique index `(accountId, accountVersion)`**: two writers that read the same version can't both commit.
- **holds**: `accountId`, `amountCents`, `reason` (`check_deposit | ach_pending | staff | card_pending`), `status` (`active | released | consumed`), `releaseOn` (New York date, for money from another bank), `placedBy`, `endedBy`, `endedAt`, `relatedId` (the transfer). An `ach_pending` hold is ended only by its transfer's own steps. Every change also updates `accounts.holdsCents` in the same transaction.
- **idempotency_keys** (D39): `scope` (`member:<id>`), `key` (client UUID, lower case), `requestHash` (SHA-256 of the kind of transfer and the checked body), `responseStatus`, `responseBody`, `createdAt`, `expiresAt` (TTL 48 h). Unique `(scope, key)`. Written only inside the money transaction, so there is no "in progress" state.

### Money movement
- **transfers** (Phase 3 fields): `reference` (the same as its main journal's, so a member can search for it), `kind` (`internal | p2p`), `memberId` (the sender), `fromAccountId`, `toAccountId`, `recipientMemberId` (p2p), `recipientName` (p2p, masked as it was shown), `amountCents`, `overdraftCents` (moved from savings first, 0 for most), `note` (p2p, optional), `status` (`posted`), `effectiveDate`, `journalIds[]` (the overdraft one first), `idempotencyKey` and `requestHash` (unique `(memberId, idempotencyKey)`, kept for good, D39), `createdAt`. Written in the same transaction as its journals.
- **transfer_usage** (D40): `memberId`, `kind`, `date` (New York), `sentCents`, `count`. Unique `(memberId, kind, date)`. Only kinds with a daily limit have one: `p2p`, `external_out`, `external_in`. A cancelled transfer is taken out of its day again.
- **p2p_recipients** (D40, D47): `memberId`, `recipientMemberId`, `firstTransferId`, `firstDayCents` (sent in the 24 hours from `createdAt`; a record from before D47 gets it with the next transfer in those hours), `createdAt` (the first transfer's time). Unique `(memberId, recipientMemberId)`. Written with the first posted transfer, updated in the money transaction. Nothing to do with a saved list of recipients, which doesn't exist.
- **recipient_confirmations** (D43): `tokenHash` (unique), `memberId`, `recipientMemberId`, `expiresAt` (TTL, 15 min).
- **transfers with another bank** (D50), in the same collection: `kind` (`external_out | external_in`), `status` (`pending | processing | posted | returned | cancelled | failed`), only the member's own account (`fromAccountId` or `toAccountId`), `linkedAccountId`, `bankName`, `otherAccount` (name and masked number as they were), `businessDate`, `settlesOn`, `returnsOn`, `availableOn` (incoming only), `otherBankResult` (how the invented account answers; never leaves the server), `returnCode`, `failure`, `holdId`, `journalIds[]` (cut-off, settlement, return), `history[{ status, at, by }]`, `completedAt` (no step left to come), `cancelKey`, `emailDue`. `effectiveDate` is the day it was submitted.
- **transfers, Phase 4B**: `kind` `billpay`, `payeeId`, `scheduledFor`, `scheduleId`.
- **linked_accounts** (D51): `publicId` (random), `memberId`, `bankId`, `sampleId` (which invented account it is), `nickname`, `slot` (1–10), `uses` (raised by every transfer, so removing it and using it at once can't both win), `createdAt`. Unique `(memberId, bankId, sampleId)` and `(memberId, slot)`. No account or routing number anywhere. Removing deletes it; transfers keep the bank's name and the masked number.
- **payees** (bill pay): `memberId`, `name`, `category`, `accountRefLast4`, `outcome`.
- **schedules**: `memberId`, `template` (a transfer request), `frequency` (`once | weekly | biweekly | monthly`), `startDate`, `nextRunDate`, `endDate` or `remainingCount`, `status` (`active | paused | completed | cancelled`), `lastRunAt`, `lastResult`.

### Cards, deposits, notifications, disputes
- **cards**: `accountId`, `memberId`, `last4`, `expMonth`, `expYear`, `status` (`active | frozen | reported_lost | replaced`), `pinHash` (argon2, select:false), `pinSetAt`, `replacedById`.
- **check_deposits**: `memberId`, `accountId`, `amountCents`, `frontImageId`, `backImageId` (storage per Q3), `status` (`submitted | in_review | approved | rejected`), `reviewedBy`, `reviewNote`, `journalId`, `holdId`, `imagesDeleteAfter`.
- **notifications**: `subjectType`, `subjectId`, `kind`, `title`, `body`, `readAt`, `createdAt`, `link`.
- **email_outbox** (D48): `template`, `to` (masked), `transport` (`terminal | resend | practice`), `result` (`printed | sent | not_sent | kept`), `reason`, `createdAt`. Never the text or a code. Only in the test and walkthrough databases also `recipient`, `subject`, `text` and `html`, so tests can read them. TTL 30 days: messages from before D48 that hold codes go by that.
- **email_days** (D48): `date` (UTC, since Phase 4B), `count`. At most 90 a day through Resend.
- **disputes**: `memberId`, `journalId` (the disputed transaction), `entryId`, `amountCents`, `reason`, `status` (`submitted | provisional_credit | resolved_member | resolved_bank | withdrawn`), `provisionalJournalId`, `resolutionJournalId`, `assignedTo`, `history[]`.
- **reversal_requests**: `journalId`, `reason`, `amountCents`, `requestedBy`, `requiresSecondApprover` (amount ≥ threshold, Q6), `approvedBy` (must differ from `requestedBy`), `status` (`pending | approved | rejected | posted`), `reversalJournalId`.

### Operations
- **audit_logs** (append-only): `at`, `actor{ type: member|staff|system|job, id, role }`, `action` (enum, e.g. `auth.sign_in.success`, `hold.place`, `journal.reverse.request`), `target{ type, id }`, `ip`, `userAgent`, `requestId`, `sessionId`, `reason`, `changes` (summary, never secrets), `prevHash`, `hash` (SHA-256 chain for tamper evidence).
- **rate_limits**: `key` (`bucket:subject`), `count`, `resetAt`, `expiresAt` (TTL). Atomic `findOneAndUpdate` with `$inc` (Q2).
- **job_runs** (D49): `job`, `trigger` (`script | route`), `status` (`running | done | partly_failed | skipped`), `startedAt`, `finishedAt`, `done`, `failed` (counts). A record of what ran, nothing depends on it. **job_locks**: `_id` (the job), `holder`, `expiresAt`.
- **clock** (D49): one offset, only in the test and walkthrough databases.
- **statements**: no collection (D37). A statement is built from `ledger_entries` each time it is opened, and checked: opening balance + credits − debits = closing balance.
- **interest_accruals**: `accountId`, `businessDate`, `balanceCents` (end of day), `rateBps`, `accruedMicroCents` (integer, 1/10,000 cent, display only), `postedJournalId`. Unique `(accountId, businessDate)`.

## 4. Ledger design

### Rules (the MONEY RULES, as mechanics)
1. **Integer cents** everywhere (`Number.isSafeInteger` asserted; amounts > 0; max per entry far below 2^53).
2. **Double entry:** a journal has ≥ 2 entries; Σ debits = Σ credits; every entry > 0 cents. Checked in code before insert and by the rebuild check.
3. **One transaction:** `ledgerService.post(request, session)` runs inside `ledgerService.transaction(fn)`, which is `db.withTransaction` (`readConcern: snapshot`, `writeConcern: majority`) with the ledger's retry rules. Journal, entries, cached balances, holds, the transfer's status and the audit record commit together or not at all. Losing a race (a version, the next audit sequence number, an idempotency key) aborts and repeats the **whole** transaction (D33).
4. **Append-only:** `journals`, `ledger_entries`, `audit_logs` models register Mongoose `pre` hooks that throw on every update and delete operation. In Phase 7 the Atlas database user gets a custom role without `update`/`remove` on those collections. Corrections are reversing journals that point to the original with `reversesJournalId`.
5. **Balances derive from the ledger.** For each account touched, in a fixed order (sorted by id, to avoid deadlock-like write conflicts):
   `updateOne({ _id, version: v, ...(debit to member account ? { $expr: available ≥ amount } : {}) }, { $inc: { balanceCents: ±amount, version: 1 } })`. If nothing matched: if the version moved, throw a retryable `VersionConflict` (the transaction is repeated with jitter, up to `config.ledger.transactionRetries` times); if funds are short, `InsufficientFunds`; a frozen or closed account, `AccountNotOpen`. An `effectiveDate` before the account's latest one, or after today, is refused (D36). The entry stores `accountVersion = v + 1` and `balanceAfterCents`; the unique `(accountId, accountVersion)` index is a second guard.
6. **Idempotency:** every journal has a unique `idempotencyKey` (D35): the same key with the same content returns the first journal and moves nothing; with other content it is refused. Every money route requires an `Idempotency-Key` header with a UUID (missing or malformed: 400). The key record is written inside the money transaction, with the transfer, the journals, the audit record and the answer: all commit or none does (D39). Same key and content → the first answer again; same key, other content → 422; a refusal stores nothing. The journal's key is `transfer:<memberId>:<key>` (plus `:overdraft`).
7. **Rebuild check** (`npm run ledger:verify`, also run by tests and walkthroughs): for every account, `balanceCents == Σ credits − Σ debits` (signed by normal side) and `holdsCents == Σ active holds`; every journal balances; trial balance over all accounts is zero; no `(accountId, accountVersion)` gaps; every `balanceAfterCents` matches the running sum; dates never go back; every journal has all its entries and every entry its journal; the audit chain is intact and holds a record of every journal and every transfer; every transfer has its journals with the same amount, accounts and owners, and every own-account, member-to-member and overdraft journal has its one transfer; each day's limit usage equals that day's transfers; every sender and recipient pair has its first-transfer record, with the total of its first 24 hours; every transfer with another bank has exactly the journals and the hold its state requires, with the same amounts, accounts and dates, and every such journal and hold has its transfer; `ACH_CLEARING` and `EXTERNAL_SETTLEMENT_SIM` equal the transfers still on their way or settled. Read only. Accounts are named by masked number. Exits non-zero on any mismatch.

### Sign convention
Member deposit accounts are liabilities of the credit union: **credit increases** the balance. Internal GL accounts have their own normal side. `balance = Σ(entries on normal side) − Σ(entries on the other side)`.

### Worked examples (tested field by field)

**E1. Opening deposit, $5,000.00 into checking C (balance 0, version 0):**
| account | side | amountCents | accountVersion | balanceAfterCents |
|---|---|---|---|---|
| DEMO_FUNDING (normal debit) | debit | 500000 | n+1 | +500000 (cumulative issued) |
| C | credit | 500000 | 1 | 500000 |
Journal `type: opening_deposit`, memo "Opening deposit", initiator `system`.

**E2. Own transfer $250.00, checking C (500000) → savings S (0):**
C debit 25000 → balance 475000, version 2; S credit 25000 → balance 25000, version 1. Available C = 475000 − holds.

**E3. Member-to-member $40.00, A.checking → B.checking:** A debit 4000, B credit 4000; both versions +1; transfer `p2p` posted. Entry descriptions: "To Riley E." on A's, "From Jordan S." on B's (D41). Notifications to both come with the notification center (Phase 5).

**E4. To another bank, $100.00 from checking C (submitted on a business day before 4:00 PM ET; corrected by D50):**
- Submit: transfer `pending`, hold 10000 on C (available −10000, ledger unchanged). No journal.
- Cut-off (that business day, 4:00 PM ET): `processing`; hold `consumed` (holdsCents −10000) and journal `ach_out`: C debit 10000, ACH_CLEARING credit 10000. Ledger −10000, available unchanged.
- Settlement (next business day): journal `ach_settlement`: ACH_CLEARING debit 10000, EXTERNAL_SETTLEMENT_SIM credit 10000; `posted`.
- Return (one business day after settlement; the other bank couldn't take it: R02 closed, R03 no account found): journal `ach_return`: EXTERNAL_SETTLEMENT_SIM debit 10000, C credit 10000; `returned`, alert and email. R01 (not enough money) can't happen here: the money is already ours to send.
- Cancelled while pending: hold released, no journal. Account not open at the cut-off: `failed`, hold released, no journal.

**E4b. From another bank, $100.00 into checking C:**
- Submit: `pending`. Nothing else changes.
- Cut-off: `processing`; journal `ach_in`: ACH_CLEARING debit 10000, C credit 10000, and in the same transaction a hold of 10000 on C. Ledger +10000, available unchanged.
- Settlement (next business day): journal `ach_settlement`: EXTERNAL_SETTLEMENT_SIM debit 10000, ACH_CLEARING credit 10000; `posted`.
- Second business day after settlement: hold `released`. Available +10000.
- Return (one business day after settlement, so while the hold is there; R01 not enough money, R02 closed): hold `consumed` and journal `ach_return`: C debit 10000, EXTERNAL_SETTLEMENT_SIM credit 10000; `returned`. Available doesn't change, so the account can't go below zero.

**E5. Mobile check deposit $1,200.00, approved by staff:** journal `check_deposit`: CHECK_CLEARING debit 120000, C credit 120000; at approval two holds: 27500 with `releaseAt` = next business day, and 120000 − 27500 = 92500 with `releaseAt` = second business day (Q18: Regulation CC's next-day amount is $275 since 2025-07-01). Staff can release early (audited). Rejected deposits post nothing.

**E6. Savings interest for December:** daily job stores `interest_accruals` (end-of-day balance × rate). Month-end posting: `interest = roundHalfEven(Σ dailyBalanceCents × rateBps / (10000 × 365))`, computed with BigInt; journal `interest`: INTEREST_EXPENSE debit, S credit. Zero interest posts nothing.

**E7. Monthly service fee $5.00 (checking, average daily balance < $500.00):** C debit 500, FEE_INCOME credit 500. Fees never overdraw: if available < fee, the fee is waived (not partly charged) and the waiver is audited (decision D9).

**E8. Staff reversal of journal J (two entries, 30000):** new journal `reversal` with the same accounts and sides swapped, `reversesJournalId = J`. If J's credit side was a member account and reversing would make it negative, the reversal is refused with a message (staff must place a hold or contact the member); overdraft is never created by staff action. Amount ≥ threshold needs a second approver (Q6).

**E9. Dispute with provisional credit $60.00:** DISPUTE_PROVISIONAL debit 6000, C credit 6000. Resolved for the member: DISPUTE_LOSS debit 6000, DISPUTE_PROVISIONAL credit 6000 (member unaffected). Resolved for the bank: C debit 6000, DISPUTE_PROVISIONAL credit 6000 (can take the member to the available balance only; a shortfall stays as a hold note for staff, never a negative balance).

**E10. Overdraft protection:** paying $300.00 from C with available 10000 and protection from S: in the same transaction, journal `overdraft_protection` S debit 20000 → C credit 20000, then the payment journal. Both in one transaction with one transfer (`overdraftCents` 20000). C ends with exactly what was on hold, so available 0. No fee (Q17).

### Internal GL accounts are write hot spots
Internal GL accounts (`DEMO_FUNDING`, every `*_CLEARING` account, `INTEREST_EXPENSE`, `FEE_INCOME`...) are versioned like member accounts, so **every** journal touching one serialises on its `version`. Many sign-ups funding at once (each posting opening deposits from `DEMO_FUNDING`) collide, and so does every transaction on the end of the audit chain. The transaction is repeated with jitter (D33). Tested with 20 members verifying at once: all funded exactly once, versions gap-free, ledger verify passes.

### Concurrency
Two transfers draining the same account at once: both read version v; one commits v+1; the other's conditional update matches nothing (or MongoDB raises a write conflict, retried by `withTransaction`), it re-reads, sees insufficient funds and fails with `InsufficientFunds`. Test: N parallel requests (different idempotency keys) against an account holding exactly one transfer's worth; exactly one succeeds; ledger verify passes.

## 5. Auth design

### 5.1 Tokens and cookies
| Cookie | Content | Attributes |
|---|---|---|
| `__Host-sc_at` (member) / `__Host-sc_staff_at` | Access JWT (jose HS256), 10 min, `aud` = `member-access` / `staff-access`, `sub`, `sid` (session id), `role` | httpOnly, Secure, SameSite=Strict, Path=/ |
| `__Secure-sc_rt` / `__Secure-sc_staff_rt` | Opaque refresh token (32 random bytes, base64url) | httpOnly, Secure, SameSite=Strict, `Path=/api/v1/auth/refresh` (or `/api/v1/staff/auth/refresh`) |
| `__Host-sc_csrf` | CSRF token (random), readable by JS | Secure, SameSite=Strict, Path=/ |
| `__Host-sc_dev` | Device id (random), 1 year. Says who is asking only together with a `devices` record | httpOnly, Secure, SameSite=Strict |
| `__Host-sc_mfa` / `__Host-sc_staff_mfa` | `mfa_pending` JWT, 5 min, `aud` = `member-mfa` / `staff-mfa`, `sub`, `jti` (a `pending_sign_ins` record, used once). Opens only the code step | httpOnly, Secure, SameSite=Strict, Path=/ |
| `__Host-sc_staff_setup` | Staff first-sign-in setup JWT, 10 min, `aud` = `staff-mfa-setup`. Opens only the setup routes | httpOnly, Secure, SameSite=Strict, Path=/ |
| `__Host-sc_signed_in` | `1` while a member session may exist; no secret. Lets the `proxy.ts` page guard hand an expired access token over to the client's silent refresh instead of redirecting to sign-in (the refresh cookie is not sent to pages because of its path). Lifetime = session absolute lifetime; cleared on sign-out. Staff have their own, `__Host-sc_staff_signed_in` | httpOnly, Secure, SameSite=Strict, Path=/ |

In development (http://localhost) the prefixes and `Secure` are dropped, as conversion-tool does (`config.security.cookiePrefix`).

- **Every authenticated request** verifies the JWT, then loads the session by `sid` (indexed, cached per request) and refuses revoked/expired sessions. Revocation ("sign out other devices", staff lock) takes effect immediately.
- **Refresh** (`POST /auth/refresh`): look up by token hash. Current token → issue a new refresh token in the same family, keep the old hash in `retiredTokenHashes` (last 50 per session), new access token. A **rotated** token presented again: within a 10 s grace (two tabs refreshing at once) → 401 without revoking; after that → **reuse detected**: revoke the whole family, audit `auth.refresh.reuse_detected`, notify the member. Absolute session lifetime 12 h member / 8 h staff; idle timeout 30 min member / 15 min staff.
- **In the browser:** tabs take turns refreshing (a Web Lock named `sc-refresh`; staff refresh uses its own, `sc-staff-refresh`), so the grace answer never costs a tab its page. A refresh without a refresh cookie also clears any access cookie left over. When a session ends (sign-out, or a 401 that can't be refreshed) the app goes to sign-in with a **full page load**, never the client router: prefetched pages and anything else held in memory for the signed-in member are dropped.

### 5.2 Passwords
argon2id (`@node-rs/argon2`), m=19 MiB, t=2, p=1 (OWASP minimum), parameters stored in the hash. Concurrency cap and dummy hash as in conversion-tool. Policy: 12–128 characters, checked against a small common-password list; no composition rules.

### 5.3 Sign-up and email verification
Membership application (made-up details only) → member `pending_verification` → 6-digit code by email to the address they gave (hashed, 10 min, 5 attempts, 60 s resend cooldown: conversion-tool's OTP pattern) → `active`, checking + savings accounts opened, opening deposits posted (Q13 for amounts, D34). Same answer whether or not the email exists: the page says "We sent a code to j•••@example.com". An address that already has a membership gets a notice instead of a code. Both cases send one email before the answer, so both take as long, and when it can't be sent both say so and offer to send it again (D48).

### 5.4 Sign-in, lockout, MFA
- **One message for every failed sign-in** (owner-approved 2026-12-15): whether the password is wrong, the email is unknown or the account is locked, the answer is exactly the same message, status and shape ("Email or password is incorrect."), with the same timing (a dummy argon2 hash runs for unknown emails).
- **Lockout (Phase 1B):** 5 failures within 15 min → locked for 15 min (`sign_in_locks.lockedUntil`). Failures are counted **per email, including unknown emails** (in `sign_in_locks`, keyed by the normalised email hash), so locking behaves the same for an address with or without an account and reveals nothing. While locked, even the right password gets the same single message. Failures while locked don't extend the lock; a completed sign-in or a password reset clears it. Member gets one notification + one email log entry per lock. Staff locks (`lockedByStaff`) need staff unlock. Details: D27.
- **TOTP (optional for members, required for staff):** RFC 6238 (`otpauth`), 30 s, 6 digits, ±1 step; secret sealed with `secretBox` (AES-256-GCM, key `TOKEN_ENCRYPTION_KEY`); last used step stored to block replay; 10 single-use recovery codes (argon2-hashed). Password OK + MFA on → short-lived (5 min) `mfa_pending` token in a cookie, then `/mfa` page. MFA attempts rate-limited and counted toward lockout; a right password alone never clears the counter (D27). The token is single use and dies with a password reset (D28). Turning TOTP off or replacing the recovery codes needs the password and a current code or recovery code.
- **New device:** no `__Host-sc_dev` cookie or unknown device hash on a completed sign-in (after TOTP, when it is on) → notification + email "New sign-in from Chrome on macOS", with the IP prefix, never the full address. The browser that verified the email is known from then on.

### 5.5 Password reset
`POST /auth/forgot-password` always gives the same answer, status, cookies and comparable timing, whatever the email. If it belongs to an active member, a 6-digit code (hashed, 15 min, 5 attempts, 60 s resend cooldown) is emailed to the member's own address, after the answer is sent (D30).

**Where the code goes (D48):** always to the member's own address, whatever browser asks. The page says the same for every address: "If this email belongs to a member, we sent it a 6-digit code." It never says that sending failed, because that would show that the member exists.

`POST /auth/reset-password` takes email + code + new password (same rules as sign-up). Every refusal (wrong, expired or used-up code, unknown or unverified email) is one generic message. Success uses up the code, revokes **all** the member's sessions, forgets every known browser of the member except the one doing the reset if it was already known (D26), ends pending MFA steps and unconfirmed TOTP setups (D28), clears the lock, audits and notifies. It doesn't sign in, doesn't turn TOTP off, and doesn't verify an unverified email.

### 5.6 Session management
`GET /sessions` lists the member's active sessions (label, approximate location = IP prefix only, last used, "this device"), never token hashes or family ids. `DELETE /sessions/:id` (another member's id answers 404; the current one behaves like signing out) and `POST /sessions/revoke-others`.

**Ending a session also ends the browser's trust (D26).** Sessions are ended first, then browsers forgotten, then a waiting reset code cancelled, in that order, so a sign-in or a code request that is still running can't slip through. `revoke-others` forgets every device but the current one; ending one session forgets that session's device unless it is the current browser; refresh token reuse (§5.1) forgets that session's device. A forgotten browser counts as new at its next sign-in and causes an alert. Signing out (the button, or ending the current session) forgets nothing.

### 5.7 Staff sign-in
Separate pages (`/staff/sign-in`), routes (`/api/v1/staff/...`), cookies and audiences; a member token can never reach a staff route or the reverse. MFA enrolment is forced at first sign-in: until it is confirmed there is no session, only the setup token. Staff can't turn TOTP off. Staff sessions are shorter. Security emails to staff go to their own address, like a member's.

### 5.8 Email (D48)
One service, `email.send()`, with a fixed set of templates. `EMAIL_TRANSPORT` decides: `terminal` (also `log` and no value) or `resend`. The database decides first: in the test and walkthrough databases nothing is ever sent or printed, only stored in full.
- **Terminal:** the whole email, with its code, is printed in the terminal of the running server. Allowed only when `APP_URL` is localhost or a loopback address and no hosting variable (VERCEL and the like) is set; otherwise the server refuses to start and names the setting. NODE_ENV doesn't decide it: the production build also runs on the laptop.
- **Resend:** `POST https://api.resend.com/emails` with `fetch`. Refuses to start without `MAIL_FROM` or `RESEND_API_KEY`. 5 s per try; one more try after a network error, a time-out, a 5xx, a rate limit or an answer we can't read, with the same `Idempotency-Key` (the outbox record's id), so it can't send twice. A quota or any other refusal isn't tried again. At most 90 a UTC day, the day by which Resend counts its 100 (Phase 4B; it was the New York day before).
- **Never sent:** reserved addresses (example.com, example.net, example.org, .test, .example, .invalid, .localhost).
- Logs and `email_outbox` hold the template, the result and the masked address. Never a code, a key, the text or the full address.
- Every email is plain text and simple HTML from the same content: names escaped, no links, images or tracking, and the footer line at the end.

## 6. Roles and permissions

| Permission | member | teller | support | compliance_admin |
|---|---|---|---|---|
| Own accounts, history, transfers, cards, disputes | ✓ (own only) | | | |
| Look up members, view balances and history (read-only) | | ✓ | ✓ | ✓ |
| Place / release holds | | ✓ | | ✓ |
| Review check deposits (approve/reject) | | ✓ | | ✓ |
| Lock / unlock member sign-in | | | ✓ | ✓ |
| Revoke a member's sessions | | | ✓ | ✓ |
| Request a reversal | | ✓ | | ✓ |
| Approve a reversal (second approver, never the requester) | | | | ✓ |
| Resolve disputes, post provisional credit | | | | ✓ |
| View audit log | | | own actions | ✓ all |
| Open the staff console and view own staff profile (D29) | | ✓ | ✓ | ✓ |
| Set or edit any balance | ✗ never | ✗ never | ✗ never | ✗ never |

Enforced by `auth.requireStaff(req, Permission.X)` on every staff route (a `Permission` enum and a role → permissions map in config; a test compares the map with this table). Members: every query is scoped by `memberId` from the session; another member's resource answers **404** (not 403). Tests with two members and every role on every route.

## 7. Money flows

| Flow | States | Ledger effect | Holds | Limits |
|---|---|---|---|---|
| Own-account transfer | posted (instant) | E2 | none | $25,000.00 per transfer, no daily limit |
| Member-to-member (by email or Member number, D42) | posted (instant); the review shows the recipient's masked name ("Jordan R.") before submit | E3, E10 | none | $2,500.00 per transfer, $5,000.00 per New York day, $500.00 in all to a new recipient in the first 24 hours (D47) |
| To another bank (D50) | pending → processing → posted / returned; cancelled while pending, before the cut-off moment; failed when the account isn't open at the cut-off | E4 | at submit, used up at the cut-off | $5,000.00 per transfer, $10,000.00 per New York day |
| From another bank (D50) | the same states | E4b | at the cut-off, until the second business day after settlement | the same two limits, counted separately |
| Bill pay | same as ACH out, with payee; "delivery by" date shown | like E4 with BILLPAY_CLEARING | at submit | daily |
| Scheduled / recurring | schedule → on run date the job creates the transfer with idempotency key `schedule:<id>:<date>` | as above | as above | checked at run time; failure notifies, never retries into an overdraft |
| Mobile check deposit | submitted → in_review → approved / rejected → (holds released: first $275.00 next business day, rest second business day) | E5 | yes, two holds | per-check, daily |
| Interest | daily accrual, monthly posting | E6 | | |
| Fees | monthly | E7 | | |
| Reversal | requested → (approved) → posted | E8 | | second approver ≥ threshold |
| Dispute | submitted → provisional_credit → resolved | E9 | | |

**Limits** are per member, not per account, live in `config.transfers` and are checked again inside the transaction (D40). Own-account transfers and overdraft protection don't count towards them. A reversal or a return doesn't give a day's limit back; cancelling does. The 24 hours of the limit for someone new run from the first posted transfer from this sender to this recipient.

**Who can receive:** an active member (email verified, not locked by staff, not closed) with an open checking account. The 15-minute lock after wrong passwords is not such a lock: it protects sign-in only, and letting it stop a payment would show that someone is guessing a password.

**Refusals** (not enough money, a limit, a confirmation that no longer holds, a key used for something else) move nothing, store no key, name what is available or left today, and are audited with a reason code: never the note, an email or an account number.

**Overdraft protection** is a switch on the checking account, off by default, changed only by the member (audited). It covers transfers to another member from checking, with exactly the missing amount, and never a transfer to another bank.

Insufficient funds: a debit needs `available ≥ amount` (after optional overdraft protection, E10). No member account goes below zero by any member action, job or staff action. Holds reduce available, not ledger.

Business days and cut-offs (Q5): America/New_York; Monday–Friday excluding Federal Reserve holidays (New Year's Day, MLK Day, Presidents Day, Memorial Day, Juneteenth, Independence Day, Labor Day, Columbus Day, Veterans Day, Thanksgiving, Christmas; a Sunday holiday is observed Monday; a Saturday holiday is not moved, as the Fed does). `business-calendar` computes it, with no list of years; a test compares 2025 to 2028 with the Federal Reserve's own schedule. Cut-off 4:00 PM ET: at 3:59:59 PM a transfer's business date is today, from 4:00:00 PM on, or on any other day, the next business day. Settlement, returns and the end of a hold are due from the start of their day in New York.

## 8. Scheduled jobs and the clock (D49)

**Jobs.** Phase 4A: `ach-cutoff`, `ach-settlement`, `ach-returns`, `hold-release`. `due` runs whatever is due, in that order. Phase 4B and 5 add recurring transfers, interest and fees.
- Each transfer is handled in its own transaction and moves only if it is still in the state the step expects. That alone makes a job safe to run twice, two at once or again after a crash. One failure doesn't stop the others; it is counted, logged and tried again by the next run.
- A lock with an expiry stops overlapping runs from doing the same work for nothing. Nothing depends on it.
- Catch-up: each transfer carries the dates of its steps from the moment it is submitted. After days without a run, one run takes it through every step that is due. Every posting is dated the day it is really made, so finished statements never change (D36, D37).
- `hold-release` leaves a hold alone while its transfer still has a step to come, also when it runs alone, so a late return always finds its money.

**Running them.** Laptop: `npm run jobs:run -- due` (or one job), `npm run jobs:watch` (what is due, every minute). Host: `GET` or `POST /api/internal/jobs/due` with `Authorization: Bearer <secret>`, matching `JOBS_SECRET` or `CRON_SECRET`, whichever are set (Phase 4B: before, `CRON_SECRET` counted only without `JOBS_SECRET`, which refused Vercel's calls when both were set). On Vercel, set `CRON_SECRET`. No secret configured: 404. Each secret that is set is compared in constant time, every time, limited per address, cookies ignored, never cached; the answer holds counts only.

**Clock.** `clock.now()` gives the time for everything about money: posting dates, limits, holds, transfers, statements, jobs. Sessions, codes, two-factor, rate limits, confirmations, stored answers and the audit log's time always use the real time. In the test and walkthrough databases, decided by the database's name, a script can move it forward, never back. There is no route or variable for it, and any other database refuses and ignores an offset. Pages get the credit union's date from the API, never from the visitor's own clock.

## 9. Security

- Passwords argon2id; cookies per §5.1; short access + rotating refresh with reuse detection; sessions revocable.
- **CSRF:** SameSite=Strict + `proxy.ts` origin/`Sec-Fetch-Site` check on every non-GET `/api` request (conversion-tool) + double-submit header `X-CSRF-Token` matching `__Host-sc_csrf` (constant-time compare). The job route is exempt: it ignores cookies and needs a bearer secret (D49).
- **Rate limits** (Mongo-backed, Q2), by client address and by account: sign-in, MFA, sign-up, verify, resend, forgot/reset, refresh, recipient lookup (to stop anyone collecting who is a member: 20 an hour per member, 40 per address), every money write (30 and 60 per 15 min), linked accounts, the job route, check upload.
- **Money routes** (SEC-006, LED-007): CSRF and origin → limit per address → live member session → limit per member → `Idempotency-Key` → Joi with unknown fields refused. A test follows the calls in the code from every route to `ledgerService.post` and `reverse`, and to placing or ending a hold, and fails for a route that reaches one of them and lacks one of these. The job route is the one exception, by name: it has its secret instead, and every step is guarded by the transfer's state. Verifying the email and completing a sign-in also reach it, for the opening deposits only (D34): fixed amounts with fixed keys.
- **Input:** Joi with unknown fields rejected; `sanitizeFilter` + `strictQuery`; body size limit per route (JSON 32 KB; uploads per Q3); ObjectId validation.
- **Authorization:** role/permission check on every route; member scoping on every query; 404 for other members' resources.
- **Headers** (`proxy.ts`, from config): CSP with a per-request nonce (`script-src 'self' 'nonce-…' 'strict-dynamic'`; `style-src 'self' 'nonce-…'` with the nonce passed to MUI's Emotion cache; `img-src 'self' data: blob:`; `connect-src 'self'`; `frame-ancestors 'none'`; `form-action 'self'`; `base-uri 'none'`; `object-src 'none'`), `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (camera allowed `self` only on the check-capture page), `Cross-Origin-Opener-Policy: same-origin`, HSTS on HTTPS, `X-Robots-Tag: noindex`.
- **Secrets:** only in env, read only in `config`; TOTP secrets sealed; refresh tokens, OTPs, reset codes, recovery codes and PINs stored only as hashes; gitleaks before every commit; `.env*` git-ignored except `.env.example`.
- **Uploads (check images):** JPEG/PNG by magic bytes (not the extension or header), ≤ 2 MB each before processing, ≤ 4000 px, re-encoded with `sharp` (drops EXIF/GPS), served only to the owner and staff with `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, never from `public/`.
- **Audit:** every auth event, staff action, money write, limit change, lock and export, with actor, ip, user agent, requestId, session id. Hash-chained. Staff can't delete it; nobody can edit it.
- **Privacy in logs:** no codes, tokens, passwords, full emails (masked `j***@example.com`), or connection strings. The one exception is the terminal transport on the laptop, which prints the whole email on purpose (§5.8).

## 10. Testing plan

| Layer | Tool | Database | What |
|---|---|---|---|
| Unit | Vitest | none or `_test` | money formatting/parsing, calendar rules, ABA/demo-id/card display rules, idempotency hashing, interest math (BigInt, half-even), validators (unknown fields rejected) |
| API | Vitest, route handlers called directly | `stallioncrestcu_test` | every route: success, validation, unauthenticated, wrong role, other member's data (two members), rate limit, CSRF, idempotency replay and mismatch |
| Network | Vitest | none | every test fails if anything in it tries to reach an address outside this computer; Resend is a fake of its API |
| Jobs and time | Vitest | `_test` | every step, twice, at once, after a failure behind each write, and after days without a run; a random sequence with a fixed seed against a ledger kept by hand |
| Ledger | Vitest | `_test` | E1–E10 field by field; append-only hooks throw; rebuild check passes and catches a planted mismatch |
| Concurrency | Vitest | `_test` | 20 parallel debits on an account funded for one: exactly one succeeds; ledger verify passes; same with P2P both directions (A→B and B→A at once) |
| E2E + walkthrough | Playwright Chromium | `stallioncrestcu_walkthrough` (reset before each run) | per phase: dev mode and production build × phone (390×844) and desktop (1440×900), all at full network speed (owner-approved 2026-12-15); results written to `docs/qa/<timestamp>-phase-N/results.json`; the report counts failed steps from that file |
| Design checks | Playwright + `@axe-core/playwright` | walkthrough | axe 0 violations; every interactive element ≥ 48×48 px; no amount clipped (`scrollWidth ≤ clientWidth`); nothing under the FAB (bounding-box overlap test); footer line visible and never covered on every page; phone, tablet (820×1180), desktop |
| Speed | none | none | No speed test in any phase, including Phase 7 (Lighthouse page speed and API timing removed, owner-approved 2026-12-15). |
| Money snapshot | script | dev DB (read only) | before and after every test run: count, Σ per account and latest journal id of `stallioncrestcu_dev`; must be identical |

A guard in the test setup throws if `MONGODB_DB_NAME` doesn't end in `_test` (Vitest) or `_walkthrough` (Playwright), so tests can never touch the dev DB with seeded demo money.

## 11. Phase plan (adjusted to the conventions)

Each phase ends with a report and STOP. Feature ids refer to [feature_list.json](../feature_list.json).

0. **Docs** (this phase).
1. Split into two sessions (owner-approved 2026-12-15), each with its own review and STOP:
   - **1A. Foundation and member sign-in.** Make `init.sh` work; project setup per CONVENTIONS.md; remove Tailwind; MUI theme (light); demo banner; landing page; about-this-demo page; split-screen auth layout; member sign-up (Demo ID), email verification through the demo inbox, sign-in, sign-out; database-backed sessions with short access tokens and rotating refresh tokens with reuse detection; CSRF; rate limits; security headers and CSP; audit records for auth events; seed of demo members (no money); Vitest and Playwright harness with database guards, results file, money snapshot script, walkthrough.
   - **1B. Rest of auth.** Optional TOTP for members, account lockout, password reset, session list and sign-out of other devices, new-device alerts, staff sign-in with forced TOTP, staff seed, role checks on staff routes.
2. **Accounts and ledger.** `account`, `ledger`, `hold` (model and service, no route), `statement`; unique idempotency keys on journals (D35); audit inside money transactions (D33); opening deposits at email verification, at the next sign-in of older members, and in the seed (D34); balances (ledger vs available), history with search/filters/running balance, statements (printable), CSV export; `ledger:verify`; E1, E2 tests.
3. **Internal movement.** `idempotency` (the HTTP `Idempotency-Key` layer, D35, D39), `transfer` (internal, p2p, recipient lookup by email or Member number, D42, D43), limits that hold under parallel requests (D40), a description for each side (D41), insufficient funds, overdraft protection, holds respected by transfers, rate limits on money routes, concurrency and random-sequence tests, `ledger:verify` for transfers and limits. No external transfer, bill pay, schedule, card, deposit, interest, fee, notification center or staff tool.
4. Split into two sessions (owner-approved 2026-12-16), each with its own review and STOP:
   - **4A. Real email and other banks.** Email through Resend or the terminal, and no Inbox (D48); the clock, the business-day calendar and the job runner (D49); linked accounts at invented banks (D51); transfers to and from them, with returns and cancelling (D50); the 24-hour limit for new recipients (D47).
   - **4B. Bill pay and schedules.** `payee`, bill pay, scheduled and recurring transfers.
5. **Cards, deposits, jobs.** `card` (freeze, PIN, lost), `check-deposit` (upload, review queue for staff minimal view, holds, release job), `interest`, `fee`, certificate (CD) account, notification center and email log UI.
6. **Staff console.** Member lookup, read-only balances/history, holds, check review, reversals with second approver, disputes with provisional credit, member lock/unlock, audit log viewer.
7. **Polish and deploy-readiness.** Performance, full accessibility pass, security review checklist, Atlas switch (least-privilege users incl. append-only role, IP access list), staging notes, scheduler wiring for the chosen host.

## 12. Decisions (with my recommendation; D1–D25 approved by the owner; D26 decided by the owner 2026-12-15; D27–D38 approved by the owner 2026-12-15; D39–D46 approved by the owner 2026-12-16; D47–D51 set by the owner's Phase 4A prompt, details for review)

| # | Decision | Recommendation / choice | Why |
|---|---|---|---|
| D1 | Identity number | Generated **Member number** `XXXX-XXXX` (called Demo ID, `DEMO-XXXX-XXXX`, until 2026-12-15), no SSN field | ITINs start with 9 too; a 900–999 SSN field could still collect a real ITIN |
| D2 | Card numbers | Store `last4` only; never a PAN | Nothing can pass Luhn or match an issuer |
| D3 | Routing number | `990000001` | Prefix 99 invalid; fails ABA checksum (verified) |
| D4 | Account numbers | `SC` + 10 digits with a check digit; shown as "••••1234" | Clearly not a real bank format; check digit catches typos in P2P/staff lookup |
| D5 | Ledger shape | `journals` + `ledger_entries` + cached balance with `version`, unique `(accountId, accountVersion)` | Double entry, running balance for free, two concurrency guards |
| D6 | Member and staff identities | Separate collections, cookies, audiences, routes | A member token can never act as staff |
| D7 | Sessions | DB-backed sessions checked on each request + 10-min JWT | Immediate revocation; required for "sign out other devices" |
| D8 | Password hashing | argon2id via `@node-rs/argon2` | Spec requires argon2/bcrypt; prebuilt binaries avoid native build issues |
| D9 | Fees when funds are short | Waive and audit; never overdraw | "No member account below zero" rule stays absolute |
| D10 | Demo clock | Test/walkthrough-only time offset | ACH/holds/month-end must be walkable in minutes (details: D49) |
| D11 | Interest math | Daily accrual records; monthly posting of `roundHalfEven(Σ daily balance × rate / 365)` with BigInt | Integer-only, deterministic, testable |
| D12 | Statements | Printable HTML page + browser "Save as PDF"; CSV export endpoint | No PDF library, accessible, fast |
| D13 | Validation | Reject unknown fields (CONVENTIONS C1) | Spec |
| D14 | Styling | MUI only, Tailwind removed | One system |
| D15 | Charts | `@mui/x-charts` (the reference used recharts) | Stays in MUI, theme-aware |
| D16 | Tests | Vitest + Playwright; real Mongo replica set in Docker | Transactions behave as in production |
| D17 | Check images | GridFS in the same MongoDB (pending Q3) | No extra service or credentials; works locally and on Atlas |
| D18 | Rate limits | MongoDB collection with TTL (pending Q2) | Works on serverless and Atlas; no new service |
| D19 | P2P recipient privacy | Lookup by exact email/username returns only a masked name; rate-limited | Prevents member enumeration |
| D20 | Overdraft | No overdraft lines; optional protection transfer from own savings, no fee | Simple and safe for a demo |
| D21 | Phase 1 split | Phase 1 runs as 1A (foundation, member sign-up/verify/sign-in/sign-out, sessions, CSRF, rate limits, CSP, audit, seed, test harness) and 1B (TOTP, lockout, reset, session list, new-device alerts, staff) | Owner-approved 2026-12-15; each half fits one session with a full walkthrough |
| D22 | Light theme only until Phase 7 | Ship the light tokens only; dark tokens stay documented in design.md as "not shipped; Phase 7 option"; no theme toggle | Owner answer Q12; halves the axe/contrast surface while the app grows |
| D23 | CSP style attributes | **Approved by the owner 2026-12-15.** Needed. Production CSP adds only `style-src-attr 'unsafe-inline'`; `<style>` elements stay nonce-only (`style-src 'self' 'nonce-…'`), scripts nonce + `'strict-dynamic'`. In `next dev` only, `style-src 'self' 'unsafe-inline'` (and `'unsafe-eval'` for scripts), as the Next.js 16 CSP guide says | Browser test 2026-12-15 (Chromium, production build): without it, 1–5 `style-src-attr` violations per page, all from style attributes MUI itself renders (`Paper` `--Paper-shadow`, `Collapse` `min-height:0px`, `Skeleton` height); none from our code. With it: 0 violations, 0 console errors on /, /about-this-demo, /sign-in, /sign-up, /verify-email, /demo-inbox. Dev mode: 35 `style-src-elem` violations per page, all from Next.js's own dev tools (`next-devtools` chunk, `<nextjs-portal>` shadow root), which inject `<style>` without a nonce; `devIndicators: false` did not remove them. Style attributes cannot run script, so the remaining risk is CSS-only. |
| D24 | Cache Components | **Approved by the owner 2026-12-15.** `cacheComponents` and `partialPrefetching` **off** | A nonce CSP needs every page rendered per request (Next.js 16 CSP guide: nonces and Partial Prerendering don't mix). Test 2026-12-15: with Cache Components on, reading the nonce with `headers()` in the root layout failed the build (`/_not-found`: uncached runtime data during prerendering); it built only with `export const instant = false` on the root layout, which makes every route fully blocking, so Cache Components gave nothing. It also keeps visited routes alive in hidden `<Activity>` trees, which after sign-out would keep member UI in the DOM. Revisit if Next.js ships nonce support for prerendered shells. |
| D25 | Demo inbox scope | **Replaced by D48 (2026-12-16).** Approved by the owner 2026-12-15. Outbox messages carry the SHA-256 of the requesting browser's `sc_inbox` token; `GET /api/v1/demo-inbox` shows only those (Q10). Sign-up with an email that already belongs to an active member answers exactly like a new sign-up and puts an "existing membership" notice (no code) in the requester's inbox; resend codes go only to the inbox that started the sign-up | No member enumeration from the sign-up form; another browser never sees someone else's codes; the requester still learns, privately, why no code arrived |
| D26 | Where password reset codes appear | **Where codes appear: replaced by D48 (2026-12-16); known browsers and forgetting them stay.** Owner decision 2026-12-15. A reset code goes to the requesting browser's demo inbox only if that browser is already a known device of that member (`sc_dev` matches a `devices` record, written only after a completed sign-in or email verification). Otherwise the message goes only to `email_outbox` with no inbox token, and nothing is shown. The page says the same thing in every case. The same rule covers every security email (lock notice, new-device alert, password changed, two-factor changes): never placed in the inbox of an unknown browser | The demo inbox shows messages to the browser that asked for them. For a reset, that would let anyone reset anyone's password by typing their email and reading the code. **Fixed in Phase 2 (owner, 2026-12-15):** known browsers were never forgotten, so someone who had signed in once with a stolen password could take the account back after a reset. Now a reset, "sign out other devices", ending a session and refresh token reuse forget the browsers they lock out and cancel any waiting code (§5.5, §5.6). **Completed in Phase 3 (owner, 2026-12-15):** the Security page showed that button only when another session was listed, so a browser that had signed in and out again could not be forgotten. "Sign out and forget other browsers" is now always there and says what it does. **Accepted limit:** before any of those actions, a person who knows the password of a member without two-factor can make their own browser known by signing in. Accepted for this project, because no real email is sent |
| D27 | How the lock counts, and how it works with the `signInAccount` rate limit | One atomic counter per email hash, taken **before** the password or code is checked and given back when the password was right but sign-in isn't complete; the 5th failure locks for 15 min. The rate limit (10 sign-in requests per email per 15 min) stays, checked first. Both use only the email as typed, so each answers the same for a known and an unknown email: attempts 1–10 get the one 401 message, locked or not; from the 11th, 429. A password reset clears both for that email. Password and code checks on the Security page use the same counter | Counting first means 20 guesses sent at once still get only 5 tries. Giving back a right password keeps "5 failures" exact, and never clears the counter, so someone with the password can't buy unlimited code guesses |
| D28 | Pending sign-ins | The `mfa_pending` and staff setup cookies are signed tokens that also need a live `pending_sign_ins` record, deleted on use. Members and staff have a `securityVersion`, raised by a password reset and compared after every new session is made | Single use and instant cancelling need server state; the version closes the gap where a sign-in with the old password finishes just after a reset |
| D29 | Permission for the staff home page | One row added to the §6 table, "Open the staff console and view own staff profile", held by every role. "View audit log" is two permissions: own actions (support) and all (compliance_admin) | Every staff route must name a permission and no existing row fits; borrowing "Look up members" would be wrong |
| D30 | Work that only a real account causes | The lock notice and the reset code are written after the response is sent (Next.js `after`); counting, hashing and audit happen before it for every email | Those extra writes would otherwise make a known email answer slower. `after` is best effort: if the server stops at that moment the message is lost, and the member asks again |
| D31 | TOTP libraries and the QR code | `otpauth` 9.6.0 for RFC 6238, `qrcode` 1.5.4 run on our server; the QR code is sent as a PNG data URL, which the CSP already allows (`img-src data:`) | No outside service sees the key; no CSP change |
| D32 | Walkthrough browsers have their own addresses | Each browser in the 1B walkthrough sends its own documentation-range address (RFC 5737) as `X-Forwarded-For` | Different people have different addresses; with one shared address the per-address sign-in limit would stop the run |
| D33 | Audit inside money transactions | Outside a transaction `auditService.record(input)` keeps its own retry on a taken sequence number. Inside one, `record(input, session)` tries once: a taken number (duplicate key or write conflict) becomes the retryable `AuditChainConflict`, which aborts everything and repeats the whole transaction on a new snapshot. `ledgerService.transaction` retries it like a version conflict, up to 40 times with growing, jittered waits (capped at 250 ms). Money is written first and audit last, so the end of the chain is held for as short as possible | A duplicate key aborts a MongoDB transaction, and its snapshot never shows the new end of the chain, so retrying inside can't work. The unique `seq` still makes a fork impossible, and a record exists only if its money does. Rejected: writing the audit record after the commit (a crash loses it), a separate chain per area (more to verify, no single order) |
| D34 | When accounts open | Checking, savings and both opening deposits are created in the transaction that marks the email verified. An active member without accounts gets them at the next completed sign-in through the same `accountService.open`. Exactly once: the unique (member, type) index and the keys `opening:<memberId>:checking` and `opening:<memberId>:savings`. New members get $1,000.00 and $2,000.00; the seed opens its members with $5,000.00 and $10,000.00. If a seeded member signed in before the seed ran, the seed posts one more "Opening deposit" for the difference, with its own key (`opening-seed:<memberId>:<type>`) | No verified member without accounts, and no accounts for an unverified email. The difference is measured against the opening deposits, not the balance, so it stays right after money moves, and nothing already posted is changed. Sign-in never has to know who is a seeded member |
| D35 | Idempotency | Every journal has a unique `idempotencyKey` from Phase 2 on, with a hash of its content. The HTTP `Idempotency-Key` layer comes in Phase 3 with the first money route; LED-007 stays false until then | Phase 2 has no route that moves money; the key on the journal already stops a double posting from any caller |
| D36 | Dates | `effectiveDate` is a calendar date in America/New_York, stored as the text `YYYY-MM-DD`, with the exact moment in `postedAt`. `ledgerService` refuses a date earlier than the account's latest one, or later than today in New York. The business-day calendar comes in Phase 4 | Text can't shift with a time zone or daylight saving and sorts correctly. Entries in version order are then also in date order, so running balances, paging and statements always agree. A future date would block today's postings |
| D37 | Statements are built, not stored | One per account per finished New York calendar month, starting with the month the account opened, calculated from the append-only entries each time and checked before it is shown | A stored copy could disagree with the ledger, and a GET route would have to write. Entries can't change, so the same month always gives the same statement |
| D38 | Account ids in addresses | A random `publicId`, never the database id or the account number | Database ids show when something was created; the number is only ever shown masked |
| D39 | Idempotency-Key layer | The key record is written **inside** the money transaction, with the transfer, the journals, the audit record and the stored answer: all commit together or none does. Every money route needs an `Idempotency-Key` header with a UUID (400 without). Scope is the member. Same key and content: the first answer again and nothing moves, also when both arrive at once (the second loses the race on the unique index, starts over and finds the answer). Same key, other content: 422. A refusal stores nothing, so the key can be used again. The key is looked up before anything else is checked, so a repeat gets its answer even when the confirmation has expired or the money is gone. **After 48 h** the stored answer is deleted, but the transfer keeps its key and request hash for good (unique per member) and the journal's unique key contains it too. Such a late repeat answers 201 with the same transfer as the first time, rebuilt from the transfer record; with other content, 422. Nothing moves | With an "in progress" record saved before the transaction, a server that stops in between would answer "still processing" for 48 hours about money that never moved. Inside the transaction that state can't exist |
| D40 | Limits under parallel requests | One `transfer_usage` record per member, kind and New York day, read in the transaction and updated only if it still holds what was read. A lost race repeats the whole transaction on fresh numbers. The first transfer to a recipient inserts a `p2p_recipients` record with a unique (sender, recipient): of two at once, one is the first; the other starts over and is judged as a later one | The daily limit is per member. Transfers from checking and from savings touch different accounts, so the account version doesn't make them wait for each other. Summing the day's transfers in the transaction wouldn't either: under snapshot reads both would see the old sum |
| D41 | What each side sees | An optional `description` on the ledger entry, set when it is posted and never changed: "To Riley E." and "From Jordan S.", with " · " and the note when there is one; "To savings ••••1234" between own accounts. History, search, statements and CSV all show it, or the journal's memo where an entry has none (Phase 2). Journal memos stay neutral ("Transfer to another member"). It is part of the journal's content hash only when present, so hashes from Phase 2 stay valid | A journal has one memo, and the two sides need different text. Working names out when a page is opened would change old statements when a name changes |
| D42 | Who can be found | By exact email or by Member number; there are no usernames. Case, spaces at the ends and a missing dash don't matter. Older Member numbers are stored with a prefix and shown without it: both are searched for by the number as shown. Unknown, malformed, not verified, locked, closed or without an open checking account: one answer (404), the same database work. Only the member's own email or number answers differently | Nothing in the app ever had a username. One answer, so the form can't be used to learn who is a member or in what state |
| D43 | Holding on to the confirmed recipient | Finding a recipient stores a `recipient_confirmations` record (sender, recipient, 15 minutes) under the SHA-256 of a random token, and the client gets the token. Submitting sends the token, never an email or number; the server reads the recipient from the record and checks the sender, the time and that the recipient can still receive. Not used up by a transfer | A signed token would carry the recipient's database id out of the server (readable, though not changeable). The idempotency key already stops a repeat, so using the confirmation up would add nothing |
| D44 | One reference, and where "Move money" is | The transfer's reference is its main journal's, so the one on the done page is the one in both histories. The floating button is the first thing beside the heading on Home and the accounts pages, at every size, and scrolls with the page. "Move money" in the navigation is always in view | A button floating over the bottom right corner of a phone would lie on the amounts, which are right-aligned in every list, at some scroll position. The owner's rule is that it never covers one |
| D45 | Audit of refused transfers | Every transfer request by a signed-in member that is refused leaves a record with a reason code, also for a missing key or an invalid field; only requests over the rate limit don't | "Every refused transfer", without letting a flood of requests fill the append-only log |
| D46 | What the review step checks first | Opening the review reloads the balances and looks the member up, and says right away what can't work (not enough, over a limit, empty fields); nothing is sent then, so no audit record either. The server checks everything again and has the last word. The key belongs to the typed details: the same ones keep it, also after Back; any change makes a new one. A network error, a timeout or a 5xx counts as "not known", and only a clear answer ends that (not a 401, 403 or 429) | Errors beside their field before the review, without trusting the page; a lost answer is never called a failure |
| D47 | Limit for new recipients | For 24 hours from the first transfer to a recipient, all transfers to them together can be at most $500.00. The total is on the `p2p_recipients` record, read and updated in the money transaction, so it holds under parallel requests like D40. Records from before this rule count from the time of their first transfer: without a total, the transfers of those hours are added up. The message says how much can still go to this person now (the smaller of this limit and the day's) and when the limit ends, up to the next whole minute | Owner, 2026-12-16. The old rule only looked at the very first transfer: $0.01 made someone known, and $2,500.00 could follow a second later |
| D48 | Email | `EMAIL_TRANSPORT` is `terminal` (also `log` and no value) or `resend`; §5.8 has the rules. Codes go only to the member's own address; nothing in the app shows one, and the Inbox page, its route and its cookie are gone. At sign-up the answer waits for the email, the same for a new address and one that has a membership, so a failure can be said without showing which it is. Sending again and password reset answer before they send and never mention a failure. The 90 a day were counted per New York day until Phase 4B; since then per UTC day, as Resend counts its 100 (owner, Phase 4B prompt), so one UTC day can't get more than 90 from us. Replaces D25, the part of D26 about where codes appear, and the owner answers about log-only email (Q4) and the Inbox (Q10) | Owner, 2026-12-16. A code that proves an address must arrive at that address. The idempotency key makes the one retry safe |
| D49 | Clock, calendar and jobs | §7 (business days) and §8. The offset is one record in the practice databases, read when a request or script connects to the database. A job's safety is in the transfer's state, not in the lock or in `job_runs`, which replaces the unique run key planned in Phase 0 | Hosts call late, twice or not at all. A step that checks the state in its own transaction is right in every case; a run key would mark a half-finished run as done |
| D50 | Transfers with other banks | §4 E4 and E4b, §7. The dates of every step are fixed at submit. Cut-off at 4:00 PM ET; the other steps from the start of their day. Cancelling is judged by the clock at the cut-off moment, also when the job hasn't run. The transfer's reference is on its cut-off journal; settlement and return have their own. Corrects E4: R01 (not enough money) happens only when we take money from another bank, never when we send it. A return into an account that isn't open any more can't be posted: it is reported and tried again by every run | Owner, 2026-12-16. Incoming money is held past the day a return can come, and the return uses up that same hold, so no order of steps can take the account below zero |
| D51 | Linked accounts without account numbers | "Link an account" offers a fixed list of invented banks and their sample accounts. Up to 10 per member, each once; a numbered slot with a unique index keeps the limit under parallel requests. Every sample account always answers the same way (README.md), which members are never shown. Removing one is refused while a transfer with it has a step to come | Owner, 2026-12-16. Nobody can enter real bank details where there is no field for them |

## 13. Questions for the owner (each with my recommendation)

1. **Deployment target and who runs scheduled jobs.** Next.js has no scheduler. *Recommend:* deploy on **Vercel** (or Render) and trigger the job routes with the host's cron (Vercel Cron / Render Cron Job) every 15 min; jobs are idempotent and catch up, so missed runs are harmless. Alternative: a small always-on worker container (Railway/Render/Fly) running the same `jobs:run` script. Locally: `npm run jobs:run` plus an optional Compose scheduler. I'd rather not use Workflow SDK for this (adds a platform dependency for what are short, idempotent batch jobs).
   - **Owner answer, 2026-12-15:** Decided in Phase 4. **2026-12-16:** Vercel's free plan and a free Atlas cluster, set up in Phase 7. Until then everything stays host-agnostic: no in-memory state that must be shared (rate limits, sessions, idempotency all in MongoDB), each check image uploaded in its own request, jobs runnable by a script.
2. **Rate-limit counters.** *Recommend:* a MongoDB `rate_limits` collection with a TTL index (atomic `$inc`), because it works anywhere the app can reach the database. Alternative if traffic grows: Upstash Redis.
   - **Owner answer, 2026-12-15:** MongoDB `rate_limits` collection with a TTL index, as proposed.
3. **Check images.** *Recommend:* GridFS in MongoDB; JPEG/PNG only, ≤ 2 MB per side before processing, re-encoded to strip metadata, ≤ 4000 px; deleted 30 days after the deposit is decided (metadata kept). On Atlas free tier (512 MB) this is fine for a demo. Alternative: an S3-compatible bucket (R2) with private objects.
   - **Owner answer, 2026-12-15:** GridFS; JPEG/PNG by magic bytes, max 2 MB each before processing, max 4000 px, re-encoded to strip metadata, deleted 30 days after the deposit is decided (metadata kept).
4. **Real email from the deployed demo?** *Recommend:* **no**, log only (`email_outbox` + logs).
   - **Owner answer, 2026-12-15:** No. Log-only transport (`email_outbox` + logger) everywhere. **Replaced 2026-12-16:** real email from the hosted app through Resend, printed in the terminal on the laptop (D48).
5. **Time zone and holiday calendar.** *Recommend:* America/New_York and Federal Reserve holidays (rules in §7).
   - **Owner answer, 2026-12-15:** America/New_York and Federal Reserve holidays, as proposed.
6. **Thresholds and limits.** *Recommend:* second approver for reversals **≥ $1,000.00**. Limits per member: own-account transfers $25,000/txn, no daily cap; P2P $2,500/txn, $5,000/day, first transfer to a new recipient ≤ $500; ACH out $5,000/txn, $10,000/day; ACH in $5,000/txn, $10,000/day; bill pay $5,000/txn, $10,000/day; mobile deposit $5,000/check, $10,000/day.
   - **Owner answer, 2026-12-15:** Limits and the $1,000.00 second-approver threshold exactly as recommended.
7. **Staff accounts.** *Recommend:* created by the seed script only (emails/passwords from env vars, never printed), no staff sign-up, TOTP required on first sign-in.
   - **Owner answer, 2026-12-15:** Seed script only, no staff sign-up, TOTP required at first sign-in.
8. **Is the GitHub repo public?** The brief (PROJECT_SPEC.md) contains local paths with your macOS username. *Recommend:* keep the repo **private** until Phase 7; if it must be public, approve a dated change to PROJECT_SPEC.md that replaces the paths with placeholders.
   - **Owner answer, 2026-12-15:** The GitHub repo is **public** and stays public. The owner's macOS username is the same as the GitHub handle, so the local paths reveal nothing new; PROJECT_SPEC.md stays as it is. Because the repo is public: never commit test output, traces, HAR files, screenshots or reports that contain cookies, tokens, codes or session ids; check every file under `docs/qa/` before staging it.
9. **Database names.** *Recommend three:* `stallioncrestcu_dev` (seeded demo money), `stallioncrestcu_test` (Vitest, wiped per run), `stallioncrestcu_walkthrough` (Playwright, reset per run). The deployed demo later gets its own (`stallioncrestcu_demo`) on Atlas.
   - **Owner answer, 2026-12-15:** Three databases: `stallioncrestcu_dev`, `stallioncrestcu_test`, `stallioncrestcu_walkthrough` (`stallioncrestcu_demo` on Atlas later).
10. **How do visitors to the deployed demo verify their email if no real email is sent?** *Recommend:* a clearly labeled **"Demo inbox"** page that shows the messages for the sign-up started in that same browser (tied to a short-lived httpOnly cookie, never browsable by others). Alternative: auto-verify on the deployed demo.
   - **Owner answer, 2026-12-15:** Yes, as proposed. The demo inbox shows only the messages for sign-ups started in this browser, tied to a short-lived httpOnly cookie; nobody can browse other people's messages; it never lists other addresses. **Replaced 2026-12-16:** the Inbox goes; the code is emailed (D48).
11. **Remove Tailwind?** create-next-app installed Tailwind v4; the spec requires MUI. *Recommend:* remove it in Phase 1.
   - **Owner answer, 2026-12-15:** Remove Tailwind in Phase 1A.
12. **Light and dark themes?** *Recommend:* ship both tokens (design.md), follow the system setting, with a toggle in settings; dark mode checked by axe too.
   - **Owner answer, 2026-12-15:** Light theme only for now. Dark tokens stay in design.md, marked "not shipped; Phase 7 option". No theme toggle.
13. **Seeded demo members and amounts.** *Recommend:* 2 demo members (e.g. "Avery Demo", "Jordan Demo") with $5,000.00 checking and $10,000.00 savings opening deposits each; every new sign-up gets $1,000.00 checking + $2,000.00 savings as "Demo opening deposit".
   - **Owner answer, 2026-12-15:** As recommended (2 seeded demo members; new sign-ups get $1,000.00 checking + $2,000.00 savings as "Demo opening deposit" once accounts exist in Phase 2).
14. **Deployed demo data reset.** *Recommend:* a weekly reset of the deployed demo database (re-seed), announced in README.md.
   - **Owner answer, 2026-12-15:** Weekly reset of the deployed demo database (Phase 7).
15. **Savings rate and fees.** *Recommend:* savings 2.00% APR (demo), certificate 3.50% for 12 months; checking monthly fee $5.00 waived at ≥ $500.00 average daily balance; no NSF fees (payments are declined instead).
   - **Owner answer, 2026-12-15:** Savings 2.00%, 12-month certificate 3.50%, labeled "Interest rate" (changed from "interest rate (demo)" 2026-12-15), never "APR"; checking fee $5.00 waived at an average daily balance of $500.00 or more; no NSF fees.
16. **Session lifetimes.** *Recommend:* member idle 30 min / absolute 12 h; staff idle 15 min / absolute 8 h.
   - **Owner answer, 2026-12-15:** As recommended (member idle 30 min / absolute 12 h; staff idle 15 min / absolute 8 h).
17. **External account verification.** *Recommend:* a simulated micro-deposit step (two amounts shown in the demo inbox) is optional; skip it in Phase 4 unless you want it.
   - **Owner answer, 2026-12-15:** Skip micro-deposit verification.
18. **Check hold policy.** *Recommend:* first $225.00 available immediately after approval; rest after 2 business days; staff can release early (audited).
   - **Owner answer, 2026-12-15:** The first $275.00 is available on the next business day after approval, the rest on the second business day (Regulation CC's next-day amount rose from $225 to $275 on 2025-07-01). Staff can release early, audited. E5 and §7 updated to match.
19. **Disk space.** The Mac has about 15 GiB free (93% used). Docker MongoDB, Playwright's Chromium and test reports need roughly 3–5 GB. *Recommend:* free some space before Phase 1; `init.sh` warns under 10 GB and stops under 5 GB.
   - **Owner answer, 2026-12-15:** The owner frees disk space before Phase 1 (31 GB free at the start of Phase 1A).
20. **CD (share certificate) timing.** The spec says "later"; *recommend* Phase 5 with interest jobs.
   - **Owner answer, 2026-12-15:** Certificate (CD) in Phase 5.
