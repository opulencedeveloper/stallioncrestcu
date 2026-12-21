# Phase 7B report: account opening, linked accounts by number, check deposit without uploads

Date: 2026-12-21. Student project: no real money, banks or customers. Social Security numbers and full account numbers are left out of this file on purpose; the rule's own numbers are in architecture.md D93.

## Result
- **Walkthrough:** 478 of 478 steps (239 a run) on two runs with all twelve specs each; 0 failed, 0 not run, 0 console errors, 0 CSP violations.
- **Unit and API tests:** 3,441 of 3,441 pass (1,897 unit, 1,544 API).
- **Features now passing:** SAFE-006, MOV-013, MEM-001 and MEM-012: 84 of 87.
- **This is the second final set.** In the first, the desktop run never started (see "Earlier failed runs").

## Commits
- **Final commit:** the one that adds this report. The message that sends the report names it.
- **The walkthroughs ran on:** f65b10c.
- **The unit and API tests ran on:** 2677c9b, which is f65b10c plus this folder's results files; no code differs.
- Task 1: 633c071 (c), 495c43f (a), 1eb87f5 (b), 65ac865 (d). Design 9c39428. Feature wording 5480f35. Account opening 6696482 and adb2ca3. Linked accounts 551fcc8. Check deposit and copy 220a871. 7A button check 2dc88ec. Reset fix ddb0fe0. First set's record f65b10c. This set's results 2677c9b.

## What was built
- **Account opening:** five steps (about you, contact, work and membership, password, review), one request at the end, then the emailed code. The identity check, the membership, its accounts and its opening deposits are one transaction.
- **Your details:** `/security/details` shows what is on file. A member from before 7B sees "Finish your details" on Home, which blocks nothing.
- **Staff view:** the member page shows address, citizenship, employment, occupation, eligibility and the number's last 4.
- **Linked accounts:** by bank or routing number, type, account number twice, nickname and a review, at the five invented banks only.
- **Check deposit:** the server makes a check record and the page draws it, front and back, with a text version. No image, file or upload exists. Staff see the same drawing from the same record.
- **Jobs:** `unfinished-applications` and `unused-checks` are new; `check-images` is gone.

## Task 1
- **a) Public header:** one row at every width. The menu button shows below 1000 px and the four links from there on. Proven by the 7B header step at 840, 900, 999, 1000 and 1100 px.
- **b) Focus after a refusal:** a refused form moves focus to its first wrong field, and a refused sign-in, staff sign-in, code request or reset to its message, announced once. Proven by the 7A sign-in step.
- **c) Lint warning:** the unused variable in phase-6b.spec.ts is gone.
- **d) PROGRESS.md:** 7A's approval, the changed plan and the expected feature ids.

## Decisions (architecture.md §12, for review)
| Id | Subject | Owner | Mine |
|---|---|---|---|
| D93 | Which Social Security numbers are accepted | The rule, its messages and helper | One function with no switch; dashes only in the usual places |
| D94 | How the number is kept | Sealed value, last 4, keyed hash, separate keys, no way to read it back | Formats, key labels, binding to member and field |
| D95 | Five steps | Steps, fields, one request, values in memory only | Browser checks per step; a server refusal opens the step of its first field; "Neither" stops at step 1; no digits in occupation |
| D96 | Identity check, one membership per number | The rules, the same page for both, the reason only in the audit record | 422; reason codes; the whole application is deleted; "Start again" |
| D97 | Unfinished and declined applications | 7 days; declined deleted at once | The job; one audit record each with the id only; a code never sent counts from the last change |
| D98 | Members from before 7B | Seed, Home card, same rules | One form, only while details are missing; 10 tries an hour; "We can't accept these details online." |
| D99 | Who sees the details | The list; **the whole address for staff (your answer of 2026-12-21)** | A page of its own at `/security/details` |
| D100 | Linked accounts | Banks, routing numbers, answers, wording | The same number at the same bank is one account whatever its type; the hash includes the member |
| D101 | Check deposit | Record, drawing, one deposit per check, times and limits, removals | Two routes, none for a single check; unused checks offered again; one drawing component |
| D102 | Out-of-date wording | The texts and the test for them | What the test reads |

**Where the result differs from the prompt, or I read it differently:**
- **Removed addresses:** all are gone, but not all answer 404. `GET /check-deposits/images?side=front` answers 400 and `POST /check-deposits/images` answers 405, because the address now matches the one for a single deposit. `GET /check-deposits/images` without a query, `/check-deposits/sample`, and the member and staff image addresses answer 404.
- **"Finish your details" refusal** has its own sentence, because the opening sentence speaks of a membership this member already has.
- **An unverified application from before 7B** has no number, so it is declined like the others (`details_missing`).
- **The two account numbers** are compared in the browser only; the server gets one.
- **A rejected check** never expires: a deposit took it once, and its page still draws it.
- **A check is dated** the day it is made.
- **At 200% text** the bottom navigation's labels grow only as far as five labels fit on a phone.
- **Browser Back** moves between the sign-up steps.

## The number rule and its boundary tests
Accepted: three published specimen numbers, or a first digit 9 with 20 to 27 as the fourth and fifth digits and a last four other than 0000. Everything else is refused in the browser before it is sent, and again by the server. `src/utils/ssn.ts` has no argument, setting or variable that changes it.

tests/unit/members/ssn.test.ts covers: each specimen number and both its neighbours; pairs 19, 20, 21, 26, 27 and 28; exactly 8 accepted pairs of the 100; 0000; 000 and 666; every first group from 001 to 899 with several middles; shapes used for tax numbers; and texts that aren't 9 digits.

## How the number is sealed, hashed and keyed
- **Sealed:** AES-256-GCM with the field and member id as additional data, so a value opens for that member and field only.
- **Hashed:** HMAC-SHA-256, for one membership per number. The specimen numbers store no hash.
- **Keys:** four, derived from the existing encryption key by HKDF-SHA-256 with a fixed label each. No new variable. Changing that key makes every sealed number unreadable.
- **Old two-factor secrets** still open (tested).
- **Where it can still be seen, last 4 only:** the sign-up review, the member's details page, the staff member page, and the member and staff answers behind them. Nothing in `src` opens the full number, and a test fails if anything does.

## Leak test (tests/api/safeguards/leaks.test.ts)
- **Planted first:** numbers in `members`, `idempotencyrecords` (as a SHA-256), `email_outbox`, `audit_logs`, a log line and an answer. All were found.
- **Then the real search:** applying, failing the check, a number in use, refused numbers, numbers in the wrong field, stops halfway, details later, staff search, and linking, sending and renaming. It reads every collection, the captured logs, emails and answers, in plain, dashed, spaced, base64 and plainly hashed forms. **Result: nothing found.**

## Declined and number in use, compared
| | Fails the identity check | Number already in use |
|---|---|---|
| At sign-up | The usual success screen | The same |
| After the right code | 422, "We can't open your membership online with these details." | The same answer |
| Work done | Both rules, one lookup, one transaction | The same |
| Kept | Nothing of the application | Nothing |
| Reason, in the audit record only | `identity_check` | `number_in_use` |

"The same timing class" rests on both doing the same work. No timing was measured.

## Banks
| Bank | Routing number | Account ending in | Sending there | Bringing from there |
|---|---|---|---|---|
| Tarnwick Bank | 950000004 | 9083 | returned, no account found (R03) | works |
| Ferrowmere Bank | 940000006 | 1174 | works | returned, not enough money (R01) |
| Osterfell Bank | 970000002 | 5508 | returned, account closed (R02) | returned, account closed (R02) |
| Larkmoor Bank | 960000003 | any | works | works |
| Brindlecove Bank | 930000007 | any | works | works |

Every other number at the first three works. All five routing numbers start outside the valid ranges and fail the bank checksum (tested). Any other routing number is refused and never stored.

## Removed for check deposit
- The upload, image and sample routes for members and staff, the byte, size and pixel checks, the GridFS bucket, the image records, the image job, and their texts and audit words.
- The reject reasons for an unreadable image and for not being the app's check.
- **sharp** is out of package.json and unused by the app. Next.js 16.5.2 still installs 0.35.6 as its own optional dependency.

## Walkthrough
Folder: docs/qa/2026-12-21T13-24-44-904Z-phase-7b. Production build, full network speed, times in UTC.

| Run and spec | Start | End | Planned | Run | Passed | Failed | Not run | Console errors | CSP violations |
|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | 13:25:06 | 13:30:41 | 31 | 31 | 31 | 0 | 0 | 0 | 0 |
| prod-phone 1B | 13:30:43 | 13:34:38 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-phone 2 | 13:34:41 | 13:40:36 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-phone 3 | 13:40:39 | 13:43:23 | 22 | 22 | 22 | 0 | 0 | 0 | 0 |
| prod-phone 4A | 13:43:26 | 13:47:26 | 24 | 24 | 24 | 0 | 0 | 0 | 0 |
| prod-phone 4B | 13:47:29 | 13:51:31 | 23 | 23 | 23 | 0 | 0 | 0 | 0 |
| prod-phone 5A | 13:51:35 | 13:57:47 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-phone 5B | 13:57:50 | 14:06:07 | 19 | 19 | 19 | 0 | 0 | 0 | 0 |
| prod-phone 6A | 14:06:12 | 14:11:21 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-phone 6B | 14:11:27 | 14:19:32 | 20 | 20 | 20 | 0 | 0 | 0 | 0 |
| prod-phone 7A | 14:19:37 | 14:24:44 | 14 | 14 | 14 | 0 | 0 | 0 | 0 |
| prod-phone 7B | 14:24:47 | 14:30:26 | 16 | 16 | 16 | 0 | 0 | 0 | 0 |
| prod-desktop 1A | 13:25:06 | 13:31:43 | 31 | 31 | 31 | 0 | 0 | 0 | 0 |
| prod-desktop 1B | 13:31:44 | 13:36:09 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-desktop 2 | 13:36:12 | 13:42:07 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-desktop 3 | 13:42:10 | 13:44:55 | 22 | 22 | 22 | 0 | 0 | 0 | 0 |
| prod-desktop 4A | 13:44:58 | 13:48:58 | 24 | 24 | 24 | 0 | 0 | 0 | 0 |
| prod-desktop 4B | 13:49:00 | 13:53:00 | 23 | 23 | 23 | 0 | 0 | 0 | 0 |
| prod-desktop 5A | 13:53:02 | 13:59:25 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-desktop 5B | 13:59:28 | 14:09:06 | 19 | 19 | 19 | 0 | 0 | 0 | 0 |
| prod-desktop 6A | 14:09:10 | 14:14:06 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-desktop 6B | 14:14:09 | 14:21:58 | 20 | 20 | 20 | 0 | 0 | 0 | 0 |
| prod-desktop 7A | 14:22:02 | 14:26:49 | 14 | 14 | 14 | 0 | 0 | 0 | 0 |
| prod-desktop 7B | 14:26:59 | 14:32:25 | 16 | 16 | 16 | 0 | 0 | 0 | 0 |

- **Page coverage:** 58 page routes and the not-found and error pages, all checked at both sizes. `src/app/global-error.tsx` can't be reached from a browser.
- **ECONNRESET:** the line appeared once in each run, during the 1A step that sends writes from another origin. The step passed both times. The server prints it when the browser drops the refused request; it did not appear in 7A's final set.
- **Banned wording:** found in 0 of 1,227 checks.

| Design checks | States | Axe violations | Targets (under 48 px) | Amounts (clipped) | Floating buttons (covering) | Footer line covered | Behind bottom navigation | Safeguard problems | Sideways scroll |
|---|---|---|---|---|---|---|---|---|---|
| prod-phone | 614 | 0 | 8,557 (0) | 2,928 (0) | 64 (0) | 0 | 0 | 0 | 0 px |
| prod-desktop | 613 | 0 | 8,640 (0) | 2,928 (0) | 64 (0) | 0 | 0 | 0 | 0 px |

The safeguard check now also fails any page with a file input, a camera capture or a video.

**Found by the walkthroughs and fixed:** the member top bar was 14 px too wide on a phone at 200% text; bottom navigation labels didn't fit; phone and Member number were cut off on the staff member page at 320 px; City, State and ZIP were too narrow; a $0 check amount was sent instead of refused in the browser.

## Unit and API tests
- 3,441 pass, up from 3,247, in 145 files. They ran in three parts at once, each with its own test database. Type check and lint of the project's code are clean.
- **Removed, because uploads are gone:** uploads.test, photo-field.test, sample-downloads.test, duplicate-links.test.
- **New:** opening-checks, details, leaks, reset-walkthrough, ssn, identity-vault, application-form, linked-banks, drawing.
- **Changed because the product changed:**
  - Sign-up tests and fixtures: the new fields. "Rejects unknown fields" now sends `passport`, because the number is a real field.
  - Linked-account, record, step and schedule tests: typed numbers, and names like "Checking" instead of "Everyday Checking".
  - Check-deposit submit, review, jobs, verify and property tests, and the money-route test: a check instead of images. `ledger:verify` has new planted mistakes for checks.
  - Audit cases and coverage: the new actions, and typed numbers among the secrets searched for.
  - Seed, public-number and phone-error tests: the new texts and details.
- **Allowed list widened:** the staff answer list gained the fields the prompt names and the whole address (your answer). SAFE-008's lists did not change.

## Changed walkthrough steps
- **Every spec that signs up, links an account or deposits a check** uses the shared new helpers.
- **1A:** the empty form and wrong fields are checked step by step.
- **4A:** the button's name when sending the email fails; linking by number; the keyboard and 320 px steps follow the new form.
- **5B:** the sample step is now getting a check; image refusals are gone; the duplicate-photo warning is now "deposited before". **The image retention step is replaced** by one that shows a check in a deposit is still drawn almost a year later, and an unused one is gone the next day.
- **6A:** the refused sign-in is read from the focused message; linking uses the new form. **6B:** the shared deposit helper.
- **7A:** focus moves to the refused field or message. The full-width check on phones measures the row that Back and Continue fill together, from step 2 on.
- **Loosened:** only that 7A measurement, because Continue now shares its row.

## Changed wording
| Where | Before | After |
|---|---|---|
| Sign-up subtitle | Tell us about yourself, with an email address where you can receive your code. You'll get a Member number; we never ask for a Social Security number. | It takes a few minutes. Have your Social Security number ready, and an email address where you can receive your code. |
| Sign-up phone helper | For example, 212-555-0142. | Use a 555 number from 555-0100 to 555-0199. For example, 212-555-0142. |
| Sign-up phone error | Enter a valid phone number | The same sentence as the helper |
| Sign-up address label | Street address | Address line 1 |
| Landing, check deposit | Photograph your check, front and back. A staff member reviews it. | Get a check in the app and deposit it. A staff member reviews it. |
| Landing, what you need | Your name, date of birth, address and phone, and an email address where you can receive your code. You get a Member number; there is no Social Security number field. | Your name, date of birth, Social Security number, address, phone and work, and an email address where you can receive your code. You get a Member number when your membership opens. |
| Features, check deposit | Get a check to deposit, made out to you, then photograph its front and back. | Get a check made out to you, front and back, and deposit it in a few steps. |
| Help, what you need | …There is no Social Security number field: you get a Member number instead. | …Social Security number and citizenship; your address, a phone number and an email address…; your work, and how you're eligible to join. Afterwards only the last four digits of your Social Security number are shown. |
| Help, check deposit | Use the check the app gives you… Photos must be JPEG or PNG… | On the Deposit a check page, get a check for the amount you choose. It's made out to you and drawn on the page, front and back. Then choose checking or savings, type the amount shown on the check and submit… |
| Deposit page description | Deposit a check with two photos. | Get a check in the app and deposit it. |
| Deposit page | Deposit the check you get below. | Get a check made out to you, then deposit it to your checking or savings. |
| Deposit page, amounts | Amount on the check | Amount of the check (getting it); Amount shown on the check (depositing it) |
| Move money, check deposit | Upload photos of your check. Staff review it before the money is added. | Get a check in the app and deposit it. Staff review it before the money is added. |
| Check amount limit | The check can be up to $5,000.00 | A check can be up to $5,000.00 |
| Staff, deposited again | Possible duplicate. The same photo is in another deposit. | Deposited before. This check was deposited before and rejected on (date). |
| Staff, approving a different amount | The amount you read doesn't match the member's amount. Check it again, or reject… | The amount you read, the amount on the check and the member's amount have to be the same. Read it again, or reject… |
| Linking, none yet | Link an account at another bank first. You choose it from a list: no account number is asked for. | Link an account at another bank first. You need its routing number and account number. |
| Linking, intro | Choose a bank and one of its accounts. You choose from a list, so no account or routing number is needed. | Find your bank or type its routing number, then enter your account number there. |

**Removed with nothing in their place:** download the front or back, take a photo, choose a file, adding the photo, your photo of the front or back, file type, size and width refusals, "The images are deleted 30 days after the decision", and the audit words about check images. The texts of the new pages and fields are in src/resources/membership.ts, check-deposits.ts and external-transfers.ts.

## Ledger, dev database, secrets
- **ledger:verify, all OK:**
  - test: empty after the tests, in all three test databases.
  - Both walkthrough databases, the same in each: 174 accounts, 1,816 journals, 3,633 entries, 193 transfers, 14 check deposits, 7 certificates, 8 staff holds, 4 reversals, 7 disputes.
  - dev: 13 accounts, 4 journals, 8 entries. It notes that two savings accounts have 6 days waiting for the interest job, because no job was run on dev.
- **Seed on dev:** the two seeded members got the missing details, with an audit record each; staff unchanged; no money touched.
- **Dev money:** the snapshots before and after match (content bae512c8dae390a1, the same as in 7A): 13 accounts, $30,000.00 held by members, 0 linked accounts, 0 check deposits.
- **`npm run secrets:check`:** 224 commits scanned, no leaks, run before the commit that adds this report.

## Earlier failed runs
- **First final set, on 2dc88ec** (docs/qa/2026-12-21T12-20-30-619Z-phase-7b, kept): phone passed 239 of 239; **desktop did not run at all**. Its database still held 7A's linked accounts, and the reset built the new unique index before emptying the database, so it stopped. Fixed in ddb0fe0 with a test that failed first; the reset now also runs before the server starts. Both runs were then repeated in full.
- **Test suite on 2dc88ec:** 3,439 of 3,440 passed. The one failure was the page-coverage test, which needs a final set that has seen `/security/details`. It passes now.
- **Single-spec runs while building** failed several times and led to the fixes listed above.
- **One contaminated test run:** I ran single files on a database that another part was using. Those files were run again alone and passed.

## Not proven, or open for the owner
- The dev database still has the hand-made member without details. That member will see "Finish your details". Left alone, as you asked.
- The equal timing of the two refusals is not measured (above).
- Next.js's own 308 for repeated slashes, real email sending and the host itself are for 7D.
- The cause of the ECONNRESET line is my reading of the log, not proven.
- 7A's slow 1A desktop keyboard step took 174.4 s again. It passes; the cause is still unknown.
