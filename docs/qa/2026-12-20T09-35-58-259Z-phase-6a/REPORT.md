# Phase 6A report: staff member lookup, the read-only member view, holds, member locks and session revoke; secrets check

Date: 2026-12-20. Student project: no real money, banks or customers.

## Commits
- **Final commit:** the one that adds this report, PROGRESS.md and feature_list.json. The message that sends the report names it.
- **The walkthroughs and the unit and API tests ran on:** 460c151 (the final set, then the full suite).
- **This phase's commits:**
  - Approval of 5B, the Phase 6 split and the 6A feature ids (task 1 d, e): 8798ab1.
  - Task 1 a, renewal at a second rate: 3c8a562.
  - Task 1 b, the staff no-permission page: 2faad49.
  - Task 1 c, SEC-013: d00f9b3.
  - Design (D67 to D74, E17, E5's early release): 123a37a.
  - Server: b8abf26.
  - Screens: ba147a8.
  - Earlier tests changed on purpose: cac81e8.
  - Fixes found by the walkthrough: 7c430ae.
  - phase-6a walkthrough: 18f5a0e.
  - The 1B step changed on purpose: 460c151.

## What was built
- **Member search (D67, STAFF-002):**
  - `/staff/members` has one box. A Member number matches exactly. An email matches exactly, ignoring case. Anything else is a last-name prefix of at least 3 letters, optionally followed by a first-name prefix.
  - Shorter queries are refused in plain words under the field (400), so nobody can list every member.
  - Results come 20 at a time with a cursor and "Show more", sorted by last name. Each shows the full name, Member number, masked email, status in words and joined date.
  - Search has a rate limit per staff member. Each search is audited with the kind of query and the number of results, never the text.
- **The read-only member view (D68, STAFF-003):**
  - `/staff/members/[publicId]` uses a random public id, never the database id. It shows:
    - the profile;
    - two-step sign-in on or off, and the number of active sessions;
    - every account with its masked number, ledger and available balance;
    - holds by kind, with the staff reason, note and who placed the hold;
    - cards (last 4 and status only);
    - check deposits, scheduled transfers and payees.
  - Each account page has the member's own history component (search, filters, running balance) and printable statements in the member's layout.
  - Every staff read is audited once per page open (`staff.member.viewed` and the account, history and statement reads).
  - A test compares every field of every staff answer against an allowed list. No password hash, TOTP secret, recovery code, PIN hash, refresh token, session id or full account number appears.
  - Nothing on the page edits anything. The only controls are Place a hold, Release, Lock sign-in, Unlock sign-in and Sign out of all devices, and each is shown only to roles that hold it.
- **Staff holds and early release (D69, D70, STAFF-004):**
  - Staff holds go on a member's open checking or savings only: never a certificate or an internal account.
  - The amount ranges from $0.01 up to the available balance. It is checked again inside the account's own update, so a hold never takes available below zero.
  - Each hold has a reason from a fixed list, a note for staff only, and an optional until date at most 90 days ahead.
  - Placing a hold uses an Idempotency-Key (scope `staff:<id>`), CSRF, origin and a rate limit. The audit record and the notification are written in one transaction, and an email follows.
  - Release needs a reason, is safe twice and at the same time, and is audited.
  - `hold-release` ends staff holds on their until date (00:00 New York time).
  - Early release of check-deposit holds leaves the collection on its day. The member gets "Funds available early" in the app; per D70 there is no email for it or for "Hold released".
  - `ach_pending`, `billpay_pending` and incoming-transfer holds have no release control, and the API refuses them with `hold_not_releasable`.
  - The member's account page lists staff holds as "Held by Stallion Crest", with the reason in words and the until date. It never shows the note or who placed the hold.
  - ledger:verify checks staff holds (see below).
- **Member lock, unlock and session revoke (D71 to D73, STAFF-007):**
  - **Lock** (reason from a fixed list, staff note): in one transaction, status locked, every session revoked, pending MFA steps and an unconfirmed TOTP setup ended, any unused reset code ended, and the audit record written.
    - The member's next request is refused (401) and the page goes to sign-in.
    - An email says access is locked, with no reason and no note. A notification waits for the member's next sign-in.
  - **Sign-in for a locked member** gets the one generic message and the same timing (dummy hash). A password reset gets the generic reply, sends no code and never unlocks.
  - **While locked (D72):**
    - Every service that moves the member's money as sender rechecks inside its transaction (`member_locked`).
    - Schedule dates are skipped with `member_locked`, with an alert and an email.
    - Transfers with other banks already submitted continue. Incoming money still posts.
    - A member-to-member transfer to a locked member gets exactly the unknown-recipient answer.
    - Waiting check deposits can't be approved (`member_not_active`).
    - Interest, fees and maturities run as usual.
  - **Unlock** needs a reason, is audited and sends an email. It restores no session and no code.
  - **No-op answers:** locking a locked member or unlocking an active one answers "Nothing changed", audited once.
  - **Sign out of all devices:** needs a reason, is audited, and sends an email and a notification ("Signed out of all devices by Stallion Crest"). It is safe twice and at the same time.
  - Staff can't lock or revoke staff, and no staff route changes a member's password, email, phone, name, TOTP or Member number.
- **Screens (design.md §7):**
  - The staff navigation and home tool cards follow the role's tools from `/staff/me`. Support sees Home and Members. Teller and compliance admin also see Check deposits.
  - Confirm dialogs use design.md's exact sentences, with one Idempotency-Key per action that is kept after a lost answer.
  - Every staff page has loading, empty, error and not-found states.

## Task 1
- **a) Renewal at a different rate (3c8a562):** a test adds a second rate with a later start date, in the test only and never in config. A certificate renewing after that date takes the new rate and APY for its new term. The first term's accruals stay at its locked rate and the new term's are at the new one. The 30-day notice names the rate of its own day, and ledger:verify accepts it. **It passed on the existing code;** no fix was needed.
- **b) Staff no-permission page (2faad49):** a page the role may not open now offers a way back to the staff console home and no "Try again". Any other load failure keeps its retry. The unit test came first (tests/unit/staff/load-error.test.ts). The words of the 403 are the server's: "Your role doesn't allow this.".
- **c) SEC-013 (d00f9b3):**
  - `npm run secrets:check` runs `gitleaks git --redact --no-banner .` over the committed history only.
  - `.githooks/pre-commit` runs `gitleaks git --pre-commit --staged --redact`. It refuses a commit on a finding, or when gitleaks is missing.
  - `init.sh` sets `core.hooksPath .githooks` in the local config and says so.
  - `.env.example` has every variable with an empty value.
  - `tests/unit/safeguards/secrets.test.ts` checks that:
    - env is read only in `src/lib/server/config`, plus the three framework values allowed;
    - no tracked file holds a connection string with credentials;
    - `.env.example` lists every variable config reads, with empty values;
    - git check-ignore covers `.env`, `.env.local` and `.env.*` but not `.env.example`;
    - the hook refuses a planted finding in a throwaway repository.
  - The test never opens `.env.local`. No `.gitleaks.toml` allow list was needed.
  - Every commit of this phase went through the hook; none used `--no-verify`.
  - **`npm run secrets:check` at the end of the phase:** 174 commits scanned, about 11.77 MB, **no leaks found**.
- **d) AUD-001** stays false on purpose. PROGRESS.md says it is expected in 6B, with the coverage check described there. Every 6A staff action and refusal is audited (see Audit).
- **e) PROGRESS.md** names the ids. 6A: STAFF-002, STAFF-003, STAFF-004, STAFF-007, SEC-013 (75 of 85). 6B: STAFF-006, STAFF-008, STAFF-009, DISP-001, DISP-002, AUD-001 (81 of 85).
- **The Phase 6 split** is a dated note in PROJECT_SPEC.md and in architecture.md **§11 (Phase plan)**. The prompt said §13, but §11 is where the 4A/4B and 5A/5B splits are, and §13 holds the owner questions. Please say if you want it moved.

## Decisions (architecture.md §12, waiting for review)
- **D67** Member search.
- **D68** The staff view of a member, and the audit of staff reads (member and hold public ids, allowed answer fields).
- **D69** Staff holds.
- **D70** Releasing holds, early release of check-deposit holds, and the until date.
- **D71** Member lock and unlock.
- **D72** What a lock does to money in motion.
- **D73** Revoking a member's sessions.
- **D74** No staff tool in 6A or 6B freezes or closes a member account. This closes the "Open for Phase 6" note in §8; D50 and D54 stay as they are.
- **Worked examples:** E17 (the next free number) and E5 extended with an early release.

**Decided during this session, without asking (each is small; please say if you'd rather have it otherwise):**
- **Members get a random `publicId`.** New members get it at sign-up. Seeded members get it from `npm run seed`, which reports "staff id issued", moves no money and adds no holds or locks. Walkthrough members get it from their own script. Holds also have a public id.
- **Holds placed by the system in older tests** (ledger, accounts and property tests, the seed and walkthrough scripts) are now placed by a staff member, because ledger:verify now refuses a staff hold without `placedBy`.
- **The staff 403 alert** shows the server's words ("Your role doesn't allow this."), so the 5B step that checks them is unchanged.

## Packages
None added. gitleaks stays a tool on the Mac (8.30.1), not an npm package.

## Unit and API tests (on 460c151)
- **2,142 of 2,142 pass** (124 files): 923 unit and 1,219 API. That is up from 2,016 at the end of 5B.
- Each new route is tested for:
  - success;
  - an unknown field;
  - not signed in;
  - a member token;
  - each staff role, allowed and refused;
  - CSRF and origin;
  - another member's data;
  - a made-up public id;
  - the rate limit.
- Every field of every staff answer is checked against its allowed list.
- The dev money snapshot was the same before and after the suite, and ledger:verify is OK on the test and dev databases.
- **Earlier in the phase:** a full run had 6 failures in 5 files. All six were tests that 6A changed on purpose (D72's `member_locked`, the race hook, the unique `publicId` in copied records). They were changed in cac81e8 and their files rerun (108 tests passed).

## Concurrency tests (all pass; 4 rounds each where it races)
**Staff holds**
- Two holds at once against one available balance: exactly one is placed.
- A hold at the same time as an own transfer, a bill payment or a transfer to another bank, for the same money: exactly one goes through, available is 0 and never below, and ledger:verify is OK.
- Release twice at once, and release against `hold-release` on the until date: exactly one release.
- An early release against the check-deposit hold's own release date: exactly one.

**Locks and sign-outs**
- Lock twice gives one lock and one "Nothing changed". Lock against unlock: each changes at most once, and the final state matches.
- A lock against a member-to-member transfer, and against an own transfer: the transfer either stands (ordered before the lock) or is refused, never half way. The member ends locked with no live session.
- Lock against a schedule run: the date is made before the lock, or skipped with `member_locked`, once.
- Lock against a refresh and a new sign-in: afterwards no session of the member is live.
- Lock against a password reset: still locked, no live session, and the code ended or used before the lock.
- Revoke twice at once: every session ended once, one email and one notification.

**A failure after each write (D33):** placing a hold, release, until-date release, lock, unlock and revoke. Each is stopped after each of its writes in turn (accounts, holds, members, audit_logs, notifications, idempotency_keys). Sessions end with one updateMany, which the counter can't stop part way; the writes after it undo it with the rest. Nothing is left behind, and the next try or run finishes it.

**Random sequence:** the fixed-seed property test over 14 months now also places staff holds, releases them (by staff, by the until date, and check-deposit holds early) and locks and unlocks members. ledger:verify runs after each day; no member account and no available balance goes below zero.

**Older ones** (ledger, transfers, cards, interest, fees, certificates, check deposits) still pass.

## E17 and E5 (API tests, field by field)
**E17** (tests/api/staff/e17.test.ts): checking $1,000.00, savings $500.00.
- A teller holds $300.00 on checking (`account_review`, a staff note, no until date). The hold has reason `staff`, its `staffReason`, `placedBy` the teller and `availableAtPlacingCents` 100000. Checking holdsCents is 30000, available 70000, and the ledger balance is unchanged.
- $800.00 to savings is refused: "You have $700.00 available in this account. Nothing moved." Nothing is stored and the refusal is audited. $700.00 then goes through.
- A hold of $0.01 more is refused ("Only $0.00 is available to hold") and audited.
- Release with reason `resolved`: `endedBy` is the teller, available 30000, audit `hold.released`, notification "Hold released". A second release answers 409 `hold_not_active`, is audited and changes nothing.
- With an until date of 2027-03-10: `hold-release` on 2027-03-09 leaves the hold. From 00:00 New York time on 2027-03-10 it releases it (`endedBy` the job), with an audit record and a notification.
- ledger:verify passes after each step.

**E5, early release** (tests/api/check-deposits/e5.test.ts):
- The deposit is approved Tuesday 2027-03-09 at 2:00 PM. A teller releases both holds early at 3:00 PM, each with an audit record and a "Funds available early" notification (app only).
- `hold-release` then finds nothing to release.
- The collection still happens on 2027-03-11.

## ledger:verify
**Test database:**
```
ledger:verify stallioncrestcu_test: OK (accounts 0, journals 0, entries 0, activeHolds 0, transfers 0, usageRecords 0, auditRecords 0, cards 0, moneyNotifications 0, certificates 0, checkDeposits 0, staffHolds 0)
```

**Dev database:**
```
ledger:verify stallioncrestcu_dev: OK (accounts 11, journals 4, entries 8, activeHolds 0, transfers 0, usageRecords 0, auditRecords 20, cards 2, moneyNotifications 0, certificates 0, checkDeposits 0, staffHolds 0)
```

**Walkthrough database,** after each run (a failed verify fails the run):
- prod-phone:
  ```
  ledger:verify stallioncrestcu_walkthrough: OK (accounts 121, journals 1503, entries 3006, activeHolds 2, transfers 162, usageRecords 58, auditRecords 3783, cards 58, moneyNotifications 1232, certificates 6, checkDeposits 8, staffHolds 8)
  ```
- prod-desktop: the same.

**New staff-hold checks** (each mistake planted in tests/api/staff/verify.test.ts and caught):
- no `hold.placed` record;
- a hold not on a member's checking or savings;
- released, but not by staff or `hold-release`;
- no `hold.released` record;
- still active after its until date once the job has run;
- a check-deposit hold released by the job before its date;
- a hold that took available below zero at its placing;
- an early release without its `hold.released_early` record;
- a transfer hold released by staff.

## Walkthroughs: final set
- **Folder:** `docs/qa/2026-12-20T09-35-58-259Z-phase-6a/`.
- **Conditions:** production build only, full network speed, a reset walkthrough database, commit 460c151.
- **Before it ran:** the owner was asked to keep the Mac plugged in with the lid open.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-20T09:36:19.759Z | 2026-12-20T09:40:33.176Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-20T09:40:35.425Z | 2026-12-20T09:44:39.199Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-phone 2 | production build | no throttling | 390×844 | 2026-12-20T09:44:43.033Z | 2026-12-20T09:50:44.200Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-phone 3 | production build | no throttling | 390×844 | 2026-12-20T09:50:48.184Z | 2026-12-20T09:53:38.306Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-phone 4A | production build | no throttling | 390×844 | 2026-12-20T09:53:41.893Z | 2026-12-20T09:58:03.572Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-phone 4B | production build | no throttling | 390×844 | 2026-12-20T09:58:07.516Z | 2026-12-20T10:02:39.788Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-phone 5A | production build | no throttling | 390×844 | 2026-12-20T10:02:43.761Z | 2026-12-20T10:09:52.964Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-phone 5B | production build | no throttling | 390×844 | 2026-12-20T10:09:57.005Z | 2026-12-20T10:18:51.772Z | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 82 |
| prod-phone 6A | production build | no throttling | 390×844 | 2026-12-20T10:18:54.151Z | 2026-12-20T10:22:32.588Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 69 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-20T10:22:43.514Z | 2026-12-20T10:27:29.801Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-20T10:27:32.341Z | 2026-12-20T10:31:38.792Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-desktop 2 | production build | no throttling | 1440×900 | 2026-12-20T10:31:42.794Z | 2026-12-20T10:37:43.432Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-desktop 3 | production build | no throttling | 1440×900 | 2026-12-20T10:37:47.490Z | 2026-12-20T10:40:36.989Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-desktop 4A | production build | no throttling | 1440×900 | 2026-12-20T10:40:40.942Z | 2026-12-20T10:44:59.657Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-desktop 4B | production build | no throttling | 1440×900 | 2026-12-20T10:45:03.605Z | 2026-12-20T10:49:37.413Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-desktop 5A | production build | no throttling | 1440×900 | 2026-12-20T10:49:41.319Z | 2026-12-20T10:56:52.680Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-desktop 5B | production build | no throttling | 1440×900 | 2026-12-20T10:56:56.815Z | 2026-12-20T11:05:52.990Z | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 82 |
| prod-desktop 6A | production build | no throttling | 1440×900 | 2026-12-20T11:05:55.318Z | 2026-12-20T11:09:32.545Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 69 |

**In all:** 2 runs × 9 specs, **378 of 378 steps passed**, with 0 failed, 0 not run, 0 console errors and 0 CSP violations. Each run's expected 4xx answers are listed in README.md, as before. The set took 1 hour 34 minutes.

**The 6A steps:**
1. Support signs in and sees only Home and Members.
2. Search by Member number, by email in capitals and by a last-name prefix with a first name. A 2-letter query is refused in words, and no results says so.
3. The member page and the account page, with nothing to edit.
4. A lock: the member's other tab goes to sign-in, sign-in gets the generic message, the email has no reason, and paying the locked member gets the unknown-recipient answer.
5. A password reset while locked: no code is sent, and the member stays locked.
6. A schedule date skipped with `member_locked`, while money from another bank still posts.
7. Unlock: the member signs in, gets the email, and sees the notifications.
8. Sign out of all devices: both tabs go to sign-in.
9. A teller sees Members and Check deposits, with no lock or sign-out controls, and the lock API refuses.
10. A hold is placed through the confirm dialog, and a double press places one. The member sees the hold, its notification and email, and a refused transfer that names the amount available.
11. A hold over available is refused, and a certificate has no hold control and the API refuses one.
12. Release: a double press releases once.
13. Early release of a check deposit's holds, with the collection on its day.
14. A transfer-to-another-bank hold has no release control and gets `hold_not_releasable`.
15. The until date is released by the job.
16. Keyboard only.
17. 320 px with the longest name and $99,999,999.99.
18. After sign-out nothing shows, a member can't open staff pages or routes, and a made-up id is not found.

## Fixes found by the walkthroughs
The failing walkthrough step was the failing test for each fix (there is no DOM test setup for these).

| Commit | Fix | Test |
|---|---|---|
| 7c430ae | The member search showed nothing for a 2-letter query: the page handled 422, the server answers 400. The refusal now shows under the field | 6A step 2 |
| 7c430ae | After a field refusal on Place a hold (over available), focus went back to Review; it now goes to the refused field once the dialog has closed | 6A step 11 |
| 7c430ae | On a phone, Tab into the hold note left the bottom of its frame under the footer line. Chromium scrolls only the cursor line of a multi-line field into view, so the note now scrolls its whole frame into view on focus | 6A step 16 (keyboard), prod-phone |

## Changed, removed or loosened steps and tests
**Walkthrough steps:**
- **1B, "Staff: first sign-in forces two-factor setup … staff home shows the right role" (460c151):**
  - It checked that the staff home's main area has **no links**. Since 6A the home page has the role's tool cards (design.md §7, as the prompt asks).
  - It now checks that the only links in main are the tool cards, and that each goes to `/staff/members` or `/staff/check-deposits`.
  - This is changed, not loosened: any other link in main still fails.
  - It failed on both runs of the first final set (see below).
- No other step of the older specs was changed, removed or loosened.

**Harness changes (none loosens a check):**
- `scripts/walkthrough.ts`: "6a" is added to the specs and made the default phase.
- `tests/walkthrough/support.ts`: staff member ids and hold ids in paths are grouped as `[id]`, and `/holds/new` stays as it is.

**Tests changed on purpose in 6A:**
- **cac81e8:**
  - tests/api/billpay/limits.test.ts and tests/api/external/limits.test.ts: a locked member's refusal is now `member_locked` (D72).
  - tests/api/transfers/internal.test.ts:
    - The same refusal change.
    - The race test now hooks `memberService.findById`, which the in-transaction check reads since D72. It hooked `findActiveById` and so no longer raced.
    - A closed member is `member_not_active`.
  - tests/api/external/verify.test.ts and tests/unit/seed/seed.test.ts: the hold and member copies they plant drop the unique `publicId` (D68).
- **b8abf26:**
  - accounts, ledger posting, concurrency, property and verify tests: staff holds are placed by a staff member, because ledger:verify now requires `placedBy`.
  - money-routes.test: the two hold routes are listed.
  - tests/api/staff/auth.test.ts: `/staff/me` answers `tools`.
- **ba147a8:** tests/unit/staff/load-error.test.ts uses a different message for the non-403 case, since the 403 alert now shows the server's words.

## Design checks
- They ran on every page and state of every step, at phone (390×844) and desktop (1440×900). 320 px is checked inside the narrow steps (step 17 for 6A: staff home, search, member page, account page, place a hold, the member's hold view).
- **prod-phone:** 403 page states (36 from 6A), 5,082 targets, 2,516 amounts.
- **prod-desktop:** 402 page states (36 from 6A), 5,096 targets, 2,515 amounts.
- **Every one:** axe 0, 0 targets under 48 px, 0 clipped amounts, 0 under the floating button, the footer line never covered, 0 behind the bottom navigation, 0 safeguard problems ("demo" and others) and 0 px sideways scroll.
- **Also checked in the 6A steps:**
  - The emails (hold placed, locked, unlocked, signed out of all devices, schedule date skipped) end with the footer line and contain no "demo".
  - The lock email has no reason and no note.
  - The member never sees the staff note.
  - The staff pages show masked email and account numbers, and cards by last 4 only.
- No tablet checks: owner decision 2026-12-18.

## Seed and money snapshot (dev database)
- **Seed (`npm run seed`, 2026-12-20, after the final set and before the suite):**
  - Member 1 and Member 2 were already present. Their profiles were unchanged; each got its staff id (`publicId`, D68). Their money is unchanged: $5,000.00 checking and $10,000.00 savings each.
  - No notifications were moved, and the 3 staff were unchanged.
  - The seed adds no holds and no locks. The third, hand-made member was left alone.
- **Before** (after the seed, taken by the suite's runner):
  - stallioncrestcu_dev: 4 journals, 8 ledger entries, 11 accounts, 0 holds, 0 transfers, 0 limit records, 0 linked accounts, 0 payees, 0 schedules, 0 schedule dates, 0 job runs, 2 cards, 0 interest accruals, 0 interest postings, 0 fee decisions.
  - Members' accounts hold $30,000.00 in all. Latest journal 6b215ba9a4e5445cff15d911, content **fa3b9cb1679529e7**.
- **After** the suite: the same, content **fa3b9cb1679529e7**. "Money snapshots match: the seeded money is untouched."
- **The order, plainly:** this time the final walkthrough set ran before the seed and the before snapshot, not between them. The walkthroughs use their own database, never dev. The content hash fa3b9cb1679529e7 is also the one recorded at the end of 5B. So the dev money is unchanged from the end of 5B through every test and walkthrough run of 6A.
- No job ran on the dev database.

## Audit
- Every 6A action and refusal leaves an audit record with actor, role, ip, user agent, requestId, sessionId, target and reason code. That covers:
  - searches, member and account reads;
  - holds placed, released (by staff or the job) and released early;
  - lock, unlock and their no-ops, and session revokes;
  - refusals for a missing permission, the wrong state, over available or an invalid field.
- No note text appears in member-visible data, and no secret appears anywhere. Requests over the rate limit are not audited (D45).
- The hash chain holds (ledger:verify).

## Features
- **Now passing:** STAFF-002, STAFF-003, STAFF-004, STAFF-007 and SEC-013, each description met whole by tests and steps that passed. SEC-013's phase field stays 0, and the others stay 6.
- **75 of 85** pass. AUD-001 and STAFF-009 stay false until 6B.
- No entry was reworded or deleted.

## Earlier walkthrough runs in this phase
**6A alone (test-results/ only, not kept):**
1. Desktop, 3 failed: the search refusal (400 against 422), focus after the over-available refusal, and the 320 px search (the spec searched a name with spaces; it now searches "Van").
2. Desktop, 3 failed, all spec causes: the Back check, waiting for a "Funds available early" email that D70 says doesn't exist, and a "Sign out" button name not matched exactly.
3. Desktop, 1 failed: the spec signed Bowen in again after his redirect.
4. Phone and desktop: desktop 18 of 18. Phone failed the keyboard step (the hold note's frame under the footer line), so 2 steps did not run.
5. Phone, 3 failed or not run each time over three runs, while the fix was found:
   - `scroll-margin` on the textarea did nothing.
   - Moving the field's padding onto the textarea did nothing; the change was reverted.
   - The cause: Chromium scrolls only the cursor line into view.
6. Phone, after the fix: 0.

**First final set, on 18f5a0e** (`docs/qa/2026-12-20T07-57-37-624Z-phase-6a/`, kept as a record):
- 8 failed or not run: on each run, the 1B staff home step (the tool cards are links; see Changed steps) and the 3 steps after it.
- Every other spec passed on both runs, and ledger:verify was OK.
- The step was changed in 460c151. 1B alone on prod-phone then passed 17 of 17, and the final set above followed.

## Skipped, partial or unproven
- **The Phase 6 split note** is in architecture.md §11 (Phase plan), not §13 (see Task 1).
- **Dev database order:** the seed and the before snapshot came after the final walkthrough set, not before it (see Seed). The content hash matches the end of 5B, so nothing changed.
- **Real email:** real Resend sending is still unproven until Phase 7. The walkthrough reads the emails the app prints.
- **sharp on the host** is a Phase 7 item.
- **Still open from earlier phases:**
  - The 1A 05:40 dev-phone timeout has no proven cause. It didn't come back; no page-load wait failed in this phase.
  - A return into a frozen account is retried each run. It stays as it is under D74.
