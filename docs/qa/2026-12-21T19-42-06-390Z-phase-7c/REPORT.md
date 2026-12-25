# Phase 7C report: the name Tavren Holt and its logo, cash at the counter, a second Manager

Date: 2026-12-21. Student project: no real money, banks or customers. Email addresses, passwords and full account numbers are left out of this file on purpose.

## Result
- **Walkthrough:** 514 of 514 steps (257 a run), two runs with all thirteen specs each. 0 failed, 0 not run, 0 console errors, 0 CSP violations.
- **Design checks:** 1,387 checks with 0 problems (axe, 48 px targets, clipped amounts, FAB, footer line, bottom navigation, safeguards, sideways scroll). Banned wording was found in 0 of 1,387 checks.
- **Page coverage (D90):** 61 page routes and 2 special pages were checked at phone and desktop size, every one.
- **Unit and API tests:** 3,564 of 3,564 pass (1,963 unit, 1,601 API), in 149 files.
- **Features:** STAFF-010 passes, making 85 of 88. OPS-003 is Phase 7D. OPS-004 and MEM-010 stay dropped.
- **First final set:** this set passed the first time it ran, so there is no earlier final set.

## Commits
- **Final commit:** the one that adds this report. The message that sends the report names it.
- **The walkthroughs ran on:** a80e06f.
- **The unit and API tests ran on:** 55dda68. That is a80e06f plus this folder's results files; no code differs.
- **Commits by task:**
  - 7B approval: 2b86686
  - Name and logo: 68096b8
  - Cash design: cf47534
  - Cash server: 6aff503
  - Second Manager seed: 5cd2c53
  - Cash pages and the phase-7c walkthrough: 51e56df
  - STAFF-010 entry: a80e06f
  - Results: 55dda68

## What was built
- **The name:** Tavren Holt everywhere users look: pages, page titles, descriptions, emails, the authenticator issuer, the card face and the help text.
- **The logo:** the owner's mark. A navy T with a curved inner corner and a gold coin, with the word Tavren Holt beside it.
- **Cash at the counter:**
  - On a member's page, tellers and Managers see "Deposit cash" and "Withdraw cash".
  - The form offers the member's open checking or savings, the amount typed twice and an optional staff note. A withdrawal also needs "I've checked the member's ID."
  - The review says "Posts now.", "A Manager must approve this." or "A second Manager must approve this."
  - One press posts, or makes a request that waits.
  - The server works the money as ledger journals against TELLER_CASH. Every posting is one transaction with its audit record, notification and email.
- **The Cash page:** today's totals: cash in, cash out and the difference.
  - Tellers see their own totals and "Your requests".
  - Managers see everyone's totals, "Waiting for approval (n)" oldest first, and "All".
  - One request page shows the details, the effect on the account, the steps so far, approve and reject for a Manager who didn't ask, and cancel for the requester.
- **The staff navigation and home:** "Cash" after Reversals, and a Cash card on the staff home. Support sees neither.
- **A second Manager:** the seed makes one from SEED_ADMIN_2_EMAIL and SEED_ADMIN_2_PASSWORD.

## The rename
- **Source:** the name is typed only in `src/constants/brand.ts`. The browser reads it there. The server reads it through `config.app.name`, `config.app.shortName` and `config.mfa.issuer`, which read the same constant.
  - A unit test fails if any other file in `src` types the name.
  - A unit test also fails if anything users see says "Stallion", "crest" or "shield" (whole words, any case).
- **Copies typed elsewhere, on purpose:**
  - The drawing of the mark in `src/app/icon.svg`, `favicon.ico` and `apple-icon.png`. These are images, not the name.
  - The docs: README, CLAUDE.md, PROJECT_SPEC.md, architecture.md and design.md.
  - The walkthrough's expected text (`BRAND_NAME` in phase-7c.spec.ts).
  - Records written before the rename keep their words.
- **Internal names that keep the old name:** listed in architecture.md §2 with the reason for each. Nobody using the app sees them.
  - Database names, the Docker Compose project and its volume, and the npm package name.
  - The `sc_*` cookies and Web Lock names, the token issuer, and the `SC` account-number prefix.
  - The identity-vault key labels, the repository, and `stallioncrest` in the weak-password list.
- **Proof:** phase-7c step 1, on both runs.
  - Every kind of page shows Tavren Holt, and its title ends with it: public, sign-in, member, staff and not found.
  - The password reset email's subject is "Your Tavren Holt password reset code".
  - The drawn check never says the old name.

## The logo
- **Places:** every logo comes from `src/components/shared/Logo.tsx`.
  - The public header and footer.
  - The auth brand panel and strip, and the form-only auth pages.
  - The member navigation, the staff top bar, and the card face.
  - The browser icons: `favicon.ico` (16, 32, 48 px), `icon.svg` (navy, white when the browser asks for dark) and `apple-icon.png` (180 px, the white mark on navy).
- **Sizes looked at:** 16, 24, 28, 36 and 180 px, on white and on black.
  - At 16 px the bar, the stem and the coin stay apart, so the drawing is the same at every size. Nothing was thickened.
  - The mark-alone variant exists, but no page needs it, because the word fits wherever the old one did.
- **Proof:** phase-7c step 2, on both runs.
  - Every visible logo on 18 pages has the owner's path, navy or white, the gold coin, a 28 or 36 px mark and the name Tavren Holt. Both light and dark surfaces were seen.
  - `/icon.svg`, `/apple-icon.png` and `/favicon.ico` answer 200 with the right types, and the SVG holds the same path.
  - No shield or crest appears in any page source.
- **What changed:** the old shield mark is gone.

## Decisions (architecture.md §12, for review)
| Id | Subject | Owner set or proposed in the prompt | Mine |
|---|---|---|---|
| D103 | The name and logo | The name; "the credit union" becomes Tavren Holt; the drawing and colours | The name typed once and a test that guards it; the event and email client names renamed; clear space as padding; mark-alone offered but unused; nothing thickened |
| D104 | Who, and which accounts | Teller or Manager; $1,000.00 or more needs a Manager as the second person | The requester may be a Manager, and then another Manager approves; only open checking and savings (`account_not_allowed`) |
| D105 | TELLER_CASH and the journals | The account and the two journal types | Made at $0.00 by `ensureInternalAccounts`; the key `cash:<request id>`; the memos; no hold |
| D106 | Limits, threshold, day record | $0.01 to $10,000.00 each; $10,000.00 in and out per member per day; the threshold counts the day | `cash_days` with a conditional update (as D40); only postings count; the threshold is stored when the request is made; limits judged again at approval; a reversal doesn't give the day back |
| D107 | Requests | No money held; everything checked again at approval; the requester can cancel | The reject reasons; the revision check (409 `request_not_pending`); 403 `requester_cannot_approve`; 201, 202 and 200 |
| D108 | The form | The fields, the ID check, the note never shown to members | Only `amountCents` reaches the server; `idChecked` true for a withdrawal and refused for a deposit; a locked member can deposit but not withdraw; the quote route |
| D109 | What members see, reversals | A notification and email; history, statement and CSV words; no disputes | The `cash_requester` refusal and its wording; the notification sentences; disputes unchanged, with a test |
| D110 | The Cash page | The navigation item, the tabs, today's totals | The addresses; totals count postings by New York date and aren't netted against reversals; the `cash` and `approveCash` flags; a teller sees only their own requests (404 for another's) |
| D111 | The second Manager | The variables and every rule for them | The name "Avery Lindqvist", a public id, and `seed.staff.created` |

### Where my reading of the docs and the prompt differs, or fills a gap
- **Audit targets:**
  - `cash.listed`, and a refusal of the list, target the staff member who asked. I did this so the list of actions without a target (AUD-001) doesn't grow.
  - The §9.1 table was already in place; architecture.md §9 now says this.
- **Rate limits:** the design text said "`staffCash`, 30 per 15 minutes". What is built, and now written in §9:
  - per address: `staffCash`, 300 per 15 minutes
  - per staff member: `staffCashAccount`, 30 per 15 minutes
  - Because of the per-staff limit, the walkthrough's last group (inputs, keyboard, narrow) uses a second teller, Tamsin, rather than raising the limit.
- **"Light and dark" for the logo:** the app has no dark theme. I read it as the navy logo on light surfaces and the white logo on the dark bands, panels and card, plus the icon's `prefers-color-scheme` dark version.
- **"403 page" for support:** read as the existing staff no-permission page: an alert with a link to the staff home, as on Reversals.
- **Step 1's "email":** the password reset email. Step 3 also checks the cash email.
- **Step 11's lock:** done by support through the existing lock route.
- **design.md §16 wording:** "radio cards" and "a two-choice toggle" now read "radio buttons", because that is what was built.
- **The statement step runs every due job first.** Without it, the check drawn in step 1 stayed past its deletion date once the clock moved to October, and ledger:verify said so.

## E20 to E22 (tests/api/staff/cash.test.ts, field by field)
- **E20:** a teller deposits $500.00 to checking holding $1,000.00.
  - Answer 201.
  - Journal `cash_deposit`: TELLER_CASH debit 50000 (balance 50000), checking credit 50000 (balance 150000).
  - The request is `posted`, with `postedBeforeCents` 0 and `requiresSecondApprover` false.
  - `cash_days` holds 50000 deposited, 0 withdrawn, 1 posting.
  - The audit record is `cash.posted` and targets the cash request. The notification reads "$500.00 was deposited in cash to your checking ••••1234." The same key again gets the first answer.
- **E21:** a Manager's own $1,200.00 withdrawal from checking holding $3,000.00.
  - Answer 202. Nothing moves; the checking stays 300000.
  - The Manager's own approval gets 403 `requester_cannot_approve`. A teller's approval gets 403.
  - The second Manager's approval gets 200: checking debit 120000 (balance 180000), TELLER_CASH credit 120000 (balance −70000), `cash_days` 120000 withdrawn.
  - If the member had spent down to $1,000.00 first, approval gets 422 `insufficient_funds` naming $1,000.00, and the request stays pending.
- **E22:** two deposits to the same savings on one day.
  - $600.00 posts: savings 260000.
  - $500.00 waits: `postedBeforeCents` 60000, `requiresSecondApprover` true.
  - Approved, savings becomes 310000 and `cash_days` holds 110000 deposited over 2 postings.
  - A $500.00 withdrawal the same day posts at once.
  - Two $600.00 deposits at once: one posts and the other waits.

## Allowed lists (exact entries added; no other list widened)
- **D80's amount fields** (`tests/api/routes/staff-balance-fields.test.ts`): `"v1/staff/cash": ["amountCents"]`.
- **Money-route test's staff list** (`tests/api/routes/money-routes.test.ts`): `"v1/staff/cash"` and `"v1/staff/cash/[id]/approve"`.
- **Staff answer allowed fields** (`tests/api/staff/members.test.ts`):
  - **Tools:** `tools.cash`, `tools.approveCash`.
  - **A request** (`request.` and `requests.`): `id`, `status`, `direction`, `amountCents`, `member`, `member.id`, `member.name`, `account`, `account.id`, `account.type`, `account.masked`, `note`, `idChecked`, `requestedBy`, `requestedByRole`, `requestedAt`, `needsSecondApprover`, `postedBeforeCents`, `approvedBy`, `approvalNote`, `rejectedBy`, `rejectReason`, `rejectNote`, `decidedAt`, `reference`, `postedOn`, `canApprove`, `canCancel`, `isMine`.
  - **The list:** `count`, `waiting`, `today.depositedCents`, `today.withdrawnCents`, `today.differenceCents`, `today.scope`.
  - **One request:** `effect`, `effect.availableBeforeCents`, `effect.availableAfterCents`, `effect.accountStatus`.
  - **The quote:** `member.name`, `accounts.masked`, `limits`, `limits.perRequestCents`, `limits.perDayCents`, `limits.secondApproverFromCents`, `approver`.
  - A new block, "the cash answers", checks every field of every cash answer against this list.
- **Audit coverage table (§9.1):** seven cash rows. `tests/api/audit/cases/staff.ts` has a case for each.
- **SAFE-008:** the lists of files that may write balances are unchanged. Cash writes only through `ledgerService`.

## The second Manager seed (dev database)
- **First run:** "Staff second Manager: created (Avery Lindqvist), two-factor not set up yet".
- **Second run:** "Staff second Manager: already present, left unchanged".
- No value was printed or read by me.
- **Unit tests cover:**
  - neither variable set (skipped, both named)
  - only one set (stops)
  - the same email as another seeded account, in any case (stops)
  - no value in any message
  - both optional in config
  - made once with two-factor still to set up, a public id and one audit record; run again, nothing changes

## Walkthrough (docs/qa/2026-12-21T19-42-06-390Z-phase-7c)
Production build, full network speed, from reset databases, both runs side by side. Every count is read from the results files.

| Spec | Phone start–end (UTC) | Planned | Run | Passed | Failed | Not run | Console | CSP | Desktop start–end (UTC) | Planned | Run | Passed | Failed | Not run | Console | CSP |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1A | 19:42:47–19:48:32 | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 19:42:47–19:49:33 | 31 | 31 | 31 | 0 | 0 | 0 | 0 |
| 1B | 19:48:36–19:52:48 | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 19:49:36–19:54:06 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| 2 | 19:52:57–19:59:29 | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 19:54:15–20:00:32 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| 3 | 19:59:36–20:02:51 | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 20:00:40–20:03:57 | 22 | 22 | 22 | 0 | 0 | 0 | 0 |
| 4A | 20:02:56–20:09:09 | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 20:04:05–20:10:19 | 24 | 24 | 24 | 0 | 0 | 0 | 0 |
| 4B | 20:09:14–20:16:07 | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 20:10:26–20:17:24 | 23 | 23 | 23 | 0 | 0 | 0 | 0 |
| 5A | 20:16:17–20:28:02 | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 20:17:30–20:29:29 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| 5B | 20:28:11–20:43:13 | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 20:29:36–20:44:49 | 19 | 19 | 19 | 0 | 0 | 0 | 0 |
| 6A | 20:43:20–20:48:35 | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 20:44:56–20:50:02 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| 6B | 20:48:40–20:58:45 | 20 | 20 | 20 | 0 | 0 | 0 | 0 | 20:50:07–21:00:04 | 20 | 20 | 20 | 0 | 0 | 0 | 0 |
| 7A | 20:58:51–21:04:02 | 14 | 14 | 14 | 0 | 0 | 0 | 0 | 21:00:10–21:04:58 | 14 | 14 | 14 | 0 | 0 | 0 | 0 |
| 7B | 21:04:06–21:09:25 | 16 | 16 | 16 | 0 | 0 | 0 | 0 | 21:05:03–21:10:21 | 16 | 16 | 16 | 0 | 0 | 0 | 0 |
| 7C | 21:09:31–21:17:04 | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 21:10:26–21:17:56 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| **All** | | **257** | **257** | **257** | **0** | **0** | **0** | **0** | | **257** | **257** | **257** | **0** | **0** | **0** | **0** |

Every run ended with ledger:verify OK on its walkthrough database (`prod-phone.ledger-verify.json`, `prod-desktop.ledger-verify.json`): 196 accounts, 2,196 journals, 4,393 entries and 18 cash requests each.

## Unit and API tests
- **Totals:** 3,564 pass on 55dda68: 1,963 unit and 1,601 API, in 149 files. The dev money snapshot was the same before and after.
- **New:**
  - `tests/api/staff/cash.test.ts`: E20 to E22, the rules, the lists, the guards for every route, and the money snapshot covering cash.
  - `cash-concurrency.test.ts`: 5 races.
  - `cash-failures.test.ts`: a failure after each write.
  - `cash-verify.test.ts`: a clean ledger and 17 planted mistakes.
  - Seven audit cases.
  - Two permission rows.
  - The cash answers' allowed fields.
  - Seven seed tests.
- **The 14-month property sequence** now has cash both ways for its own member. In the fixed seed:
  - 42 posted at once and 35 withdrawn at once
  - 29 waited: 24 approved, 5 rejected
  - 3 refused as short
  - 32 reversed, and 33 reversals by the requester refused
  - TELLER_CASH equals the net, 2,140,709 cents
- **Routes covered by the guards:** success, an unknown field, a balance field, not signed in, a member's token, each role allowed and refused, CSRF, rate limit, a made-up id, the same key twice, and the same key with another body.
- **Races covered:**
  - two withdrawals that together exceed the balance
  - a withdrawal against the member's own transfer
  - two deposits that together cross $1,000.00
  - approve twice
  - approve against reject, and against cancel
  - approve after the member spent the money

## Changed tests and steps (none loosened, none removed)
- **`tests/api/ledger/verify.test.ts`:** 11 → 12 accounts, plus `cashRequests: 0` in the report. TELLER_CASH is a new internal account.
- **`tests/api/ledger/concurrency.test.ts`:** 49 → 50 accounts, for the same reason.
- **`tests/api/staff/auth.test.ts`:** `/staff/me`'s tools gain `cash: false` and `approveCash: false` for support.
- **`tests/api/staff/reversals.test.ts`:** the reversible types gain `cash_deposit` and `cash_withdrawal` (D109). The test's name says so.
- **`tests/unit/seed/seed.test.ts`:** the banned-words check now covers the second Manager's name too.
- **`tests/support/address-names.ts`:** `/staff/cash/<id>` is named `/staff/cash/[id]` in results files.
- **Walkthrough 1B:** the staff home's tool links may include `/staff/cash`.
- **Walkthrough 6B:** the teller's and the Manager's staff navigation lists include "Cash" after "Reversals".
- **Allowed lists:** extended as listed above, with nothing taken away.

## Bugs found and fixed (each found by a failing step or test first)
- **The totals failed axe:** a `dl` wrapped cards. Found by phase-7c on its first run. Now a list of three cards.
- **The Cash tabs were cut off at 200% text on a phone:** "Waiting for approval (3)" and "All". Found by the prod-phone phase-7c narrow step. On phones the tabs now share the row and their words wrap.
- **The cash form moved focus in a plain effect:** `tests/unit/form/focus.test.ts` failed. Both focus moves are now layout effects.

## Ledger, dev database, secrets
- **ledger:verify:** OK on the test database and on both walkthrough databases, after every run.
  - It was OK on dev too, with 14 accounts, 4 journals and 8 entries.
  - The two "waiting for interest-accrual" notes are expected: no job ran on dev.
- **Dev database, in the prompt's order:** the seed, the "before" snapshot, the final set, the full test suite, the "after" snapshot.
  - Before and after are the same: 4 journals, 8 entries, 14 accounts, members' money $30,000.00, content 91b0e35a8450d59c.
  - The content hash differs from 7B's bae512c8dae390a1 because the snapshot now includes `cash_requests` and `cash_days` and the new account.
  - The account count went from 13 to 14 (TELLER_CASH at $0.00). No cash journal is on dev.
  - The seed added only the second Manager. No job ran on dev, and the hand-made member was left alone.
- **`npm run secrets:check`:** 233 commits scanned, no leaks found. The pre-commit hook ran on every commit.
- **This folder:** only results files, the summary and this report. A scan for email addresses, local paths, cookie values, tokens, identity numbers and keys found nothing.

## Earlier failed runs (single-spec runs while building; none counted)
- **7c desktop:**
  - axe on the totals.
  - My spec read Home and Finn's balances from pages loaded before the change.
  - Two "Cancel" buttons matched one name.
  - The CSV writes debits as "-200.00".
  - The drawn check outlived its deletion date until the due jobs ran.
  - Tobin reached the per-staff cash limit of 30 in 15 minutes.
  - A teller can't open another teller's request (404, as designed).
- **7c phone:** the tabs at 200% text (fixed, as above).
- **Unit tests:** the focus rule (fixed, as above).
- **The first full suite on the cash server:** 5 failures, all from the intended changes listed above.
- Every run after the fixes passed. 1B and 6B passed as single specs on both runs.

## Not proven, or open for the owner
- **The Reversals page probably cuts off its tabs at 200% text on a phone**, like the Cash page did, since it uses the same scrollable tabs. 6B's narrow step checks only 320 px, and I didn't change Reversals (out of scope). Say if you want it fixed.
- **Free disk fell from 11 GB to 8.0 GB during the final set,** below the 10 GB start line, then came back to 10 GB. The set finished. Freeing space before 7D's runs would help.
- **The statement step takes about 5½ minutes,** because it runs every due job from the earlier specs' dates to October.
- **Still open from before:** the 1A 05:40 dev-phone timeout, the ECONNRESET line in 1A's other-origin step, the slow 1A desktop keyboard step, real Resend sending, and Next.js's 308 for repeated slashes. None showed in this set's results files; the server's own log isn't part of them.
