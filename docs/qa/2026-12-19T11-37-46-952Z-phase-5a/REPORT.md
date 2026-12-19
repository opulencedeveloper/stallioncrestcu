# Phase 5A report: notification center, cards, savings interest, monthly fee

Date: 2026-12-19. Student project: no real money, banks or customers.

## Commits
- **Final commit:** the one that adds this report, PROGRESS.md and feature_list.json. The message that sends the report names it.
- **The walkthroughs ran on:** ba0f6e5.
- **The unit and API tests ran on:** ba0f6e5. The last change to app code is c7d2208. 272cbf3 to ba0f6e5 change only the walkthrough harness and steps.
- **This phase's commits:**
  - Task 1: ffff400 (OPS-005), a4a824b (owner notes, cPanel docs), 2d518ca (4B cancel step).
  - Design: 1a6a456.
  - Server: aa83b32.
  - Screens: 8e01dd5.
  - Owner review fixes: c69fb8f (day close through accountService), 72fada7 (bell name), 4278fa1 (card name).
  - Progress note: e1c73c5.
  - The two older items: 0ce7f52 (footer on signed-in pages), 38bb1b2 (Security page times in ET).
  - 8986582 (Security intro; 4A and 4B notices read in the center).
  - 5741fb6 (walkthrough member script).
  - c2c6116 (bell badge), 157d9f0 (Frozen chip).
  - 140ff0b (phase-5a walkthrough).
  - c7d2208 (job list on the job address).
  - Walkthrough harness: 272cbf3, fdf9d82, adfb1fe, 29b352c, ba0f6e5.

## What was built
- **Notification center (D55, NOTIF-001):**
  - One list per member, newest first, 20 a page by cursor. Each item shows its time in New York time with "ET", its text, read or unread in words, and a link to what it is about.
  - Opening one (`/notifications/[id]`) marks it read. "Mark all as read" marks only up to the newest one shown.
  - The bell shows the unread count, with the name "3 unread notifications". It sits in the top bar on phones and in the sidebar on desktop. There is no badge at 0, and never "99+".
  - Money notifications are written in the money's own transaction, with the journal.
  - The Security page lists only security events (`scope=security`).
- **Email notifications (NOTIF-002):** only for a card reported lost and a PIN set or changed. Each email ends with the footer line.
- **Cards (D56, CARD-001 to 004):**
  - One virtual debit card per checking account. It is issued with checking, at the next sign-in, or by the seed.
  - Our own card face: Stallion Crest mark, "Debit", last 4, expiry, and the name shortened by whole words. No full number, no CVV and no network name.
  - Freeze and unfreeze in one press.
  - Set or change a PIN: needs the password (and the code when two-step sign-in is on). The PIN is hashed with argon2. Weak PINs and the card's last 4 are refused. At most 5 tries an hour per member.
  - Report lost: the card is lost for good, with one replacement in the same transaction (new last 4, no PIN).
  - Cards is the fifth navigation item.
- **Savings interest (D57, MOV-014):**
  - Rate 2.00% and APY 2.02%, shown next to each other.
  - Each day is accrued in millionths of a dollar by `interest-accrual`. `interest-posting` pays the month on the first of the next month, rounded down to cents, and carries the rest.
  - The savings page shows interest earned this month and paid this year. The statement has an interest line.
- **Checking monthly fee (D58, MOV-015):**
  - $5.00, decided once per account and month by `monthly-fee`. No fee when Σ end-of-day balances ≥ 50,000 × days, in the opening month, or when less than $5.00 is available. It never takes an account below zero.
  - The statement says why a fee was or wasn't charged.
- **Day close (D59):** the job that reads an end-of-day balance writes `closedThrough` through `accountService.closeDay`, in the same transaction. A posting dated a closed day is refused.
- **Jobs:**
  - `due` runs, in order: schedules, ach-cutoff, ach-settlement, ach-returns, hold-release, interest-accrual, interest-posting, monthly-fee.
  - The job address takes an optional `?jobs=` list, run in that order. An unknown, repeated, empty or too-long list is refused with 400 before the database is touched.
- **ledger:verify:** also checks cards, accruals, postings, fee decisions, day close and money notifications (`month-verifier.ts`).
- **New script:** `db:walkthrough-member` (walkthrough database only). It makes a member with deposits on the walkthrough clock, and never sets a balance.

## Task 1 fixes
**4B cancel step (2d518ca).**
- The step checks again that a cancelled bill payment's page lists its steps: pending, then cancelled, with their dates. It reads them once the confirm dialog has closed.
- This wasn't an app bug. While the dialog fades out, the page is hidden from assistive technology.

**OPS-005 (ffff400),** the one rewording the owner approved:
- Before: "Accessibility pass: axe 0 violations, 48 px targets, no clipped amounts, nothing under the FAB on phone, tablet and desktop"
- After: "Accessibility pass: axe 0 violations, 48 px targets, no clipped amounts, nothing under the FAB on phone and desktop"

**cPanel (a4a824b):** architecture.md, README and .env.example describe cPanel Node.js hosting with Passenger. Phase 7 has an open item for it.

**Fixes found during this phase, each with a test that failed first:**

| Commit | Fix | Test |
|---|---|---|
| c69fb8f | The day close goes only through `accountService.closeDay`; SAFE-008's allowed list is back to what it was before 5A | tests/unit/ledger/no-balance-writes.test.ts, tests/api/ledger/day-close.test.ts ("accountService.closeDay moves it forward…") |
| 72fada7 | The bell's name is "3 unread notifications" | tests/unit/notifications/bell-label.test.ts |
| 4278fa1 | The name on the card is shortened by whole words | the card-name unit test |
| 0ce7f52 | Signed-in pages show only the footer line | the footer unit test |
| 38bb1b2 | Security page times are in New York time with "ET" | the security time test |
| 8986582 | The Security intro names only security events | tests/unit/notifications/security-intro.test.ts |
| c2c6116 | No badge at 0, and the whole count | bell-label.test.ts, two new tests |
| 157d9f0 | The Frozen chip uses secondary, not MUI's undefined "info" colour that failed contrast | tests/unit/theme/contrast.test.ts ("no .tsx uses info as a color") |
| c7d2208 | Optional `?jobs=` list on the job address | three new tests in tests/api/jobs/jobs.test.ts |

## PROJECT_SPEC.md notes added (a4a824b)
- **Hosting (2026-12-18):** cPanel Node.js hosting with Passenger, paid for one month (the one exception to free-only), on Node.js 22, else 24.
- **Phase 5 split into 5A and 5B (2026-12-19).**
- **Walkthroughs (2026-12-18):** the final set is 2 runs, prod-phone and prod-desktop.
- **The footer line stays everywhere.**

## Decisions
D55 (notification center), D56 (cards), D57 (savings interest, replacing D11, E6 and E7), D58 (monthly fee) and D59 (day close) are in architecture.md §12 and wait for review.

The owner decided these during this session; each one is listed under the changed steps below:
- **4A job route:** an optional job list on the job address. The 4A step names the five transfer jobs.
- **Keyboard steps:** every field or button that gets focus in a keyboard-only step must be fully clear of the top bar, the footer line and the bottom navigation.
- **Before axe runs:** the page is scrolled so that no target straddles a bar or the window's edge ("nothing straddles"), in every spec.

## Packages
No dependency changes. package.json gained one script: `db:walkthrough-member`.

## Unit and API tests (on ba0f6e5)
- 1,765 of 1,765 pass (96 files): 757 unit and 1,008 API. That is up from 1,576 at the end of 4B.
- The dev money snapshot was the same before and after the suite, and ledger:verify is OK on the test and dev databases.
- An earlier full run had 2 failures, in property.test.ts and transfers/concurrency.test.ts. I had run single test files while the full suite was running, and each file clears the shared test database before it starts. Rerun alone, the suite passed 1,759 of 1,759.

## Concurrency tests (all pass)
**Cards**
- Twenty freeze presses at once make one change.
- Report lost twenty times at once: exactly one replacement.
- Report lost against a freeze at the same moment: one consistent state.
- Two PIN changes at once leave one of them, whole.

**Notifications**
- Mark all as read twice at once: only up to the newest one shown.
- Marking the same ones read at once marks each once.

**Interest, fee and day close**
- The fee and a transfer taking the same money at once: exactly one decision, never below zero.
- A posting racing the accrual across midnight: the accrual reads the day without it, and the posting commits dated the next day.
- Each month job twice at once, and each account's steps twice at once: the same as once.
- Twenty savings accounts posting to INTEREST_EXPENSE at once: each once, and the internal account is right.
- Day close: the posting's balance update checks `closedThrough`, so a close committed after the posting read the account wins.

**Ledger (older, still pass)**
- 20 members verifying at once.
- 20 debits with money for one.
- A hold and a debit at once, and the others in tests/api/ledger/concurrency.test.ts. The account count went from 44 to 46, with 20 cards.

**Failure after each write**
- For interest-accrual, interest-posting and monthly-fee, a failure after each write leaves nothing behind, and the next run finishes the job.

**Random sequence**
- tests/api/interest/property.test.ts covers 14 months of interest, fees, cards and notifications with a fixed seed. Every balance, accrual, posting, fee decision and notification matches a ledger kept by hand.

## E13 and E14
**E13 (architecture.md, unit tests field by field).**
- Nov 2027: 14 days at $10,000.00 (547,945 micros a day) plus 16 days at $12,500.00 (684,931 a day): Σ = 18,630,126.
- With a carry-in of 4,210 that makes 18,634,336. Paid **$18.63** on Dec 1, carry **4,336**.
- $1.00 for 30 days: 1,620 micros, nothing posted. December adds 1,674: 3,294, still nothing.
- 2028 divides by 366: 546,448 a day.

**In the 5A walkthrough** (Nova, savings opened Nov 1, so no carry-in), the page's "Interest earned this month, not yet paid" was checked every day of November:
- Shown: Nov 2 $0.54, Nov 15 $7.67, Nov 16 $8.35 (after the $2,500.00 transfer on the 15th), Nov 30 $17.94.
- Σ November 18,630,126 micros: paid **$18.63** on Dec 1, carry **126**.
- December was paid on Jan 10, 2028, after 40 days without a run: **$21.26**, carry **4,638**.
- Jan 10, 2028 shows **$6.16** earned (2028 divides by 366).
- Rate 2.00% and APY 2.02%. The statements of both months have their interest lines.

**E14:**
- Ended every day at $400.00: Σ 1,200,000 < 1,500,000, so $5.00 is charged on Dec 1 and the balance is $395.00. The statement says "Average daily balance $400.00". A notification is sent.
- Exactly $500.00 every day: no fee, and the statement says why. One cent less in all: charged (unit test).
- The opening month: no fee.
- Under $5.00 available ($4.99): no fee, and "less than $5.00 was available on …" on the statement.
- Frozen or closed: `account_not_open` (unit test).
- After the 40-day gap: December's fee on Jan 10 ($390.00 after it), "Average daily balance $395.00".

## ledger:verify
- **Test database** (after the suite and again after the walkthroughs): `ledger:verify stallioncrestcu_test: OK (accounts 0, journals 0, entries 0, activeHolds 0, transfers 0, usageRecords 0, auditRecords 0, cards 0, moneyNotifications 0)`
- **Dev database:** `ledger:verify stallioncrestcu_dev: OK (accounts 10, journals 4, entries 8, activeHolds 0, transfers 0, usageRecords 0, auditRecords 18, cards 2, moneyNotifications 0)`
  - It notes "Account ••••0077 (savings): 4 day(s) waiting for interest-accrual". This is expected: no job ever runs on the dev database.
- **Walkthrough database,** after each run (a failed verify fails the run):
  - prod-phone: `ledger:verify stallioncrestcu_walkthrough: OK (accounts 84, journals 726, entries 1452, activeHolds 2, transfers 157, usageRecords 48, auditRecords 2000, cards 43, moneyNotifications 512)`
  - prod-desktop: the same.

## Walkthroughs: final set
Folder: `docs/qa/2026-12-19T11-37-46-952Z-phase-5a/`. Production build only, at full network speed, from a reset walkthrough database, on ba0f6e5.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-19T11:38:04.151Z | 2026-12-19T11:42:11.926Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-19T11:42:13.726Z | 2026-12-19T11:46:04.354Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-phone 2 | production build | no throttling | 390×844 | 2026-12-19T11:46:07.052Z | 2026-12-19T11:51:58.814Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-phone 3 | production build | no throttling | 390×844 | 2026-12-19T11:52:01.561Z | 2026-12-19T11:54:40.944Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-phone 4A | production build | no throttling | 390×844 | 2026-12-19T11:54:43.002Z | 2026-12-19T11:58:24.848Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-phone 4B | production build | no throttling | 390×844 | 2026-12-19T11:58:27.214Z | 2026-12-19T12:02:15.539Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-phone 5A | production build | no throttling | 390×844 | 2026-12-19T12:02:18.015Z | 2026-12-19T12:07:57.739Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-19T12:08:04.143Z | 2026-12-19T12:12:44.673Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-19T12:12:46.400Z | 2026-12-19T12:17:03.131Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-desktop 2 | production build | no throttling | 1440×900 | 2026-12-19T12:17:05.725Z | 2026-12-19T12:22:56.599Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-desktop 3 | production build | no throttling | 1440×900 | 2026-12-19T12:22:59.267Z | 2026-12-19T12:25:38.997Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-desktop 4A | production build | no throttling | 1440×900 | 2026-12-19T12:25:41.183Z | 2026-12-19T12:29:23.190Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-desktop 4B | production build | no throttling | 1440×900 | 2026-12-19T12:29:25.455Z | 2026-12-19T12:33:16.386Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-desktop 5A | production build | no throttling | 1440×900 | 2026-12-19T12:33:18.924Z | 2026-12-19T12:38:52.572Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |

In all: 2 runs × 7 specs, 304 of 304 steps passed. There were 0 failed, 0 not run, 0 console errors and 0 CSP violations. The one console error from a page broken on purpose (Phase 2) is listed separately in README.md, as before. Each run's expected 4xx answers are listed in README.md.

## Changed, removed or loosened steps and tests
**Walkthrough steps changed by this phase (none loosened, none removed)**
- **1A, signed-in pages:** only the footer line shows, without the public footer's links (0ce7f52).
- **Phase 2, printed statement:** the footer line, without the public links.
- **4A and 4B, three steps each:** returned, failed and skipped money notices are read in the notification center (D55) instead of the old alerts list on the Security page (8986582).
- **4A, job route:** a wrong `?jobs=` list gets 400, then `?jobs=schedules,ach-cutoff,ach-settlement,ach-returns,hold-release`.
  - This keeps the month jobs out of money that 4A keeps by hand. Before, the step ran `due` and the month jobs charged fees and interest that 4A's figures didn't expect.
  - Owner decision: the job list.
- **1A EXPIRED_TOKEN, 1B SESSION_OVER and 1B's "both" step, and two Phase 2 steps:** also expect a 401 from `/api/v1/notifications/unread-count`. The bell is a new read, and it gets the same 401 as the other reads before the silent refresh.
- **Phase 2 navigation:** includes "Cards".
- **Phase 2 savings page:** checks "Interest rate" with the testid `interest-rate` = "2.00%". The interest block replaced the old rate line.
- **4B cancel step:** see Task 1.

**Harness changes (both owner decisions, neither loosens a check)**
- **Focus fully clear (272cbf3, fdf9d82):** in every keyboard-only step of every spec, each field or button that gets focus must be fully clear of the top bar, the footer line and the bottom navigation.
  - This is a new check that can fail a step.
  - A bar counts only where it is drawn over the element. Inside a dialog only the dialog counts.
- **Scroll before axe, "nothing straddles" (adfb1fe, 29b352c, ba0f6e5):** before axe runs, the design check scrolls the focused field into view, as the browser does. It then searches outward, 2 px at a time, for the nearest scroll position where no target straddles a bar or the window's edge. If none is found, the page is left where it was and axe runs anyway.
  - "Straddles" is measured the way axe measures it: the part axe counts as uncovered is more than 0 and under 24 px. Only the bar's own links and buttons count as covering, because axe ignores a bar's background.
  - This differs slightly from "fully clear or fully hidden". A target is accepted if 24 px or more of it shows (usable) or none of it does (out of sight).
  - axe itself is unchanged, with 0 violations required.
- **Ids masked:** notification and card ids are grouped as `[id]` in the expected-errors lists (support.ts).
- **WALKTHROUGH_AXE_DETAIL=1:** prints axe's details and the scroll search to the terminal only, never to docs/qa.
- **Runner:** scripts/walkthrough.ts lists seven specs. The 5A spec has a 60-minute timeout, because it walks Nov 1–30 day by day.

**How the 5A spec meets the prompt (disclosed)**
- **PIN refusals are split over two members.** The PIN route allows 5 tries an hour per member. A wrong password, 4 weak PINs, a mismatch and the success are more than 5, so they would hit the real limit, and the walkthrough doesn't shorten it. The 429 is still shown once, on purpose.
- **"A returned transfer" in the center is a returned bill payment.** It goes through the same notice code and link kind, and is quicker to make from the walkthrough clock.
- **Notification times are shown to the minute they happened.** 38bb1b2 also stopped the center from rounding times up.

**Tests changed on purpose in 5A** (listed in PROGRESS.md as they were made):
- notifications.test.ts: `kind`, `link`, `unreadCount`.
- alert-emails.test.ts: the link.
- verify.test.ts: audit records 9; accounts 6 to 8 (INTEREST_EXPENSE, FEE_INCOME); cards and notes.
- external.ts runJobs: the five transfer jobs.
- jobs.test.ts: 8 jobs.
- external and billpay steps.test.ts: exactly one linked notification.
- external and transfers concurrency.test.ts: notifications written in the money's transaction.
- ledger concurrency.test.ts: 44 to 46 accounts.
- no-balance-writes.test.ts: the month verifier is read-only, and only the account service writes `closedThrough`. The list is otherwise as it was before 5A.
- safeguards.test.ts: "never APR or APY" became "never APR", by the owner's decision to show the APY.

## Design checks
- They ran on every page and state of every step, at phone (390×844) and desktop (1440×900). 320 px is checked inside the narrow steps.
- **prod-phone:** 303 page states (40 from 5A), 3,899 targets, 2,039 amounts.
- **prod-desktop:** 302 page states (40 from 5A), 3,913 targets, 2,038 amounts.
- **Every one:** axe 0, 0 targets under 48 px, 0 clipped amounts, 0 under the floating button, the footer line never covered, 0 behind the bottom navigation, 0 safeguard problems ("demo", network names and others) and 0 px sideways scroll.
- **Also checked in the 5A steps:**
  - No card network name, CVV or digit run beyond the last 4 on the pages or in API answers.
  - The PIN appears nowhere afterwards.
  - The card lost and PIN emails end with the footer line.
- No tablet checks: owner decision 2026-12-18.

## Seed and money snapshot (dev database)
- **Seed (`npm run seed`):**
  - Member 1 and Member 2 were already present. One card was issued for each.
  - Notifications: none moved, 0 linked and 0 left without a link. Those members had no alerts from before 5A that needed a link.
  - The 3 staff are unchanged. The third, hand-made member was left alone. That member gets a card at their next sign-in, by D56.
- **Accounts went from 8 to 10:** the two new internal accounts, INTEREST_EXPENSE and FEE_INCOME, created by the first ledger transaction after 5A, which was the seed's card issue (`ensureInternalAccounts`). They hold $0.00, and members' accounts are unchanged.
- **Before** (2026-12-19, after the seed, before the final suite and walkthroughs): stallioncrestcu_dev: 4 journals, 8 ledger entries, 10 accounts, 0 holds, 0 transfers, 0 limit records, 0 linked accounts, 0 payees, 0 schedules, 0 schedule dates, 0 job runs, 2 cards, 0 interest accruals, 0 interest postings, 0 fee decisions. Members' accounts hold $30,000.00 in all, latest journal 6b215ba9a4e5445cff15d911, content fa3b9cb1679529e7.
- **After** all tests and walkthroughs: the same, content fa3b9cb1679529e7. "Money snapshots match."
- No job ran on the dev database.

## Features
- **Now passing:** NOTIF-001, NOTIF-002, CARD-001, CARD-002, CARD-003, CARD-004, MOV-014, MOV-015.
- 67 of 85 pass (OPS-004 and MEM-010 are dropped). No entry was reworded or deleted, apart from the OPS-005 rewording the owner approved.
- **Left for 5B:** ACC-002 (share certificate) and MOV-013 (mobile check deposit). STAFF-005 stays in Phase 6 unless 5B's staff review covers all of it.

## Earlier walkthrough runs in this phase (test-results/ only, not kept)
**5A alone, prod-phone (4 runs)**
- 10, 9 and 6 failed or not run, then 0.
- All the causes were in the spec or the harness except two real bugs, both fixed with failing tests first:
  - Spec and harness causes: `read-all` needs `through`; a clock time repeated (the clock only moves forward); the name on Max's card follows the whole-word rule; notification 404s weren't masked; the card mask's spacing; `card-status` matched two cards.
  - Real bug: the bell's badge kept the last count while fading at 0, so axe found text its name lacked (c2c6116).
  - Real bug: the Frozen chip failed contrast (157d9f0).
- 5A alone on prod-desktop: 0.

**4A alone, prod-phone**
- 4 failed or not run: the job route ran the month jobs. The job list fixed it (c7d2208).

**4B alone, prod-phone**
- 1 failed: axe target-size at 320 px, because a field straddled the bottom bar.
- Adding room below the content only moved the field off-screen, so it wasn't a fix, and it was dropped.
- The "nothing straddles" harness change made it pass (0, twice).

**All seven, prod-phone (2 runs)**
- Run 1: 33 failed or not run.
  - The 1A, 1B and Phase 2 steps that didn't expect the bell's 401.
  - The Phase 2 navigation and savings checks.
  - The 4A and 4B notices now in the center.
  - The 4A job route.
  - The 4B 320 px target size.
- Run 2: 12 failed or not run.
  - Phase 2's filters step: the Filters button was fully behind the bar, but axe counted an 8 px strip as uncovered, because only the bar's links count.
  - The 4B 320 px step.

**Phase 2 alone, prod-phone (6 runs)**
- 11 failed or not run in each of the first five, all at the filters step and the steps after it, while the scroll search was refined.
- The sixth: 0.

## Skipped, partial or unproven
- **The 24 px rule before axe** accepts a target that is usable (24 px or more showing) or out of sight. It is not literally "fully clear or fully hidden" (see the harness changes).
- **Read limits:** the card and notification GET routes are limited per address only. The writes are limited per address and per member.
- **Real email:** real Resend sending is still unproven until Phase 7. The walkthrough reads the emails the app prints.
- **The hand-made dev member** has no card until they next sign in. This is by design: nobody touched them.
- **Interest on the dev database** isn't accrued, because no job runs there. ledger:verify notes the waiting days.
- **Still open from earlier phases:** the 1A 05:40 dev-phone timeout (no proven cause; it didn't come back), and a return into a frozen account being retried each run (Phase 6 decides).
