# Phase 4B report: bill pay, scheduled and recurring transfers

Date: 2026-12-18. Student project: no real money, banks or customers.

## Commits
- Final commit: the one that adds this report, PROGRESS.md and feature_list.json (named in the message that sends it).
- The walkthroughs ran on: 2f94e42 (the code is the same as 430a36e; 008d176 and 2f94e42 change only docs, the walkthrough runner, the Playwright config and a record in docs/qa/).
- The unit and API tests ran on: 430a36e.
- This phase's commits: 4e79211, 9d8670d, 024918c, 47c587a (task 1), cdf2331 (design), 8fe4efa (payees), 5661ceb (bill pay and schedules), c4c417f (continue note), 7d55907 (schedule timing and `?date=`), cdcebff (screens), 06bf941 (architecture note), a2fdadb (phase-4b walkthrough), 430a36e (a 4A step), 008d176 (owner decision: production build only), 2f94e42 (record of the stopped set).

## What was built
- **Payees at invented billers (D52):** chosen from a list by kind of bill, then biller, then account. Nobody types a name or number. Nickname, rename and remove are available, with up to 25 per member. Removing a payee is refused while a payment or an active schedule uses it, and the message names which. Every action is audited.
- **Bill pay (D53):** from checking only, through BILLPAY_CLEARING. A payment is pending with a hold, becomes processing at the 4:00 PM ET cut-off, and is posted ("Delivered by") the next business day. It can be returned one business day later. It can be cancelled until the cut-off moment, and cancelling gives back the day's limit. It fails if the account isn't open or the payee is gone at the cut-off. Limits: $5,000.00 a payment and $10,000.00 a New York day, apart from transfers with other banks.
- **Scheduled and recurring transfers (D54):** every kind can be once on a date, weekly, every 2 weeks, or monthly on day 1–28 or the last day. A schedule ends never, after 1–120 dates, or on a date. The new `schedules` job runs first in `due`, with the key `schedule:<id>:<date>`. A date that can't be made is skipped with a reason, an alert and an email. A member can change the amount, the next date and the end, skip the next date, or cancel. Up to 25 active schedules per member. Transfers to another bank and bill payments belong to the next business day when their date isn't one.
- **Screens:**
  - "Pay a bill" is the fourth choice.
  - "When" (Now, On a date, Repeating) is on every kind, with dates in plain words, for example "Every month on the last day, starting Sunday, February 28."
  - A payees page and an add-payee page.
  - A schedules list (Active, and Finished and cancelled) and a details page with the dates so far, links to their transfers, coming dates, Change, Skip next and Cancel.
  - The transfers page has a "Bill payments" filter, and "Made by a schedule" with a link on rows and details.
  - Account pages, statements, search and CSV show the payee's nickname or the biller's name. The ledger entry's description already carries it, so no screen change was needed there.
  - Loading, empty, error and not-found states; 320 px; nothing shown after sign-out.
- **Server additions this session:** a schedule's answer carries `timing` (business date, delivery and availability dates, and whether the next date isn't a business day) for its next transfer to another bank or bill payment. `GET /api/v1/transfers/external/schedule?date=` gives the same dates for a date being chosen. The screens never compute holidays.
- **New script:** `db:walkthrough-account-status`, used by the walkthrough only. It freezes or opens a member's account in the walkthrough database, never anywhere else, and changes only the status, never a balance. The failed-payment step uses it.

## Task 1 (the 4A follow-ups). Each fix has a test that failed first, committed earlier in this phase:
- **a) 4e79211:** the email limit of 90 a day is now counted by the UTC day, as Resend counts its 100. The tests "at most 90 a UTC day, also all at once, and again the next day" and "the first emails of a day, all at once, are all counted" are in tests/api/email/email.test.ts, with the boundaries 23:59:59 and 00:00:00 UTC.
- **b) 47c587a:** an email about a returned or failed transfer that couldn't be sent is tried again by the next job runs, at most 3 tries, and never after one went out. The Resend key belongs to the alert. Tests: "two runs at once write one alert and send one email" (external and billpay), plus the retry tests in the jobs and external suites.
- **c) 9d8670d:** the job route accepts a bearer that matches either JOBS_SECRET or CRON_SECRET, each compared in constant time. Test: "both set and different: either one gets in, nothing else does" (tests/api/jobs/jobs.test.ts). README: on Vercel, set CRON_SECRET.
- **d) 024918c:** no "demo" in any script, terminal message, README or .env.example the owner reads; a test checks this. The money snapshot now says "Money snapshots match: the seeded money is untouched."

## Code names that still contain "demo" (task 1d; kept because stored data uses them)
- `config.demo` with `demoIdAlphabet`, `demoIdGroups`, `demoIdGroupLength` and `oldDemoIdPrefix` ("DEMO-", the prefix of older Member numbers).
- The member field `demoId` (the Member number).
- The GL code `DEMO_FUNDING` (`GlCode.DemoFunding`), the funding account for opening deposits.
- `OLD_LAST_NAME = "Demo"` in scripts/seed-members.ts, which the seed uses to correct an old seeded last name.
- None of these is shown to users.

## Decisions
D52, D53 and D54 come from the owner's Phase 4B prompt; the details are in architecture.md §12 and wait for review. This session added one line to D54: the screens get business dates from the server (`timing`, `?date=`). Owner decision 2026-12-18 (during this phase): walkthroughs run on the production build only, phone and desktop. It is written into PROJECT_SPEC.md, architecture.md §10 and CLAUDE.md.

## Packages
No package changes.

## Unit and API tests (on 430a36e)
- 1,576 pass of 1,576 (82 files): 663 unit and 913 API. That is up from 1,328 at the end of 4A.
- The money snapshot is unchanged and ledger:verify is OK on the test and dev databases (below).

## Concurrency tests (all pass)

**Bill pay**
- billpay: the same key 20 times: one payment, one hold, and 20 answers that agree.
- billpay: 20 different keys with money for one: exactly one hold.
- billpay: a bill payment while a transfer to another bank takes the same money: one of them.
- billpay: cancelling at the moment of the cut-off job: exactly one of them wins.
- billpay: parallel payments over the day's limit: exactly two fit.
- billpay: removing the payee while paying it: either the payment and a refusal, or the removal and a 404.
- billpay: two job runs at once write one alert and send one email.

**Schedules**
- schedules: setting up with the same key 20 times: one schedule, and 20 answers that agree.
- schedules: three job runs at once, and the same schedule from all sides: each date once.
- schedules: change against the job on the same date: the date has one result, made once at most.
- schedules: skip against the job on the same date: the same.
- schedules: cancel against the job on the same date: the same.
- schedules: 20 schedules on one date, with money for one: one made, 19 skipped, never below zero.
- schedules: up to 25 active ones, also when 30 are sent at once.
- schedules: removing a payee while a schedule is set up with it: one of the two.
- schedules: two job runs at once write one alert and send one email for a skipped date.

**Payees**
- payees: up to 25 per member, also when they are added at once.
- payees: the same one 10 times at once: added once.

**Failure after each write (D33, D49)**
- Bill pay: submit, cancel, cut-off, settlement and return.
- Schedules: set up, change, skip, a date made, a date skipped, and cancel.
- Nothing is left behind, and the next run finishes each one.

**Random sequence**
- The property test with a fixed seed covers payees, bill payments, schedules, changes, skips and cancels. ledger:verify passes after each day, and the result matches a ledger kept by hand.

## Biller names checked (web search, each name in quotes with its kind of business)
- Kept, no real company of that name or close to it: Velmorra Electric, Tolvane Water (the nearest match is a French village, not a utility), Corvaline Mobile, Brackenlit Fiber, Ombrevale Card Services, Kestlemere Insurance, Wrenholt Court Apartments.
- Dropped as too close to real names:
  - Quillmarsh, Fenwold and Harrowmede (close to real companies);
  - Pellbrook (Pembridge Insurance);
  - Dunmarrow (Dunmaglass wind farm);
  - Gravelinne (Gravelines nuclear plant);
  - Thistlecombe ("Thistle" in several power company names).

## ledger:verify
- Test database (after all unit and API tests): `ledger:verify stallioncrestcu_test: OK (accounts 0, journals 0, entries 0, activeHolds 0, transfers 0, usageRecords 0, auditRecords 0)`
- Dev database: `ledger:verify stallioncrestcu_dev: OK (accounts 8, journals 4, entries 8, activeHolds 0, transfers 0, usageRecords 0, auditRecords 16)`
- Walkthrough database, after each run (a failed verify fails the run):
  - prod-phone: ledger:verify stallioncrestcu_walkthrough: OK (accounts 66, journals 234, entries 468, activeHolds 3, transfers 150, usageRecords 43, auditRecords 919)
  - prod-desktop: ledger:verify stallioncrestcu_walkthrough: OK (accounts 66, journals 234, entries 468, activeHolds 3, transfers 150, usageRecords 43, auditRecords 919)

## Walkthroughs: final set
Folder: `docs/qa/2026-12-18T20-25-08-980Z-phase-4b/`. Production build only, at full network speed, from a reset walkthrough database, on 2f94e42.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-18T20:25:28.304Z | 2026-12-18T20:29:45.340Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-18T20:29:47.947Z | 2026-12-18T20:34:07.958Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-phone 2 | production build | no throttling | 390×844 | 2026-12-18T20:34:11.728Z | 2026-12-18T20:40:08.717Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-phone 3 | production build | no throttling | 390×844 | 2026-12-18T20:40:12.676Z | 2026-12-18T20:42:59.129Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-phone 4A | production build | no throttling | 390×844 | 2026-12-18T20:43:02.896Z | 2026-12-18T20:47:14.364Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-phone 4B | production build | no throttling | 390×844 | 2026-12-18T20:47:18.075Z | 2026-12-18T20:51:43.755Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-18T20:51:52.100Z | 2026-12-18T20:56:39.442Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-18T20:56:41.928Z | 2026-12-18T21:00:37.775Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-desktop 2 | production build | no throttling | 1440×900 | 2026-12-18T21:00:41.452Z | 2026-12-18T21:06:39.116Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-desktop 3 | production build | no throttling | 1440×900 | 2026-12-18T21:06:42.897Z | 2026-12-18T21:09:28.836Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-desktop 4A | production build | no throttling | 1440×900 | 2026-12-18T21:09:31.915Z | 2026-12-18T21:13:42.498Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-desktop 4B | production build | no throttling | 1440×900 | 2026-12-18T21:13:46.221Z | 2026-12-18T21:18:11.740Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |

In all: 2 runs × 6 specs, 270 of 270 steps passed; 0 failed, 0 not run, 0 console errors, 0 CSP violations. Each run's 4xx answers the steps cause on purpose are listed in the folder's README.md.

## Changed, removed or loosened steps and tests
**Walkthrough steps (changed, none loosened)**
- phase-4a.spec.ts, "The job address without the secret…": the expected job list now starts with `schedules`, because D54 runs that job first in `due`.
- transfer-actions.ts:
  - `fillDetails` now sets "When" (Now unless a date or a repeat is given), choosing within each radio group.
  - `review` expects "Review your payment" or "Review your schedule" for those.
  - `MONEY_POST` also matches the bill pay address.
  - For the 1A–4A specs this changes nothing they check.
- support.ts: payee and schedule addresses are grouped by `[id]` in the expected-errors lists, and `/transfers/billpay` isn't taken for a reference.

**Tests changed in this session**
- schedules.test.ts: the E12 answer includes `timing: null`, a new field. The holiday bill-pay test now also checks `timing`.
- transfers-ui.test.ts: the request fixture gains `payment: null` and `repeat: null`, and the limits test includes bill pay.
- property.test.ts (schedules): an unused import was removed.

**Tests changed earlier in 4B (all because the product changed on purpose)**
- external/records.test.ts: `payee` and `schedule` are null, and `leftTodayCents` gains `billpay`.
- external/steps.test.ts: the indexes moved, because `schedules` runs first.
- ledger/concurrency.test.ts: 43 → 44 accounts.
- ledger/verify.test.ts: 5 → 6 (BILLPAY_CLEARING).
- jobs.test.ts and jobs-script.test.ts: the job list includes `schedules`.
- money-routes.test.ts: bill pay and the schedule routes are in the lists.
- money-snapshot.test.ts: the new counts.

**Not tested in the browser, by design**
- "Choose who to pay" cannot be shown: a payee is always chosen, the first one until another is. The server still refuses a missing payee, and an API test checks it.

## Design checks
- They ran on every page and state of every step, at phone (390×844) and desktop (1440×900); 320 px is checked inside the narrow step. Checked: axe, 48 px targets, clipped amounts, under the floating button, footer line covered, behind the bottom navigation, safeguards (including "demo") and sideways scroll.
- prod-phone: 263 page states, 3,393 targets and 1,852 amounts checked. prod-desktop: 262 page states, 3,407 targets and 1,851 amounts checked. 138 of the page states are from the 4B spec.
- Every one: axe 0, 0 targets under 48 px, 0 clipped amounts, 0 under the floating button, footer line never covered, 0 behind the bottom navigation, 0 safeguard problems, 0 px sideways scroll.
- No tablet checks: owner decision 2026-12-18.
- Emails in the 4B steps end with the footer line and contain no "demo"; the steps check this.

## Seed and money snapshot (dev database)
- Seed: `npm run seed` changed nothing. Member 1 and Member 2 each have $5,000.00 checking and $10,000.00 savings; the 3 staff are unchanged. The third, hand-made member was left alone.
- Before (2026-12-18T15:21Z): stallioncrestcu_dev: 4 journals, 8 ledger entries, 8 accounts, 0 holds, 0 transfers, 0 limit records, 0 linked accounts, 0 payees, 0 schedules, 0 schedule dates, 0 job runs, members' accounts hold $30,000.00 in all, latest journal 6b215ba9a4e5445cff15d911, content 58c5c9664ef1b3c9
- After all tests and walkthroughs (2026-12-18, after the final set): the same, content 58c5c9664ef1b3c9. They match.
- No job ran on the dev database.

## Features
- Now passing: MOV-008 (bill pay), MOV-010 (returns, now including bill payments), MOV-011 (scheduled transfers) and MOV-012 (recurring transfers).
- 59 of 85 pass. OPS-004 and MEM-010 are dropped. No entry was reworded or deleted.

## Earlier walkthrough runs in this phase
**Single 4B runs on dev-phone, while building (test-results/ only)**
- Eight runs before 4B passed fully. All failures were in the new spec's own expectations, not the app: dates are listed newest first; payee rows show the biller and the account on two lines; Sloane needed more money for two $5,000.00 payments; and the app's own wording for a returned payment's reason and for alerts.
- Run 4 broke because I started it before run 3 had ended: both used port 3100. I waited properly after that.
- Single runs used the dev server; the owner's decision that they use the production build came after them.

**Full dev-phone trial run (test-results/)**
- 134 of 135. The 4A job-route step needed `schedules` in its list (fixed in 430a36e).

**The five-run set on 430a36e**
- Folder `2026-12-18T19-00-32-700Z-phase-4b`, kept as a record.
- dev-phone and dev-desktop: 135 of 135 each, 0 console errors, 0 CSP violations, ledger:verify OK.
- Stopped during prod-phone after the owner's decision of 2026-12-18. The one step marked failed there is the one that was running when it was stopped ("Target page, context or browser has been closed").

## Skipped, partial or unproven
- **The step "a payment that fails at the cut-off"** makes it happen through the walkthrough's own script, which freezes the account in the walkthrough database: no page can freeze an account before Phase 6. The "payee gone" failure can't be made from a page either, because removing a payee with a payment to come is refused. It is covered by an API test ("failed: the payee is gone at the cut-off").
- **"Another member's payee is not found"** is checked through the API from the other member's browser (PUT and DELETE answer 404). No page shows a single payee.
- **Statement, search and CSV** were checked for Sloane's checking account and May's statement.
- **The walkthrough calendar** depends on the year of 4A's January holiday: the walkthrough runs through February to September of that year (2027 now). A year whose Memorial Day or Labor Day falls next to another holiday would need a look. None does in 2027 or 2028.
- **OPS-005 (Phase 7)** still says "phone, tablet and desktop". It isn't reworded, because entries are never reworded. With the owner's decision, the tablet check no longer runs. The owner may want to settle this.
- **The 1A 05:40 dev-phone timeout** still has no proven cause. It didn't come back.
