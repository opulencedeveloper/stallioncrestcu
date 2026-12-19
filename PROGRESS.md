# PROGRESS

## Current state (2026-12-19)
**Phase 5A (notification center, cards, savings interest, monthly fee) is in progress.** Phase 5 is split into 5A and 5B (owner, 2026-12-19; PROJECT_SPEC.md).

**Phase 4B was reviewed and approved by the owner on 2026-12-19** (commit 2c8a04c), with the changes in Phase 5A task 1: 1,576 tests, 270 of 270 walkthrough steps, 59 features passing. D52 to D54 are approved. Accepted as they are: code names that still contain "demo" (config.demo, the demoId settings, oldDemoIdPrefix, the member field demoId, DEMO_FUNDING, the seed's old last name), because stored data uses them and users never see them; the walkthrough-only script that freezes an account (status only, never a balance); the 4B steps that can't happen from a page and are covered by API tests, as disclosed. Still open: the 1A 05:40 dev-phone timeout (no proven cause); a return into a frozen account is retried each run (Phase 6 decides); real Resend sending is unproven until Phase 7.

**Owner decisions 2026-12-18 and 2026-12-19** (PROJECT_SPEC.md): hosting on cPanel's Node.js hosting with Passenger, paid for one month (the one exception to free-only), Node.js 22 (else 24); Phase 5 split into 5A and 5B. Answers at the start of 5A (2026-12-19): show the APY next to the interest rate; D57 replaces D11, E6 and E7; day close by a `closedThrough` date on the account itself (D59); card statuses active, frozen, lost; on desktop the bell sits in the sidebar, at other sizes in the top bar.

**Features 5A should make pass (8):** NOTIF-001 (notification center), NOTIF-002 (email notifications), CARD-001, CARD-002, CARD-003, CARD-004 (cards), MOV-014 (savings interest), MOV-015 (monthly fee). Expected total after 5A: 67 of 85 (83 counted, with OPS-004 and MEM-010 dropped). **Left for 5B:** ACC-002 (share certificate) and MOV-013 (mobile check deposit, which needs the staff review). STAFF-005 (review check deposits) stays Phase 6 unless 5B's staff review meets it whole.

## Continue from here (Phase 5A, 2026-12-19)
The session got too long mid-phase and stopped at a safe point: everything below is committed and pushed. Next session: run the session-start routine, then pick up at "Still to do".

**Done in 5A so far (committed):** task 1 (4B cancel step restored, OPS-005 reworded, cPanel docs and the Phase 7 open item); task 2 (D55 to D59, E13, E14, design.md, feature ids above); the server: day close (`closedThrough`, D59; `LedgerErrorCode.DayClosed`), notification center (kinds, links, `journalId`, paging, unread count, read-all, money notifications written in the money's transaction, emails only for card lost and PIN set or changed), cards (issue with checking, at sign-in and in the seed; freeze, unfreeze, report lost with one replacement, PIN with argon2 and the password/code check through `authService.confirmMember`), savings interest (accrual and posting jobs, E13 math, summary and statement), the monthly fee (decision per month, E14), jobs `interest-accrual`, `interest-posting`, `monthly-fee` after the 4B ones, `jobs:run` taking several names, ledger:verify for all of it (`src/lib/server/ledger/month-verifier.ts`, with notes for days waiting for the accrual job and for a checking account that never had a card), the seed's link backfill for alerts from before 5A (`src/lib/server/notification/backfill.ts`; nothing moves; seeded members only); the screens: bell (top bar on phone and tablet, sidebar on desktop), `/notifications`, `/notifications/[id]`, `/cards` with our own card face, `/cards/[id]/pin`, Cards as the fifth nav item, the savings interest block, the checking card summary, statement interest and fee lines, the Security page asking `scope=security`.

**Tests added:** tests/api/ledger/day-close.test.ts, month-verify.test.ts (22, each planted mistake caught), tests/api/interest/month-jobs.test.ts (40-day catch-up, a year with both DST days, the year end and February 2028, weekend and holiday firsts, fee against a transfer, posting against the accrual across midnight, jobs twice at once, 20 accounts on INTEREST_EXPENSE, a failure after each write of each job), tests/api/cards/cards.test.ts, tests/api/notifications/center.test.ts and backfill.test.ts, tests/unit/money/interest-fee-rules.test.ts (E13, E14, APY against Regulation DD, every PIN pattern), tests/unit/safeguards/card-network.test.ts, and a jobs:run test for several names.

**Tests changed on purpose (for the report):**
- tests/api/notifications/notifications.test.ts: list items also have `kind` and `link` (D55); marking read also answers `unreadCount` (toEqual on `marked` became toMatchObject).
- tests/api/notifications/alert-emails.test.ts: alertAboutTransfer takes the link of what the alert is about (D55).
- tests/walkthrough/phase-4b.spec.ts: the cancel step checks the steps again (task 1a), read after the dialog has closed.
- tests/api/ledger/verify.test.ts: 9 audit records instead of 8 (the opening also audits its card); the planted removed audit record is found by action instead of seq 2; accounts 6 to 8 (INTEREST_EXPENSE, FEE_INCOME); the report also has cards, moneyNotifications and notes; the script line says "accounts 8".
- tests/support/external.ts: runJobs() runs the five transfer jobs by default; the month jobs depend on the calendar day a test runs, so transfer tests leave them out.
- tests/api/jobs/jobs.test.ts: ALL lists 8 jobs; the accounts open on the test Monday so the month jobs have nothing due whatever day the tests run; runs 10 to 2 × 8.
- tests/api/external/steps.test.ts and tests/api/billpay/steps.test.ts: "no notification" became exactly one `transfer_posted` / `bill_payment_delivered`, linked, with its journal, no email (D55).
- tests/api/external/concurrency.test.ts and tests/api/transfers/concurrency.test.ts: the money's transaction also writes `notifications` (D55).
- tests/api/ledger/concurrency.test.ts: accounts 44 to 46, cards 20.
- tests/unit/ledger/no-balance-writes.test.ts: month-verifier is checked read-only too, like the verifier, and a new check allows only the account service to write `closedThrough` (D59). The accrual's stored balance is named `endOfDayCents` so the balance-write guard stays strict. (aa83b32 had also let the card, fee and interest services import the Account model; the owner refused that at the 5A review, so they now go through `accountService` (`findChecking`, `idsOpenedBefore`, `idsClosedBefore`, `findForJob`, `closeDay`) and the list is as it was before 5A.)
- tests/unit/safeguards/safeguards.test.ts: "never APR or APY" became "never APR" (owner, 2026-12-19: show the APY).
- tests/walkthrough/external-actions.ts: runJobs() runs the five transfer jobs by name instead of "due" (the 4A and 4B money kept by hand has no interest or fee); runAllJobs() added for 5A.

**Test results so far:** the full suite on the server code passed 1,684 of 1,685 (the one failure was the money-snapshot test, edited during the run; it passes now). The files written after that run pass on their own (cards 26, center 19, backfill 2, month jobs 9, property 1, rules 21, card network 1, jobs:run 3). A full run of everything together is still to do at the start of the next session. **The screens are typechecked and linted only: not yet seen in a browser or walked through.**

**Still to do in 5A:**
1. Done (2026-12-19): the whole suite passed 1,743 of 1,743 on 8e01dd5. Owner review in this session: the day close went through `accountService.closeDay` with the SAFE-008 list as before 5A (c69fb8f, failing tests first; 1,745 of 1,745 after it). The new screens were opened on the production build at 390×844, 1440×900 and 320 px wide (two members with three months of interest and fees, every 5A page and state, both savings and checking pages and statements): axe, 48 px targets, clipped amounts, sideways scroll, the footer line, "demo", network names, CVV and long digit runs in the pages and API answers, console errors. Two bugs found and fixed, each with a failing test first: the desktop bell's name didn't contain its visible text and wasn't "3 unread notifications" (72fada7); a long name on the card was cut mid-word with a trailing space (4278fa1). After them: no finding on any page at any width.
   For the report (not changed, older than 5A): the public site footer ("Sign in", "Open an account") also shows below signed-in pages; the Security page shows alert times in the browser's time zone without "ET", while the notification center shows New York time with "ET".
2. Say in the report: the card and notification GET routes are limited per address only (reads), the writes per address and per member.
3. tests/walkthrough/phase-5a.spec.ts with the prompt's 17 steps (bell and center, card face, set PIN with refusals, change PIN with its email, freeze/unfreeze, report lost, double clicks, savings 2.00% and APY 2.02% with the hand figure, first-of-month interest everywhere, fee below a $500.00 average, exactly $500.00, opening month and under $5.00 available, 40 days without a run, two months of statements, keyboard only, 320 px, sign-out and another member's card not found); add it to scripts/walkthrough.ts so results files list all seven specs and end with ledger:verify. 5A members can be created like 4B's (tests/support/walkthrough-history.ts). The first `due` run in 5A catches up interest and fees for every older walkthrough member: 5A must not depend on their balances.
4. Single-spec runs on the production build, then the final set (prod-phone, prod-desktop, all seven specs, from a reset database, on committed code). Tell the owner first: Mac plugged in, lid open, and how long it takes.
5. Dev database in this order: `npm run seed` (cards for seeded members, alert links), "before" money snapshot (scripts/money-snapshot.ts already covers cards, accruals, postings and fee decisions), tests and walkthroughs, "after" snapshot; never run jobs on dev; leave the hand-made member alone. ledger:verify on test, walkthrough and dev.
6. docs/qa report with the secrets check, PROGRESS.md and feature_list.json (8 ids, 67 expected), the final report, then STOP.

## State at the end of Phase 4B (2026-12-18)
**Phase 4B (bill pay, scheduled and recurring transfers) is done and waits for the owner's review. Next: Phase 5, from the owner's reviewed prompt.** Rules: PROJECT_SPEC.md (owner decisions dated 2026-12-16 and 2026-12-18) and architecture.md D52 to D54. 1,576 unit and API tests (unit 663, API 913) on 430a36e. The final walkthrough set ran on 2f94e42: 2 runs (prod-phone, prod-desktop), each 31 of 31 (1A), 17 of 17 (1B), 18 of 18 (2), 22 of 22 (3), 24 of 24 (4A) and 23 of 23 (4B) steps, with 0 console errors and 0 CSP violations. ledger:verify is OK on the test, walkthrough and dev databases. 59 features pass. Report: docs/qa/2026-12-18T20-25-08-980Z-phase-4b/REPORT.md.

**Owner decision 2026-12-18 (during 4B): walkthroughs run on the production build only, phone and desktop.** No dev-mode runs and no tablet run. The final set is prod-phone and prod-desktop, each with every spec; single-spec runs use the production build too. It is written into PROJECT_SPEC.md, architecture.md §10 and CLAUDE.md.

**Phase 4A was reviewed and approved by the owner on 2026-12-18** (commit 3885e35), with the changes in Phase 4B task 1. D47 to D51 are approved. Accepted as they are: the 24th step of phase-4a.spec.ts; the 1A keyboard step "at least 12 stops"; the useFocusAfterDialog exception in focus.test; a failed notice to an existing member isn't sent again; a return into a frozen account is tried again by each run (an open item for Phase 6, architecture.md §8).

**Phase 4A (real email, business days, jobs, transfers with other banks) is done and waits for the owner's review.** Rules: PROJECT_SPEC.md (change of 2026-12-16) and architecture.md D47 to D51. 1,328 unit and API tests (unit 582, API 746); 5 walkthrough runs, each 31 of 31 (1A), 17 of 17 (1B), 18 of 18 (2), 22 of 22 (3) and 24 of 24 (4A) steps, 0 console errors, 0 CSP violations; ledger:verify OK on the test, walkthrough and dev databases; 55 features passing (MEM-010 and OPS-004 dropped).

**Phase 3 (internal money movement) was reviewed and approved by the owner on 2026-12-16** (commit 5bce3bf), with the changes in Phase 4A task 1. D39 to D46 are approved. 1012 unit and API tests; 5 walkthrough runs, each 31 of 31 (1A), 17 of 17 (1B), 18 of 18 (2) and 22 of 22 (3) steps, 0 console errors, 0 CSP violations; ledger:verify OK on the test, walkthrough and dev databases; 54 features passing.

**Phase 2 (accounts and ledger) was reviewed and approved by the owner on 2026-12-15** (commit 6458d72), with the changes in Phase 3 task 1. D33 to D38 are approved. 821 unit and API tests; 5 walkthrough runs, each 31 of 31 (1A), 17 of 17 (1B) and 18 of 18 (2) steps, 0 console errors, 0 CSP violations; ledger:verify OK on the test, walkthrough and dev databases; 45 features passing.

**Phase 1B (rest of sign-in security, staff sign-in) was reviewed and approved by the owner on 2026-12-15** (commit 5353127), with the changes in Phase 2 task 1. 502 unit and API tests; 5 walkthrough runs, each 31 of 31 (1A) and 17 of 17 (1B) steps; 30 features passing. Phase 1A was reviewed and approved by the owner on 2026-12-15 (commit b42822c): 282 tests, 5 walkthrough runs of 31 steps with 0 failed, 19 features passing. The owner approved the Phase 0 docs (commit 3667906) on 2026-12-15 with changes: Phase 1 is split into 1A and 1B (PROJECT_SPEC.md dated change, architecture.md §11, D21); owner answers to Q1–Q20 are written into architecture.md §13; light theme only (D22); one sign-in failure message for every case (architecture.md §5.4); check holds follow Regulation CC's $275 next-day amount (E5, §7); MEM-010 (demo inbox) added to feature_list.json.

**Owner decision 2026-12-15: slow 3G is removed from the walkthroughs.** All five runs (dev-phone, dev-desktop, prod-phone, prod-desktop, prod-tablet) use full network speed. Reports in docs/qa/ from before the decision stay as they are.

**Owner decision 2026-12-15: the speed test is dropped.** No speed test in any phase, including Phase 7 (Lighthouse page speed and API timing removed, owner-approved 2026-12-15). `scripts/speed.ts`, the `speed` script, lighthouse and autocannon are gone; OPS-004 is marked dropped and no longer counts as unfinished work. The old speed reports in docs/qa/ and the Phase 1A numbers below stay as a record.

Environment: git 2.54.0, Docker 29.10.1, Node 22.16.0, npm 11.7.0, gitleaks 8.30.1. Remote `origin` = github.com/opulencedeveloper/stallioncrestcu (public). Disk: 16 GB free. The owner created `.env.local` (never opened by Claude).

## Done in 1A (committed and pushed)
- Task 3: `init.sh` end to end (docker-compose `mongo:8` single-node replica set on 127.0.0.1, named volume, healthcheck, clear failure without a primary).
- Task 4: Tailwind/PostCSS removed; every dependency pinned exactly; versions recorded in architecture.md (top). D24: Cache Components off (tested, evidence in §12).
- Task 5: server foundation (config, db, logger with requestId, responses, BaseValidator rejecting unknown fields, Mongo rate limiter, secret box, append-only hash-chained audit log).
- Tasks 6–9: MUI light theme (48 px targets, Geist, tabular figures), money utils, root layout with demo banner and footer notice, noindex everywhere, landing + /about-this-demo, `proxy.ts` security headers, nonce CSP, cross-site write refusal, page guards. D23 recorded: production adds only `style-src-attr 'unsafe-inline'` (MUI style attributes); dev allows inline `<style>` for Next's dev tools. Browser check: 0 CSP violations, 0 console errors on 6 pages, dev and production.
- Task 10: member auth API + pages (sign-up with Demo ID, email code via log transport + demo inbox, sign-in, sign-out, rotating refresh with reuse detection, CSRF, rate limits, audit). D25 recorded (demo inbox scope, existing-member notice).
- Task 11: `scripts/seed.ts` written (2 verified demo members, refuses `_test`/`_walkthrough`, never prints credentials). Run twice on the dev database on 2026-12-15: 2 members created, then left unchanged.
- Task 12: 282 Vitest unit + API tests pass; money snapshot before/after matches (dev DB: 0 journals, 0 accounts).
- Tasks 13–15 harness written: `scripts/reset-walkthrough-db.ts`, `playwright.config.ts`, `tests/walkthrough/{support,phase-1a.spec,global-setup}.ts`, `scripts/walkthrough.ts` (dev + prod × phone + desktop, plus a tablet design pass).
- Speed, final pages (docs/qa/2026-12-15T08-55-16Z-phase-1a-speed/, same profile): applied throttling LCP 1445 ms (/) and 1455 ms (/sign-in), target met; simulated estimate 2900 ms and 3229 ms, missed. The owner accepted this split for 1A. API GET /api/v1/members/me: 400 requests, 0 non-2xx, p50 33.3 ms, p95 85.7 ms, p99 114.4 ms.
- Speed, first measurement (docs/qa/2026-12-15T01-06-59Z-phase-1a-speed/, production, phone 390×844 first visit, Lighthouse 12.8.2 default mobile profile: slow 4G, 4× CPU): applied throttling LCP 1397 ms (/) and 1357 ms (/sign-in), target met; Lighthouse's simulated estimate 2919 ms and 3071 ms, missed (its model counts every script chunk started before LCP; observed unthrottled LCP = FCP = 158 ms). API GET /api/v1/members/me: 400 requests, 0 non-2xx, p50 26.9 ms, p95 38 ms, p99 46 ms.

- Browser regression: 31 steps per run, several browsers and tabs. It found and fixed (failing test or step first): production sign-out left the member on /dashboard; two tabs refreshing at once stranded one; a leftover access cookie caused a redirect loop; an under-18 date reached the server; auth forms could put fields in the URL before scripts loaded; no styled not-found page; the skip link did not move focus; duplicate ids in the questions; unlabeled loading placeholders.
- Walkthrough history: `2026-12-15T05-40-20-810Z-phase-1a` not clean (dev-phone: 1 failed, 1 not run); `2026-12-15T07-14-51-732Z-phase-1a` 5 × 31 passed, phones still on slow 3G, kept as a record; `2026-12-15T08-15-45-613Z-phase-1a` at full speed, not clean, stopped early (fault in a new layout check). **Final: `2026-12-15T08-31-08-580Z-phase-1a`, full speed, all 5 runs 31 of 31, 0 console errors, 0 CSP violations.** Money snapshot unchanged before and after.
- **Open: the 05:40 dev-phone failure has no proven cause.** `page.waitForLoadState` timed out after 300 s on a loaded sign-in page. Not reproduced in 44 slow-3G repeats or in the 07:14 dev-phone run. The suite's wait now fails after its limit and names the open request, so a repeat would identify itself. If a page-load wait fails again, investigate the request it names; don't just rerun (owner, 2026-12-15).

## Features passing after 1A (19)
SAFE-002, 003, 005, 006, 007; MEM-001, 002, 003, 009, 010; SEC-001, 002, 003, 004, 005, 007, 010; OPS-001, 002.

## Done in 1B (committed and pushed)
- Server: lockout (`lockout`), two-factor (`mfa`, sealed secrets, hashed recovery codes), pending sign-ins (`pending-sign-in`), password reset and session list in `auth` and `session`, known devices (`device`), security alerts (`notification`), staff sign-in with roles and permissions (`staff`), page guards in `src/proxy.ts`. Rules: architecture.md §5, §6 and D26-D32.
- Pages: /forgot-password, /reset-password, /mfa, /security, /staff/sign-in, /staff/mfa, /staff/setup-mfa, /staff. `useHttp` keeps member and staff sessions apart.
- A test lists every route file and fails on one that is neither public by name nor guarded (`tests/api/routes/route-guards.test.ts`): add new routes there.
- SAFE-004: the about page reads the routing number from config; a test refuses the number anywhere else in `src`.
- Seed: run twice on the dev database on 2026-12-15. 3 staff accounts created, then left unchanged; two-factor is not set up on them yet.
- Walkthrough: `npm run walkthrough` runs the 1A and 1B specs in every run, with staff accounts made for that run. While working: `-- --run prod-phone --spec 1b`; `WALKTHROUGH_SCREENSHOTS=1` saves masked pictures under test-results/.
- Walkthrough history: `2026-12-15T10-22-17-491Z-phase-1b` not clean (dev-phone: 1 failed, 6 not run): the two-factor status chip's label was unreadable while it faded, and the suite's wait missed requests sent after the page load; both fixed. A second set was stopped on purpose after 3 minutes, for the speed test decision, and not kept. **Final: `2026-12-15T11-13-10-760Z-phase-1b` on commit 3d632ab: 0 failed, 0 not run, 0 console errors, 0 CSP violations.** No page-load wait failed. Money snapshot unchanged.

## Features passing after 1B (30)
The 19 above and SAFE-001, SAFE-004, MEM-004 to MEM-008, STAFF-001, SEC-008, SEC-011, SEC-012.

Still false in phase 1: AUD-001. Every sign-in and security event of members and staff is audited, but the staff actions themselves come in Phase 6.

## Done in 2 (committed and pushed)
- 1B fix (D26): a reset, "sign out other devices", ending a session and token reuse forget the browsers they lock out and cancel a waiting reset code (ab37cf2).
- Wording (25128e4): one footer line on every page instead of the banner; no "demo" in anything users see; /about-this-demo removed, /inbox instead of /demo-inbox, Member number instead of Demo ID.
- Server: `account`, `ledger`, `hold`, `transaction`, `statement` modules; audit inside money transactions (D33); `src/instrumentation.ts` and `database-setup.ts` create every collection and index before the first request. Rules: architecture.md §3, §4 and D33-D38. Holds have a service and no route.
- Pages: member navigation (bottom bar, rail, sidebar: `MemberNav`), home, /accounts, /accounts/[id], its /statements and /statements/[YYYY-MM]. Filters live in the address. The CSV export is a plain link; opened by hand and refused, it goes on to the account page.
- `npm run ledger:verify [-- --database test|walkthrough]`. `npm test` runs it on the test and dev databases at the end; every walkthrough run ends with it, and after every test that moved money the same check runs.
- Tests post a past only through ledgerService: `tests/support/history.ts`, `tests/support/walkthrough-history.ts`. Create past members right after a reset, before anyone signs up: dates never go back (D36).
- Found on the way and fixed: signing out while a page still loaded sent the tab to sign-in "to return"; "Try again" on the error page drew the same broken data again; secondary text had stayed black since 1A (MUI 9 ignores `color="text.secondary"`); Next.js's dev badge covered Sign out (now off, development only).
- Seed: run twice on the dev database. The two seeded members have $5,000.00 and $10,000.00; the second run changed nothing. Money snapshot the same before and after all tests and walkthroughs.
- New package: pdfjs-dist 6.5.438 (development only: reads the printed statement back).
- Walkthrough history: a first full set (commit a56de3c) was stopped after one failed step (dev-desktop, keyboard: the dev badge) and not kept. **Final: `2026-12-15T16-35-50-140Z-phase-2` on commit 5d6dd04: 0 failed, 0 not run, 0 console errors, 0 CSP violations.** No page-load wait failed; the 1A 05:40 timeout still has no proven cause and stays open.

## Features passing after 2 (45)
The 30 above and SAFE-008, SAFE-009, ACC-001, ACC-003 to ACC-007, LED-001 to LED-006, SEC-009. LED-007 and LED-008 belong to Phase 3.

## Done in 3 (committed and pushed)
- Task 1: "Sign out and forget other browsers" is always offered (484abac); the seed corrects the last name "Demo" (09f2fe0); approved feature wordings (ab39f53).
- Server: `transfer` and `idempotency` modules; `POST /api/v1/transfers/{internal,member,recipient}`, `PUT /api/v1/accounts/[id]/overdraft-protection`; limits, rate limits, audit of refusals; `ledger:verify` also checks transfers and limit records. Rules: architecture.md §4 and D39-D46.
- Pages: /move-money (choose, details, review, done), the Move money button, the overdraft protection switch on checking.
- `tests/api/routes/money-routes.test.ts` finds every route that moves money and checks its guards: add new ones there.
- `npm run db:walkthrough-hold` places and releases the hold the walkthrough uses.
- Found by the walkthrough and fixed: choice buttons' names, the switch's 48 px target, missing focus rings, old balances on a Move money page left open, and focus reaching a new step's heading a moment late (6b0af60).
- `npm run walkthrough` keeps the Mac awake while it runs; a closed lid still puts it to sleep.
- Seed: run twice on the dev database; one last name corrected, then nothing changed. Money snapshot the same before and after all tests and walkthroughs.
- No new packages.
- Walkthrough history (failed sets not kept in docs/qa): set 1 on 8e4d1c3, dev-phone: 1 failed, 2 not run (the test read the rows before the filtered ones had loaded), stopped. Set 2 on 135826a, prod-tablet: 4 failed, 24 not run (the Mac went to sleep, proven from its power log). Set 3 on d7185d0, prod-phone: 1 failed (the late focus), stopped. **Final: `2026-12-16T03-41-10-350Z-phase-3` on commit 6b0af60: 440 of 440 steps, 0 failed, 0 not run, 0 console errors, 0 CSP violations.**
- The 1A 05:40 timeout stays open: the Mac's power log shows it was awake then, so sleep is not the cause.

## Features passing after 3 (54)
The 45 above and LED-007, LED-008, MOV-001 to MOV-006, SEC-006.

## Done in 4B (committed and pushed)
- Task 1: the email limit is counted by the UTC day (4e79211). The job route takes either secret (9d8670d). No "demo" in anything the owner reads (024918c). Emails about returns are retried, at most 3 tries (47c587a). Each has a test that failed first.
- Design, docs first (cdf2331). Payees at seven invented billers (8fe4efa, D52). Bill pay and schedules with the `schedules` job (5661ceb, D53, D54).
- A schedule's `timing` and `GET /transfers/external/schedule?date=`, so the screens never compute holidays (7d55907, 06bf941).
- Screens (cdcebff): Pay a bill; When (now, on a date, repeating); payees; the schedules list and details with Change, Skip next and Cancel; the Bill payments filter; "Made by a schedule" links.
- Walkthrough: `tests/walkthrough/phase-4b.spec.ts`, 23 steps over the walkthrough clock's year: the last days of February, Memorial Day, June and July, Labor Day, and two weeks with no runs. Six members for it, and the walkthrough-only script `db:walkthrough-account-status` (a2fdadb). The 4A job-route step now expects `schedules` first in the list (430a36e).
- No new packages. Seed unchanged. Money snapshot (dev) the same before and after ($30,000.00, content 58c5c9664ef1b3c9). No job ran on the dev database.
- Walkthrough history:
  - Single runs found only mistakes in the new spec.
  - A five-run set on 430a36e (`2026-12-18T19-00-32-700Z-phase-4b`) was stopped during prod-phone by the owner's decision, with dev-phone and dev-desktop at 135 of 135 each. It is kept as a record.
  - **Final: `2026-12-18T20-25-08-980Z-phase-4b` on 2f94e42: 270 of 270 steps, 0 failed, 0 not run, 0 console errors, 0 CSP violations.**

## Features passing after 4B (59)
The 55 after 4A, plus MOV-008, MOV-010, MOV-011 and MOV-012.

## Done in 4A (committed and pushed)
- Task 1: a new recipient gets at most $500.00 in all for 24 hours (36d38d8, D47); a transfer between own accounts checks the member is still active inside the transaction (179d717); recovery codes and form errors get focus as they appear (bcfe5fa); the money snapshot prints what members' accounts hold (b6e6242). Next.js 16.5.1 to 16.5.2, security fixes only (fbbd99e).
- Email (af4c5b4, D48, SAFE-007): `EMAIL_TRANSPORT` terminal on the laptop, Resend on a host; the terminal is refused on any host or non-local APP_URL; the test and walkthrough databases only store emails, never send or print them; a network guard fails any test that reaches past this computer. The Inbox page, route and cookie are gone (MEM-010 dropped).
- Clock and calendar (b7f9e59, D49): one clock for money, movable only in the practice databases (`npm run db:walkthrough-clock`); Federal Reserve holidays (K.8); 4:00 PM ET cut-off.
- Transfers with other banks and linked accounts (71e0c46, 4ecbcc8, D50, D51): invented banks Larkmoor, Tarnwick, Ferrowmere, Osterfell, Brindlecove (0 results in FDIC BankFind and on the web); pending, processing, posted, returned; jobs through `npm run jobs:run` / `jobs:watch` and a route with a secret. Tests: every step, limit, key, race and failure, 50 planted mistakes, six weeks against a ledger kept by hand (c640df4).
- Found while testing and fixed (failing test or step first): `jobs:run` crashed on start (6e4e3a4); Back after a reload on the review step, and focus after a dialog closes (65a9169).
- Walkthrough: `tests/walkthrough/phase-4a.spec.ts`, 24 steps over the January 2027 week of Martin Luther King Jr. Day.
- New scripts: jobs:run, jobs:watch, db:walkthrough-clock, db:walkthrough-email-fault. No new packages.
- Seed: Member 1, Member 2 and the 3 staff unchanged. Money snapshot the same before and after all tests and walkthroughs ($30,000.00, content 480945f94cf75dab).
- Walkthrough history: single dev-phone 4A runs while working (test-results only) found the two bugs above. Set 1 `2026-12-18T09-03-51-310Z-phase-4a` on 238c64a, kept as a record: 558 of 560, the 1A landing-page keyboard step failed on both phones (12 stops, one fewer since the Inbox link left; the test now accepts 12, 2f248d9). **Final: `2026-12-18T11-01-59-190Z-phase-4a` on commit 4cda136: 560 of 560 steps, 0 failed, 0 not run, 0 console errors, 0 CSP violations.**

## Features passing after 4A (55)
The 54 after 3, minus MEM-010 (dropped), plus MOV-007 and MOV-009. MOV-010 also covers bill payments and stays false until 4B.

## Open for the owner
- Resend counts its quota by UTC day, our limit of 90 by New York day. A failed member notice at sign-up isn't resent. Emails about returns are tried once. A return into a frozen account fails and is retried by the next job run.
- OPS-005 (Phase 7) still says "phone, tablet and desktop". It isn't reworded, because entries are never reworded, but since 2026-12-18 no tablet run takes place. The owner may want to settle this.
- The 1A 05:40 dev-phone timeout has no proven cause. If a page-load wait fails again, investigate the request it names; don't just rerun.

Settled by the owner with the Phase 3 prompt (2026-12-15): D33 to D38 approved; the six feature descriptions that still said "demo" reworded (SAFE-007, ACC-003, CARD-001, CARD-003, MOV-013, OPS-002), and MOV-002 (no usernames, D42); the seed corrects the last name "Demo" of a seeded member.

The dev database holds a third member, created 2026-12-15 04:24 UTC. The owner made it by hand: leave it alone.

## Decisions
Approved: D1–D20 (architecture.md §12), C1–C11 (CONVENTIONS.md §17). New in 1A: D21 Phase 1 split, D22 light theme only until Phase 7, D23 CSP style attributes, D24 Cache Components off, D25 demo inbox scope (all in architecture.md §12; D23–D25 approved by the owner 2026-12-15); walkthroughs at full network speed (2026-12-15). New in 1B: D26 (owner decision), D27-D32 (approved 2026-12-15), speed test dropped (owner, 2026-12-15). New in 2: the footer line instead of the banner (owner, 2026-12-15), D33-D38 (approved by the owner 2026-12-15). New in 3: D39-D46 (approved by the owner 2026-12-16). New in 4A: D47-D51 (approved by the owner with the Phase 4B prompt). New in 4B: D52-D54 (set by the owner's prompt, details for review); walkthroughs on the production build only, phone and desktop (owner, 2026-12-18).
