# Phase 5B report: share certificate, mobile check deposit, staff review of check deposits

Date: 2026-12-19 and 20. Student project: no real money, banks or customers.

## Commits
- **Final commit:** the one that adds this report, PROGRESS.md and feature_list.json. The message that sends the report names it.
- **The walkthroughs ran on:** 3542510.
- **The unit and API tests ran on:** 0911a31. The one later change, 3542510, touches only `src/components/cards/CardsPage.tsx` (when the cards page shows its notice). No unit or API test covers that file; the walkthrough steps do, and they passed on 3542510.
- **This phase's commits:**
  - Task 1: f7718e6.
  - Design: ec91fcc.
  - Server: 86d9f55.
  - Screens: 93b6c30.
  - Progress notes: c77bf46, 6703b6b.
  - Property test: ad3d75a.
  - Fixes found in the browser and by the walkthroughs: 6de8269, 27a51e3, 1f1e348, 8fb5d5c, 3f02c06, 48caac8, 479308f, 63433e0, d2c8f19, 3542510 (table below).
  - phase-5b walkthrough: 0911a31.

## What was built
- **Share certificate (D60 to D62, ACC-002):**
  - One product: 12 months, "Interest rate" 3.50% and "Annual percentage yield (APY)" 3.56%, in a rate table with start dates. Never "APR".
  - Opening from the member's own checking or savings, available balance only, $500.00 to $25,000.00, at most 5 open. The rate and APY of the day are locked on the certificate. A new account with its own number, in the same transaction as the money, with the Idempotency-Key layer.
  - The review shows the disclosures in plain words and the penalty in dollars for the amount; "I've read the certificate terms" must be ticked. A printable "Certificate terms" page has the same text.
  - Interest by D57's method at the locked rate, credited to the certificate. A final posting when it closes; the part under a cent that can't be paid is recorded as not paid.
  - At maturity, the member's choice (changeable until the day before): renew at that day's rate, with a 10-day grace period, or move the money to checking or savings. A notice 30 days before. Notifications and emails.
  - Close early: the whole certificate, penalty 90 days of interest on the term's starting balance (none in a grace period). The dialog shows the exact interest, penalty and amount that will arrive.
  - A certificate is in no picker and every money route refuses it by API.
  - The certificate page: balance, starting balance, rate, APY, opened, matures with days left, interest earned this month and paid so far, the choice, the terms history; statements with each month's interest line.
- **Mobile check deposit (D63 to D65, MOV-013):**
  - The sample check, drawn by the server for the signed-in member as a PNG: front (payable to them, the amount they pick, a random check number and date, the invented bank and payer, the second fake routing number) and back (endorsement area, its own random sample number), with a red "SAMPLE · VOID · NOT A REAL CHECK" watermark across both.
  - Deposit to checking or savings (never a certificate): amount, front and back photos (JPEG or PNG only, read by their bytes; 2 MB; 4000 px a side), review, submit. Up to $5,000.00 a check and $10,000.00 a day.
  - Stored re-encoded with no metadata (GPS and camera data gone), in GridFS. Images deleted 24 hours after upload if never submitted, and 30 days after the decision; the details stay.
  - Approval: one journal to the account, holds of $275.00 to the next business day after the banking day and the rest to the second; the banking day is that day before 5:00 PM ET on a business day, else the next business day. Collection (`check-collection`) moves the money from EXTERNAL_SETTLEMENT_SIM to CHECK_CLEARING on the second business day.
  - The member's list of deposits and one deposit with its steps, the reason when rejected (never the staff note) and when the money is available.
- **Staff review of check deposits (D66, STAFF-005):**
  - "Check deposits, N waiting" in the staff top bar, for roles with the permission (teller and compliance_admin).
  - The queue, oldest first, with masked name and Member number and a "Possible duplicate" chip.
  - Opening one claims it for 30 minutes; another teller sees it read only with who has it.
  - Both images with Zoom in and Zoom out (keyboard too), the member's last 5 deposits, the duplicate warning with a link to the other deposit.
  - Approve with the amount read from the check (refused if it differs from the member's); reject with a reason from a fixed list and a note for staff only. Atomic: two staff at once, or one twice, give one result.
- **Jobs:** `certificate-maturity`, `certificate-notice`, `check-collection` and `check-images` added; `hold-release` releases check holds; the interest jobs take certificates.
- **ledger:verify:** extended for certificates and check deposits (balances from the ledger, allowed journal types, one maturity per term, penalties by the formula, CHECK_CLEARING, holds and limits, image retention), with planted mistakes in its tests.

## Task 1 (f7718e6)
- architecture.md, Phase 7 open items: check that sharp installs and runs on the host within its memory; a manual look at 320 px for sticky bars over long forms (OPS-005).
- PROGRESS.md names the ids for 5B: ACC-002, MOV-013 and STAFF-005. No phase field or wording changed.

## Decisions (architecture.md §12, waiting for review)
- **D60** Share certificate.
- **D61** Certificate maturity, renewal and grace period.
- **D62** Early withdrawal penalty and the final interest posting.
- **D63** Check deposit, sample check and images.
- **D64** Banking day and holds of a check deposit (owner, 2026-12-19: the banking-day rule).
- **D65** Check collection, simulated.
- **D66** Staff review of check deposits.
- Worked examples: E5 updated (banking day and collection), E15 (a certificate opened, its interest, paid out at maturity) and E16 (closed early with the penalty). E15 and E16 were the next free numbers.
- Owner answers of 2026-12-19 in the design: a second fake routing number, 970000002, for the sample check; CHECK_CLEARING is debit-normal; the banking-day rule.

**Decided during this session, without asking (each is small; please say if you'd rather have it otherwise):**
- **The sample check's back has its own random number** ("Sample back no. 12345678", small, bottom left), as the front has its check number. Your rule compares every uploaded file with every other for the duplicate warning. The back depended only on the member's name, so each member's second deposit was always flagged "Possible duplicate". This keeps the rule as written.
- **`GET /api/v1/staff/me` answers `reviewsCheckDeposits`**, and the staff top bar asks for the waiting count only when it is true. Before, a support user's every staff page made a 403.

## Packages
- **sharp 0.35.6** added as an exact direct dependency (it was in the lock file only as Next.js's optional package).
- `npm audit --omit=dev`: 0 vulnerabilities.
- No other package. GridFS comes with the MongoDB driver.

## Unit and API tests (on 0911a31)
- **2,016 of 2,016 pass** (115 files): 862 unit and 1,154 API. Up from 1,765 at the end of 5A.
- The dev money snapshot was the same before and after the suite, and ledger:verify is OK on the test and dev databases.
- Earlier in the phase: 1,996 tests on the server code, 1,995 passed; the one failure (the word APR in a new comment) was fixed and its file rerun.

## Concurrency tests (all pass)
**Certificates**
- Opening: the same Idempotency-Key 10 times at once opens one; 10 different keys at once against the limit of 5 and against the balance: the limit and the balance hold.
- Closing: the same key 10 times, 10 keys at once, close against the maturity job, and the maturity job twice: exactly one wins, the others move nothing.
- A failure after each write of open, close, certificate-maturity (paid out and renewed) and certificate-notice leaves nothing behind, and the next try or run does it.

**Check deposits**
- 10 deposits at once against the day's limit; the same photos in two deposits at once.
- From checking and savings at once, together over the daily limit: the limit holds.
- Two reviewers claim at once; approve against reject; approve twice with one key and with two: one result.
- 20 approvals at once, then 20 collections: CHECK_CLEARING takes each exactly once.
- A failure after each write of submit, claim, approve, reject, check-collection, hold-release and check-images leaves nothing behind, and the next try does it.

**Random sequence**
- The 5A property test now also runs 14 months (2027-01-15 to 2028-03-20, fixed seed 20261220) of certificates and check deposits for four members, against a ledger kept by hand, with ledger:verify after each day. Its tally: 19 opened, 17 sixth refused, 5 closed early, 8 closed in grace, 8 renewals, 3 payouts, 11 notices, 72 submitted, 13 over-limit refused, 61 approved, 11 rejected, 13 fees.

**Older ones** (ledger, transfers, cards, interest, fee) still pass, with one more internal account (CHECK_CLEARING) in their counts.

## E5, E15 and E16 (API tests, field by field)
**E5:** $1,200.00 into checking, approved Tuesday 2027-03-09 at 4:59 PM ET: banking day 2027-03-09; journal CHECK_CLEARING debit 120000, checking credit 120000; holds 27500 to 2027-03-10 and 92500 to 2027-03-11; collection on 2027-03-11 (EXTERNAL_SETTLEMENT_SIM debit, CHECK_CLEARING credit 120000). At 5:00 PM: banking day 2027-03-10. Friday, Saturday, before Martin Luther King Jr. Day and the Mondays after both daylight saving days also tested. $200.00: one hold of 20000.

**E15:** $10,000.00 opened Sunday 2027-01-31 at 350 bps:
- Jan 31 accrues 958,904 millionths. Paid Feb 1 **$0.95** (carry 8,904), Mar 1 **$26.86** (carry 764), then 2,980, 2,894, 2,998, 2,910, 3,016, 3,025, 2,936, 3,043, 2,953, 3,060 cents (carry 6,787 into 2028).
- Matures Monday 2028-01-31: final interest **$29.63**, not paid 437 millionths; payout **$10,355.59** to checking; closed at $0.00.
- Renewed instead: term 2 from 2028-01-31, matures 2029-01-31, grace period to 2028-02-09. The notice on 2028-01-01.

**E16:** $10,000.00 opened Monday 2027-03-15, closed Thursday 2027-06-10 into savings:
- Posted Apr 1 **$16.30**, May 1 **$28.81**, Jun 1 **$29.86** (carry 5,477); balance $10,074.97.
- Final interest **$8.70** (not paid 314), penalty **$86.30**, payout **$9,997.37**. The statements show each month's interest and when it was paid, June's final posting too (27a51e3).

**In the 5B walkthrough** (2028, a leap year, so each day divides by 366), checked against a hand-worked figure that follows the days the jobs really ran:
- Cleo, $10,000.00 opened 2028-01-24: "Interest earned this month, not yet paid" right every day to Feb 6; Feb 1 paid **$7.65** (carry 272).
- Closed early Monday 2028-02-07: interest **$5.74**, penalty **$86.30**, **$9,927.09** to savings. The dialog showed exactly these, and exactly these arrived.
- Eli, $2,000.00, renewed at maturity on 2029-01-24 with **$2,065.77** at 3.50%; closed in the grace period on 2029-01-27: **$5.15** interest, no penalty, **$2,070.92** to savings.
- Fay, $3,000.00, paid out at maturity on 2029-01-24: **$6.84** final interest, **$3,105.49** to checking, closed at $0.00.

## The invented payer
**Thornquell Supply Co.**, on **Osterfell Bank** (the invented bank of D51). Searched on the web on 2026-12-19: no bank, company or person by that name; the nearest hits were the surname Thornwell and an unrelated game place name (D63).

## ledger:verify
- **Test database:** `ledger:verify stallioncrestcu_test: OK (accounts 0, journals 0, entries 0, activeHolds 0, transfers 0, usageRecords 0, auditRecords 0, cards 0, moneyNotifications 0, certificates 0, checkDeposits 0)`
- **Dev database:** `ledger:verify stallioncrestcu_dev: OK (accounts 11, journals 4, entries 8, activeHolds 0, transfers 0, usageRecords 0, auditRecords 18, cards 2, moneyNotifications 0, certificates 0, checkDeposits 0)`
  - It notes "4 day(s) waiting for interest-accrual" on the two seeded savings accounts. This is expected: no job runs on the dev database.
- **Walkthrough database,** after each run (a failed verify fails the run):
  - prod-phone: `ledger:verify stallioncrestcu_walkthrough: OK (accounts 106, journals 1384, entries 2768, activeHolds 1, transfers 160, usageRecords 55, auditRecords 3399, cards 51, moneyNotifications 1134, certificates 5, checkDeposits 7)`
  - prod-desktop: the same.

## Walkthroughs: final set
Folder: `docs/qa/2026-12-19T21-49-25-693Z-phase-5b/`. Production build only, at full network speed, from a reset walkthrough database, on 3542510.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-19T21:49:53.372Z | 2026-12-19T21:54:10.220Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-19T21:54:12.949Z | 2026-12-19T21:58:12.360Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-phone 2 | production build | no throttling | 390×844 | 2026-12-19T21:58:16.764Z | 2026-12-19T22:04:21.422Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-phone 3 | production build | no throttling | 390×844 | 2026-12-19T22:04:25.617Z | 2026-12-19T22:07:21.591Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-phone 4A | production build | no throttling | 390×844 | 2026-12-19T22:07:26.130Z | 2026-12-19T22:11:56.783Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-phone 4B | production build | no throttling | 390×844 | 2026-12-19T22:12:01.139Z | 2026-12-19T22:16:46.196Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-phone 5A | production build | no throttling | 390×844 | 2026-12-19T22:16:50.367Z | 2026-12-19T22:24:43.980Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-phone 5B | production build | no throttling | 390×844 | 2026-12-19T22:24:48.585Z | 2026-12-19T22:34:48.337Z | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 82 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-19T22:34:59.506Z | 2026-12-19T22:39:49.820Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-19T22:39:52.523Z | 2026-12-19T22:44:10.633Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-desktop 2 | production build | no throttling | 1440×900 | 2026-12-19T22:44:15.002Z | 2026-12-19T22:50:20.202Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-desktop 3 | production build | no throttling | 1440×900 | 2026-12-19T22:50:25.145Z | 2026-12-19T22:53:19.361Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-desktop 4A | production build | no throttling | 1440×900 | 2026-12-19T22:53:23.356Z | 2026-12-19T22:57:50.926Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-desktop 4B | production build | no throttling | 1440×900 | 2026-12-19T22:57:55.049Z | 2026-12-19T23:02:49.634Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-desktop 5A | production build | no throttling | 1440×900 | 2026-12-19T23:02:53.773Z | 2026-12-19T23:10:51.543Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-desktop 5B | production build | no throttling | 1440×900 | 2026-12-19T23:10:56.329Z | 2026-12-19T23:20:51.095Z | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 82 |

In all: 2 runs × 8 specs, **342 of 342 steps passed**. There were 0 failed, 0 not run, 0 console errors and 0 CSP violations. Each run's expected 4xx answers and the one console error from a page broken on purpose (Phase 2) are listed in README.md, as before. The set took 1 hour 31 minutes.

## Fixes found in the browser and by the walkthroughs
Each has a test that failed first, except where a walkthrough step was the failing test (said so).

| Commit | Fix | Test |
|---|---|---|
| 6de8269 | The staff "Check deposits, 3 waiting" item shows its name as its text (WCAG 2.5.3), the whole count in the badge, never "99+", no badge at 0. The staff top bar puts its destinations on a row of their own under 840 px | tests/unit/staff/deposits-nav.test.ts |
| 27a51e3 | A certificate's statement has each month's interest line, the closing month's final posting too | tests/api/certificates/statements.test.ts |
| 1f1e348 | The sample check downloads are plain links. Through the theme's Next.js Link the production build prefetched the API address with its own query and got three 400s on every visit of the deposit page | tests/unit/check-deposits/sample-downloads.test.ts |
| 8fb5d5c | The check photo field has one control: its label is no longer a role="button" around the file input (axe nested-interactive), and the input is hidden to 1 px instead of stretched over the label (in MUI's sx, `width: 1` means 100%) | tests/unit/check-deposits/photo-field.test.ts |
| 3f02c06 | Checkboxes show a focus ring from the keyboard, as radios do (the certificate terms box had none; the sign-up box had the same gap), and every multiline text box is at least 48 px tall (the staff note was 46 px) | two new tests in tests/unit/theme/contrast.test.ts |
| 48caac8 | Closing a certificate reloads its history on the page, so the final interest, penalty and payout show at once | the 5B close-early walkthrough step (no DOM test setup exists for this) |
| 479308f | `/staff/me` says whether the role reviews check deposits; the top bar asks for the count only then | tests/api/staff/auth.test.ts (new test) |
| 63433e0 | The staff review page reads a deposit before claiming it and claims only one that is free or already its own (no needless 409 for another teller's or a decided deposit). The duplicate warning links each other deposit once | tests/unit/staff/duplicate-links.test.ts; the 5B queue step for the claim |
| d2c8f19 | The sample check's back carries its own random number (see Decisions) | new test in tests/api/check-deposits/submit.test.ts |
| 3542510 | The cards page shows "Your card is reported lost. Your new card is ready." only once the cards are reloaded. It could show next to the lost card's number; the 5A report-lost step failed on both runs of the first final set | that 5A walkthrough step |

## Changed, removed or loosened steps and tests
**Walkthrough steps:** none of the older specs' steps were changed, removed or loosened.

**Harness changes (none loosens a check):**
- `scripts/walkthrough.ts`: "5b" added to the specs and made the default phase. The 5B spec has a 90-minute timeout.
- `tests/walkthrough/actions.ts`, the keyboard focus check: a hidden file input's focus ring is read on its label, where it is drawn (the check photos). Before, it only knew checkboxes, radios and outlined fields.
- `tests/walkthrough/support.ts` (committed with 6703b6b): certificate and check deposit ids are grouped as `[id]`; `/accounts/certificates/...`, `new`, `terms`, `quote`, `images`, `sample` and `waiting` stay as they are.

**Tests changed on purpose in 5B:**
- property.test: a second scenario added; the 5A scenario unchanged.
- jobs.test and jobs-script.test: the new jobs in the list and in the order.
- concurrency.test, verify.test: one more internal account, CHECK_CLEARING; certificates and checkDeposits counts in the report.
- indexes.test: two certificate indexes on accounts.
- accounts.test: `certificate: null` in the account answer.
- money-routes.test: the certificate and deposit money routes, the staff approve route, deposit state.
- safeguards.test: the SVG namespace of the sample check allowed as a name, not an address.
- transfers-ui and schedules-ui unit tests: `certificate: null` in their account fixture.
- tests/api/staff/auth.test.ts: the first-sign-in test's exact `/staff/me` answer now includes `reviewsCheckDeposits: false`.
- architecture.md §6: the check deposit row name is plain again, so the permission test reads it.

**How the 5B spec meets the prompt (disclosed):**
- **No Stallion Crest routing number on the sample check:** the walkthrough checks the deposit page's text and the PNG files' bytes, but it can't read the text drawn inside the image. The drawing's routing number (the second fake one, never Stallion Crest's) is proven by the API and unit tests on the SVG. The watermark is checked by its red pixels in both halves of the front.
- **"At that day's rate":** the rate table has one rate, 3.50%, so the walkthrough's renewal shows 3.50%, read from the table on the renewal day (`certificateRules.rateOn`).
- **Notification times** are the real time, not the walkthrough clock (architecture.md §8: only money follows the clock), so the notice and other notifications show December 2026 times while the money is in 2028 and 2029.
- **The year's catch-up:** the jobs run day by day from t0 to F + 3, then at M − 45 (catching up the year: postings dated that day), M − 30, January 1, M − 1, M and M + 3. The hand-worked figures follow those runs.
- **The day's limit refusal** uses a second member (Hal: two $5,000.00 checks, then one cent more), refused on the page and by the API.
- **Two step-6 facts are checked on Eli's certificate and step 7 on Fay's,** both opened by API at t0 (the page's open flow is step 1).

## Design checks
- They ran on every page and state of every step, at phone (390×844) and desktop (1440×900). 320 px is checked inside the narrow steps (step 18 for 5B, member and staff pages).
- **prod-phone:** 367 page states (64 from 5B), 4,732 targets, 2,396 amounts.
- **prod-desktop:** 366 page states (64 from 5B), 4,746 targets, 2,395 amounts.
- **Every one:** axe 0, 0 targets under 48 px, 0 clipped amounts, 0 under the floating button, the footer line never covered, 0 behind the bottom navigation, 0 safeguard problems ("demo" and others) and 0 px sideways scroll.
- **Also checked in the 5B steps:** the emails (submitted is app only; approved, not accepted, matures soon, renewed, matured) end with the footer line and have no "demo"; the sample check files are PNG 1200×540 named `sample-check-front.png` and `sample-check-back.png`, nothing with "demo"; the served images have no EXIF, XMP or IPTC and no camera name; the staff pages show only masked names and Member numbers.
- No tablet checks: owner decision 2026-12-18.

## Seed and money snapshot (dev database)
- **Seed (`npm run seed`):** Member 1 and Member 2 already present, left unchanged ($5,000.00 checking and $10,000.00 savings each); no notifications moved; the 3 staff unchanged. The third, hand-made member was left alone. The seed adds no certificates or deposits.
- **Accounts went from 10 to 11:** the new internal account CHECK_CLEARING ($0.00), created by the ledger's own setup of internal accounts (`ensureInternalAccounts`) when the dev database was first opened by this phase's code. Members' accounts are unchanged.
- **Before** (2026-12-19, after the seed, before the final set): stallioncrestcu_dev: 4 journals, 8 ledger entries, 11 accounts, 0 holds, 0 transfers, 0 limit records, 0 linked accounts, 0 payees, 0 schedules, 0 schedule dates, 0 job runs, 2 cards, 0 interest accruals, 0 interest postings, 0 fee decisions. Members' accounts hold $30,000.00 in all, latest journal 6b215ba9a4e5445cff15d911, content fa3b9cb1679529e7.
- **After** both final sets: the same, content fa3b9cb1679529e7.
- The full test suite also took its own snapshots before and after: "Money snapshots match: the seeded money is untouched."
- No job ran on the dev database.

## Features
- **Now passing:** ACC-002, MOV-013 and STAFF-005 (each description met whole by tests and steps that passed).
- **70 of 85** pass (OPS-004 and MEM-010 are dropped). No entry was reworded or deleted; STAFF-005's phase field stays 6.

## Earlier walkthrough runs in this phase
**5B alone, prod-phone (10 runs, test-results/ only, not kept)**
- Failed or not run: 18, 15, 11, 9, 9, 7, 5, 3, 2, then 0.
- Real bugs, fixed as in the table above: the prefetch 400s, the photo field (axe and 46 px), the checkbox ring, the staff note's height, the stale history after closing, the support user's 403s, the needless claim 409, the double duplicate links and the duplicate back.
- Spec causes: words guessed wrong ("View the check deposit", the badge's number in the item's text), two elements matching (`alert`, `deposit-status`), a reload cutting off a navigation, the approved deposit sought in the queue, the year's notifications pushing the notice off the first page, the tab's history too short for three steps back, and a deposit a teller had opened being "in review".
**5B alone, prod-desktop:** 0 on the first run.
**First final set, on 0911a31** (`docs/qa/2026-12-19T20-09-00-596Z-phase-5b/`, kept as a record): 4 failed or not run, the 5A "report lost" step on both runs (the replacement read as the old last 4) and the step after it. Fixed by 3542510; 5A alone on prod-phone then 0; then the final set above.

## Skipped, partial or unproven
- **The routing number drawn on the sample check** is proven by the API and unit tests, not by the walkthrough (it can't read text in an image).
- **A renewal at a different rate is unproven:** the rate table has one rate, and no test adds a second one with a later start date. The renewal reads the rate of its day from the table (`certificateRules.rateOn`), and the unit test checks that lookup with the one rate only.
- **The staff "no permission" page** for a support user shows "Your role doesn't allow this." with a "Try again" button, the shared load-error pattern. Trying again can't help; Phase 6 may want a plain message there.
- **Real email:** real Resend sending is still unproven until Phase 7. The walkthrough reads the emails the app prints.
- **sharp on the host** is a Phase 7 item (task 1).
- **Interest on the dev database** isn't accrued, because no job runs there. ledger:verify notes the waiting days.
- **Still open from earlier phases:** the 1A 05:40 dev-phone timeout (no proven cause; it didn't come back), and a return into a frozen account being retried each run (Phase 6 decides).
