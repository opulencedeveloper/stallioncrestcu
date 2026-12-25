# PROGRESS

## Current state (2026-12-22)
**Phase 7D (hosting on a cPanel account and domain the owner is buying, the domain to be confirmed; Atlas, Resend, jobs, the staff-only production seed, the weekly reset switched off, the live check, the guides) is in progress.** The presentation is on Monday 2026-12-28; the site should be live and checked by Wednesday 2026-12-23.

**Phase 7C was reviewed and approved by the owner on 2026-12-22** (final commit e2bfdd0; walkthroughs on a80e06f, 514 of 514 steps; unit and API tests on 55dda68, 3,564 tests): 85 of 88 features passing. The reviewer rechecked docs/qa/2026-12-21T19-42-06-390Z-phase-7c from the repo: 26 results files and 2 ledger-verify files, recounted from the steps, all as reported. D103 to D111 are approved. Accepted as they are: the cash rate limits (300 per address and 30 per staff member, per 15 minutes); the cash list view audited with the staff member as its target; the logo on light surfaces and dark bands, plus the dark browser icon; the existing staff no-permission page for support; the 7C statement step running every due job on its walkthrough database. Still open: the 1A 05:40 dev-phone timeout; the slow 1A desktop keyboard step. The ECONNRESET line and Next.js's own 308 for repeated slashes are 7D tasks.

**Hosting (owner, 2026-12-22, corrected the same day):** cPanel "Setup Node.js App" (Passenger), planned for 6 months, on a domain the owner is buying, to be confirmed (Tavren Holt.com is the candidate; the app on the main domain, www redirecting to it); Node.js 22, else 24. Neither is bought yet. Production database name: `stallioncrestcu_prod` (owner, 2026-12-22). Written into PROJECT_SPEC.md and architecture.md (§8, §11, Q1).

Free disk at the start of 7D: 9.6 GiB; the owner had the Docker build cache, `.next` and `test-results` cleared (18 GiB free after).

**Phase 7B was reviewed and approved by the owner on 2026-12-21** (final commit 8a03f69; walkthroughs on f65b10c, 478 of 478 steps; unit and API tests on 2677c9b, 3,441 tests): 84 of 87 features. D93 to D102 are approved. Still open: the 1A 05:40 dev-phone timeout; the ECONNRESET line in the 1A other-origin step; the slow 1A desktop keyboard step; real Resend sending; Next.js's own 308 for repeated slashes.

## State at the end of Phase 7C (2026-12-21)
The product is named Tavren Holt with the owner's logo; tellers and Managers deposit and withdraw cash at the counter through the ledger, with a Manager who isn't the requester at $1,000.00 or more for one member in a day; the seed can make a second Manager.

- **Walkthroughs:** the final set on a80e06f, 514 of 514 steps (257 a run, thirteen specs; phase-7c has 18), 0 console errors, 0 CSP violations, 1,387 design checks with 0 problems, every page covered at both sizes. It passed the first time.
- **Tests:** 3,564 unit and API tests (1,963 unit, 1,601 API) pass on 55dda68, a80e06f plus the results files. ledger:verify OK on test, both walkthrough databases and dev. Dev money snapshot the same before and after (content 91b0e35a8450d59c; it differs from 7B's because the snapshot now hashes cash_requests and cash_days and the new account). Dev has 14 accounts (TELLER_CASH at $0.00), members' money $30,000.00. The seed made the second Manager (Avery Lindqvist); a second run changed nothing. No job ran on dev; the hand-made member was left alone.
- **Features:** STAFF-010 passes. 85 of 88. OPS-003 is 7D; OPS-004 and MEM-010 are dropped.
- **Decisions:** D103 to D111 (architecture.md §12), for review; each says what is the owner's and what is mine. Reading differences are in the report: list views target the staff member; cash limits are 300 per address and 30 per staff member in 15 minutes; the logo's "dark" is the dark bands, panels and card (the app has no dark theme).
- **Open, for the owner:** the Reversals page's tabs probably cut off at 200% text on a phone, as the Cash page's did before its fix (not changed, out of scope). Free disk fell to 8 GB during the final set; free some before 7D.
- **Working on it:** `npm run walkthrough` takes about 95 minutes with thirteen specs; phase-7c's statement step runs every due job up to October (about 5½ minutes). A teller may send 30 cash requests in 15 minutes, so a long spec needs a second teller.

## State at the end of Phase 7B (2026-12-21)
**Phase 7B (account opening like a normal bank's, linked accounts by routing and account number, check deposit without uploads) is done and waits for the owner's review. Next: Phase 7C (cash deposits and withdrawals by teller and Manager, with a second Manager), from the owner's reviewed prompt.** Report: docs/qa/2026-12-21T13-24-44-904Z-phase-7b/REPORT.md.

- **Walkthroughs:** the final set on f65b10c, 478 of 478 steps (239 a run, twelve specs), 0 console errors, 0 CSP violations, design checks all 0. A first set on 2dc88ec (docs/qa/2026-12-21T12-20-30-619Z-phase-7b, kept) passed on the phone, but its desktop run never started: the reset built the new indexes over 7A's linked accounts before emptying the database. Fixed in ddb0fe0.
- **Tests:** 3,441 unit and API tests (1,897 unit, 1,544 API) pass on 2677c9b, the same code plus the results files. ledger:verify OK on test, both walkthrough databases and dev. Dev money snapshot the same before and after (content bae512c8dae390a1). No job ran on dev; the hand-made member was left alone and will see "Finish your details".
- **Features:** SAFE-006, MOV-013, MEM-001 and MEM-012 pass. 84 of 87. OPS-003 is 7D; OPS-004 and MEM-010 are dropped.
- **Decisions:** D93 to D102 (architecture.md §12), for review; each says what is the owner's and what is mine. Owner's answer of 2026-12-21: staff see the whole address (D99).
- **Open, for the owner:** two of the removed check-deposit addresses answer 400 and 405 instead of 404 (report, "Where the result differs"); the ECONNRESET line came back once in each run at 1A's other-origin step, which passes; the equal timing of the two refusals is by equal work, not measured; real Resend sending and the host are 7D.
- **Working on it:** `npm run walkthrough` takes about 70 minutes with twelve specs. Judge a set by its results files and its last line, not by the exit code of a command chained after it.

Rules: PROJECT_SPEC.md (the note of 2026-12-21, Phase 7B) and architecture.md D93 onwards.

**The plan changed (owner, 2026-12-21):** 7B is this phase. 7C is teller and Manager cash deposits and withdrawals with a second Manager. 7D is hosting (cPanel, Atlas, Resend), which older notes call 7B.

**Phase 7A was reviewed and approved by the owner on 2026-12-21** (final commit c2aac4c; walkthroughs and unit and API tests on f29be6b: 446 of 446 steps, 3,247 tests): 83 of 86 features. The reviewer rechecked docs/qa/2026-12-21T07-22-32-255Z-phase-7a from the repo: 22 results files and 2 ledger-verify files, recounted from the steps, all as reported. The first final set on 6e8478f (2026-12-21T06-10-39-501Z-phase-7a) stays as a record. D82 to D92 are approved. Accepted as they are: the two final runs side by side (D92); Next.js's own 308 for repeated slashes without our headers (it stays on our origin; the host's Apache may add them in 7D); Help without "Is Stallion Crest a real bank?" (D91); the landing questions always open; the changed 1A, 1B, 5B and 6B steps. Still open: the 1A 05:40 dev-phone timeout, real Resend sending, the ECONNRESET line.

**Features Phase 7B was to make pass (task 1d), all four now true:** `SAFE-006`, `MOV-013` and `MEM-001` (their texts change with the owner's approval, so they are false until re-proven) and `MEM-012` (new). That would make 84 of 87. `OPS-003` is Phase 7D; `OPS-004` and `MEM-010` stay dropped.

## State at the end of Phase 7A (2026-12-21)
Public site and sign-in redesign, the four public pages, the trailing-slash header fix, the "Manager" label, the accessibility pass. Report: docs/qa/2026-12-21T07-22-32-255Z-phase-7a/REPORT.md.

- **Walkthroughs:** the final set on f29be6b, 446 of 446 steps (223 a run, eleven specs), 0 console errors, 0 CSP violations. A first set on 6e8478f (docs/qa/2026-12-21T06-10-39-501Z-phase-7a, kept) failed one phone 6A keyboard step; fixed in d29c340.
- **Tests:** 3,247 unit and API tests (1,741 unit, 1,506 API) pass on f29be6b. ledger:verify OK on test, walkthrough and dev. Dev money snapshot the same before and after (content bae512c8dae390a1; the seed corrected card names, no money).
- **Features:** MEM-011 and OPS-005 pass. 83 of 86. OPS-003 is 7D (hosting); OPS-004 and MEM-010 are dropped.
- **Decisions:** D82 to D92 (architecture.md §12), approved.
- **Working on it:** `npm run walkthrough` does both runs side by side (D92), about 57 minutes. Keep the Mac plugged in: it slept on battery once and API tests timed out (run long commands under `caffeinate -i`).
- **Was open for the owner, answered by the Phase 7B prompt:** the rules users no longer get explained, and the guard against real personal details.

**Phase 6B was reviewed and approved by the owner on 2026-12-21** (commit 7f850ac; walkthroughs on 174a857, 418 of 418 steps; unit and API tests on 84c6981, 2,519 tests): 81 features passing. The reviewer rechecked docs/qa/2026-12-20T20-43-04-793Z-phase-6b from the repo: 20 results files and 2 ledger-verify files, recounted from the steps, all as reported; worked examples E8, E9, E18 and E19 recomputed and consistent. The first final set on 747d9cf (2026-12-20T19-50-08-417Z-phase-6b) stays as a record. D75 to D81 are approved (architecture.md §12). Accepted as they are: the changed steps (the 6A 320 px search typing the full name again; 6A support navigation including Audit log; 1B home cards that may link to Reversals, Disputes and Audit log); /staff/audit/actors answering actions with their words; staff public ids; disputes only on finished ach_out and billpay, so a disputed one is never returned; two dispute routes for three actions; the SAFE-008 wording "ledger and hold services"; the four role-derived /staff/me tool flags; the history marks in the staff answer's allowed fields; D80's naming correction (the check-deposit approval's amountCents, the staff history's minCents and maxCents); the request-context change in 2b46bb3 (sessionId and role on records written inside a request, refusals naming their target); the stricter phone overflow check; the reverse coverage check of 84c6981. Still open: the 1A 05:40 dev-phone timeout has no proven cause (if a page-load wait fails again, investigate the request it names; don't just rerun); real Resend sending, sharp on the host and the one "uncaughtException: aborted (ECONNRESET)" from the Next server during 1A's other-origin step are Phase 7B items.

**Features Phase 7A should make pass (task 1d):** `MEM-011` (new, added with the owner's approval in the 7A prompt) and `OPS-005`, with `MEM-009` still passing after the redesign (re-proven by the changed 1A steps and phase-7a steps 8 and 10). That would make 83 of 86. `OPS-003` is hosting (then called 7B, now 7D); `OPS-004` and `MEM-010` stay dropped.

**Found at the start of 7A (task 1c):** the landing page copy is out of date: it still says savings interest "is not calculated yet" and calls certificates and cards "Planned" (src/resources/landing.ts). Interest, certificates and cards were built in 5A and 5B. It is replaced by the new landing page (task 4), with every rate read from config.

## State at the end of Phase 6B (2026-12-21)
Rules: PROJECT_SPEC.md and architecture.md D75 to D81 (waiting for review), E8 and E9 rewritten, E18 and E19, §9.1 (the audit coverage table).

- **Tests:** 2,519 unit and API tests (1,013 unit, 1,506 API) pass on 84c6981. The dev money snapshot matched before and after.
- **Walkthroughs:** the final set ran on 174a857, in docs/qa/2026-12-20T20-43-04-793Z-phase-6b: 2 runs (prod-phone, prod-desktop), each with all ten specs, 418 of 418 steps (209 a run; 6B has 20), 0 console errors, 0 CSP violations, design checks all 0. Between 174a857 and 84c6981 only the §9.1 table and the audit coverage test changed, no application code.
- **A first final set on 747d9cf** (docs/qa/2026-12-20T19-50-08-417Z-phase-6b, kept as a record) was stopped during prod-phone. 6B step 1 had matched the teller's "Check deposits" link from the start of its name, but a full run has checks waiting, so the name starts with the count. Fixed in 174a857, a spec change only.
- **Found while writing the report (84c6981):** the coverage test didn't check the reverse direction, that every action the code writes is in the table. `schedule.finished` and `transfer.billpay.cancelled` were in no row. A reverse check now catches that; it failed first. The rows and cases were completed. The jobs case's one-time schedule had always been refused (it was sent with `monthDay` and `end`); it is now valid.
- **ledger:verify** OK on the test, walkthrough and dev databases. Dev order as the prompt says: seed, before snapshot, tests and walkthroughs, after snapshot. Content fa3b9cb1679529e7 every time, the same as at the end of 5B and 6A. Dev has 13 accounts (DISPUTE_PROVISIONAL and DISPUTE_LOSS at $0.00, D81). The seed added no reversals, disputes, holds or locks. No job ran on dev, and the hand-made member was left alone.
- **`npm run secrets:check`:** 193 commits scanned, no leaks found. The pre-commit hook ran on every commit.
- **Features:** STAFF-006, STAFF-008, STAFF-009, DISP-001, DISP-002 and AUD-001 pass. 81 of 85. OPS-003 and OPS-005 are Phase 7; OPS-004 and MEM-010 are dropped.
- **Task 1:**
  - a) A last name with spaces is found typed whole (307f699). The 6A step types it whole again.
  - b) One shared NoteField for every multi-line field (5f1f5f4).
  - c) The dev order above.
  - d) The feature ids, in this file.
- **Owner answers during 6B (2026-12-20):**
  - One dispute per entry for good, a withdrawn one excepted.
  - A journal with a dispute that isn't withdrawn can't be reversed (`dispute_open`, `dispute_resolved`).
  - The balance-editing scan allows the check-deposit approval's `amountCents` and the staff history's `minCents` and `maxCents`, besides the hold's `amountCents`.
  - The staff answer allowed list gains /staff/me's four navigation flags.
- **Decided during 6B without asking (in the report, for review):**
  - `/staff/audit/actors` also answers `actions`, so the Action filter can show each action's words. Its allowed fields gained `actions`, `actions.value` and `actions.words`.
  - Staff get a random `publicId`.
  - A disputed `ach_out` or `billpay` is never returned later, because only finished ones can be disputed.
  - The money-route list has two dispute routes for the three dispute actions.
  - SAFE-008 reads "ledger and hold services" (the prompt said account services); nothing changed.
- **Steps and tests changed on purpose in 6B:** listed in the report. They include the 6A 320 px search, the 6A support navigation, the 1B home card links, the harness counting a widened phone window as sideways overflow, and 84c6981.
- **Open, for the owner:**
  - A URL with a trailing slash gets Next's redirect without the app's security headers (seen in 6B, not fixed; for Phase 7).
  - Real Resend sending and sharp on the host (Phase 7).
  - The 1A 05:40 dev-phone timeout (no proven cause, didn't come back).
  - The Next server printed one `Error: aborted` (ECONNRESET) during prod-phone 1A's other-origin step, which passed.

**Earlier in 6B (kept for the record):** the owner's two answers came before building; the design is a4e9a0e; the server is dafd84a and 251fbc3; STAFF-009 is 55e3cda; AUD-001 is 2b46bb3 (118 route methods in 109 route files, 12 jobs, 0 leaks in the scan); the planted mistakes, failures after each write, races and random sequence are 291de22 (seed 20261222); the screens are 02eb48f; the walkthrough fixes are 0042d7d and 5407a1d; the walkthrough is 747d9cf.

## State at the end of Phase 6A (2026-12-20)
Rules: PROJECT_SPEC.md and architecture.md D67 to D74, E17 and E5's early release. Report: docs/qa/2026-12-20T09-35-58-259Z-phase-6a/REPORT.md.

- **Tests:** 2,142 unit and API tests (923 unit, 1,219 API) pass on 460c151.
- **Walkthroughs:** the final set ran on 460c151: 2 runs (prod-phone, prod-desktop), each with all nine specs, 378 of 378 steps, 0 console errors, 0 CSP violations, design checks all 0. A first set on 18f5a0e (docs/qa/2026-12-20T07-57-37-624Z-phase-6a, kept as a record) failed the 1B staff home step on both runs (the new tool cards are links); the step was changed on purpose in 460c151.
- **ledger:verify** OK on the test, walkthrough and dev databases. Dev money snapshot the same before and after the suite (content fa3b9cb1679529e7, the same as at the end of 5B). The seed gave the two seeded members their `publicId` (D68), no money, holds or locks. No job ran on dev; the hand-made member left alone. The seed and before snapshot came after the final walkthrough set this time (disclosed in the report).
- **`npm run secrets:check`:** 174 commits scanned, no leaks found. The pre-commit hook ran on every commit.
- **Features:** STAFF-002, STAFF-003, STAFF-004, STAFF-007 and SEC-013 pass. 75 of 85. AUD-001 and STAFF-009 stay false until 6B.
- **Task 1:** a) the renewal at a second rate passed on the existing code (3c8a562); b) the staff no-permission page offers the way back to staff home, no Try again (2faad49); c) SEC-013 made provable (d00f9b3); d), e) in this file.
- **Decided during 6A without asking (in the report, for review):** members and holds get random public ids (seed, sign-up, walkthrough script); holds placed by the system in older tests and scripts are now placed by a staff member; the staff 403 alert shows the server's words. The Phase 6 split note is in architecture.md §11 (the phase plan, beside the 4A/4B and 5A/5B splits), not §13 as the prompt said.
- **Tests and steps changed on purpose in 6A:** listed in the report (cac81e8, b8abf26, ba147a8; the 1B staff home step in 460c151).
- **Open, for the owner:** real Resend sending and sharp on the host (Phase 7); the 1A 05:40 dev-phone timeout (no proven cause, didn't come back).

**Phase 5B was reviewed and approved by the owner on 2026-12-20** (commit 351e7e5; unit and API tests on 0911a31, 2,016 tests; walkthroughs on 3542510, 342 of 342 steps): 70 features passing. The reviewer rechecked docs/qa/2026-12-19T21-49-25-693Z-phase-5b from the repo: 16 results files and 2 ledger-verify files, recounted from the steps, all as reported. The first final set on 0911a31 (2026-12-19T20-09-00-596Z-phase-5b) stays as a record. D60 to D66 are approved. Accepted as they are: the sample back's own random number; `/staff/me` answering `reviewsCheckDeposits`; the sample's routing number proven by API and unit tests only; notification times in real time; catch-up postings dated the day they run; the 3542510 fix proven by the failing walkthrough step (no DOM test setup); the narrow SAFE-007 allowance for the SVG namespace in src/lib/server/check-deposit/sample.ts. Still open: the 1A 05:40 dev-phone timeout has no proven cause (if a page-load wait fails again, investigate the request it names; don't just rerun); real Resend sending and sharp on the host are unproven until Phase 7.

**Features Phase 6A should make pass:** STAFF-002, STAFF-003, STAFF-004, STAFF-007 and SEC-013, which would make 75 of 85. **Phase 6B:** STAFF-006, STAFF-008, STAFF-009, DISP-001, DISP-002 and AUD-001 (81 of 85). OPS-003 and OPS-005 are Phase 7; OPS-004 and MEM-010 are dropped.

**AUD-001 stays false in 6A on purpose and is expected in 6B.** Sign-in and security events, money writes and every 6A staff action (searches, member views, holds placed and released, early releases, locks, unlocks, session revokes and every refusal of these) are audited, but AUD-001 needs the whole: 6B adds the reversal and dispute actions and the coverage check, a test that lists every route and every job and proves each action and each refusal leaves an audit record with actor, role, ip, user agent, requestId, sessionId, target and reason code, and that the hash chain holds.

## State at the end of Phase 5B (2026-12-20)
**Phase 5B (share certificate, mobile check deposit, staff review of check deposits) was done and waited for the owner's review.** Rules: PROJECT_SPEC.md and architecture.md D60 to D66, E5 (updated), E15, E16. Report: docs/qa/2026-12-19T21-49-25-693Z-phase-5b/REPORT.md.

- **Tests:** 2,016 unit and API tests (862 unit, 1,154 API) pass on 0911a31. The only later code change, 3542510 (CardsPage notice timing), is covered by the walkthroughs.
- **Walkthroughs:** the final set ran on 3542510: 2 runs (prod-phone, prod-desktop), each with all eight specs: 31 (1A), 17 (1B), 18 (2), 22 (3), 24 (4A), 23 (4B), 17 (5A) and 19 (5B) of the same, 342 of 342 steps, 0 console errors, 0 CSP violations. A first set on 0911a31 (docs/qa/2026-12-19T20-09-00-596Z-phase-5b, kept as a record) failed the 5A report-lost step on both runs; fixed by 3542510.
- **ledger:verify** OK on the test, walkthrough and dev databases. Dev money snapshot the same before and after (content fa3b9cb1679529e7); the dev database now has CHECK_CLEARING ($0.00), made by the ledger's own setup. No job ran on dev; the hand-made member left alone.
- **Features:** ACC-002, MOV-013 and STAFF-005 pass (STAFF-005's phase field stays 6). 70 of 85.
- **Decided during 5B without asking (in the report, for review):** the sample check's back carries its own random "Sample back no." (the duplicate warning compares every file; a back that only depended on the name flagged every second deposit); `/staff/me` answers `reviewsCheckDeposits` so the staff top bar asks for the count only then.
- **Fixes found in the browser and walkthroughs** (each with a test first, or a walkthrough step as the failing test): 6de8269, 27a51e3, 1f1e348, 8fb5d5c, 3f02c06, 48caac8, 479308f, 63433e0, d2c8f19, 3542510 (table in the report).
- **Tests changed on purpose in 5B:** property.test (a second scenario), jobs.test and jobs-script.test, concurrency.test and verify.test (CHECK_CLEARING, counts), indexes.test, accounts.test (`certificate: null`), money-routes.test, safeguards.test (the SVG namespace), transfers-ui and schedules-ui fixtures, staff auth.test (the `/staff/me` answer). Walkthrough harness: support.ts ids; actions.ts reads a hidden file input's focus ring on its label; scripts/walkthrough.ts runs eight specs, default phase 5b.
- **Open, for the owner:** a renewal at a different rate is unproven (one rate in the table); the staff no-permission page offers "Try again"; real Resend sending (Phase 7); sharp on the host (Phase 7); the 1A 05:40 dev-phone timeout (no proven cause); a return into a frozen account retried each run (Phase 6 decides).

**Walkthrough tools in 5B:** no new script. The phase-5b spec makes its own members (`npm run db:walkthrough-member`) and staff (`npm run db:walkthrough-staff`, from 1B) on its clock day, and records every job run so the hand-worked certificate interest follows the days the jobs really ran.

**Phase 5A was reviewed and approved by the owner on 2026-12-19** (commit 941f789; unit, API tests and walkthroughs on ba0f6e5): 1,765 tests, 304 of 304 walkthrough steps, 67 features passing. The reviewer rechecked the results folder docs/qa/2026-12-19T11-37-46-952Z-phase-5a from the repo: 14 results files and 2 ledger-verify files, recounted from the steps, all as reported. D55 to D59 are approved. Accepted as they are: the 5A walkthrough harness changes (focus stops fully clear of bars; before axe, scroll to the nearest position where no target is a sliver under 24 px); the changed steps listed in the 5A report; PIN refusals split across two members; the returned bill payment standing in for a returned transfer; card and notification reads rate-limited per address only. Still open: the 1A 05:40 dev-phone timeout has no proven cause (if a page-load wait fails again, investigate the request it names; don't just rerun); a return into a frozen account is retried each run (Phase 6 decides); real Resend sending is unproven until Phase 7.

## State at the end of Phase 5A (2026-12-19)
**Phase 5A (notification center, cards, savings interest, monthly fee) was done and waited for the owner's review.** Rules: PROJECT_SPEC.md (owner notes of 2026-12-18 and 2026-12-19) and architecture.md D55 to D59, E13, E14. 1,765 unit and API tests (unit 757, API 1,008) on ba0f6e5. The final walkthrough set ran on ba0f6e5: 2 runs (prod-phone, prod-desktop), each 31 of 31 (1A), 17 of 17 (1B), 18 of 18 (2), 22 of 22 (3), 24 of 24 (4A), 23 of 23 (4B) and 17 of 17 (5A) steps, with 0 console errors and 0 CSP violations. ledger:verify is OK on the test, walkthrough and dev databases. 67 features pass. Report: docs/qa/2026-12-19T11-37-46-952Z-phase-5a/REPORT.md.

**Phase 4B was reviewed and approved by the owner on 2026-12-19** (commit 2c8a04c), with the changes in Phase 5A task 1. D52 to D54 are approved. Still open: the 1A 05:40 dev-phone timeout (no proven cause); a return into a frozen account is retried each run (Phase 6 decides); real Resend sending is unproven until Phase 7.

**Owner decisions during 5A (2026-12-19), all in the report:**
- The day close (D59) is written only through `accountService.closeDay`; the SAFE-008 allowed list is as it was before 5A.
- Signed-in pages show only the footer line; Security page times in New York time with "ET".
- The job address takes an optional `?jobs=` list (run in the order of `due`); the 4A step names the five transfer jobs.
- Walkthrough harness: every keyboard focus stop must be fully clear of the top bar, the footer line and the bottom navigation; before axe, the page is scrolled so no target straddles a bar or the window's edge ("nothing straddles", measured as axe does: under 24 px showing), in every spec. Both are harness changes, not loosened checks.
- Earlier in 5A: show the APY next to the rate; D57 replaces D11, E6 and E7; day close by `closedThrough` on the account; card statuses active, frozen, lost; bell in the sidebar on desktop, in the top bar otherwise.

**Left for 5B (at the end of 5A):** ACC-002 (share certificate) and MOV-013 (mobile check deposit, which needs the staff review). STAFF-005 stays Phase 6 unless 5B's staff review meets it whole.

**Walkthrough tools added in 5A:** `npm run db:walkthrough-member` (WALKTHROUGH_MEMBER JSON, walkthrough database only); `WALKTHROUGH_AXE_DETAIL=1` prints axe's details to the terminal only; tests/walkthrough/notification-actions.ts; external-actions.ts has runJobs() (the five transfer jobs by name) and runAllJobs() (`due`).

**Lesson:** never run any vitest file while the full suite runs: each file clears the shared test database.

## Phase 5A commits and seed (2026-12-19)
- Commits: ffff400, a4a824b, 2d518ca (task 1), 1a6a456 (design), aa83b32 (server), 8e01dd5 (screens), c69fb8f, 72fada7, 4278fa1 (review fixes), e1c73c5, 0ce7f52, 38bb1b2, 8986582, 5741fb6, c2c6116, 157d9f0, 140ff0b (phase-5a walkthrough), c7d2208 (job list), 272cbf3, fdf9d82, adfb1fe, 29b352c, ba0f6e5 (harness).
- Seed on dev: Member 1 and Member 2 each got one card; no alerts moved; staff unchanged; the hand-made member left alone. Accounts 8 to 10 (INTEREST_EXPENSE, FEE_INCOME at $0.00). Money snapshot the same before and after all tests and walkthroughs ($30,000.00, content fa3b9cb1679529e7). No job ran on the dev database.
- Tests changed on purpose and earlier failed runs: in the report.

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
Approved: D1–D20 (architecture.md §12), C1–C11 (CONVENTIONS.md §17). New in 1A: D21 Phase 1 split, D22 light theme only until Phase 7, D23 CSP style attributes, D24 Cache Components off, D25 demo inbox scope (all in architecture.md §12; D23–D25 approved by the owner 2026-12-15); walkthroughs at full network speed (2026-12-15). New in 1B: D26 (owner decision), D27-D32 (approved 2026-12-15), speed test dropped (owner, 2026-12-15). New in 2: the footer line instead of the banner (owner, 2026-12-15), D33-D38 (approved by the owner 2026-12-15). New in 3: D39-D46 (approved by the owner 2026-12-16). New in 4A: D47-D51 (approved by the owner with the Phase 4B prompt). New in 4B: D52-D54 (approved by the owner with the Phase 5A prompt); walkthroughs on the production build only, phone and desktop (owner, 2026-12-18). New in 5A: D55-D59 (approved by the owner with the Phase 5B prompt). New in 5B: D60-D66 (approved by the owner with the Phase 6A prompt). New in 6A: D67-D74 (approved by the owner with the Phase 6B prompt). New in 6B: D75-D81 (approved with the Phase 7A prompt). New in 7A: D82-D92 (approved with the Phase 7B prompt). New in 7B: D93-D102 (approved with the Phase 7C prompt). New in 7C: D103-D111 (approved by the owner with the Phase 7D prompt, 2026-12-22).
