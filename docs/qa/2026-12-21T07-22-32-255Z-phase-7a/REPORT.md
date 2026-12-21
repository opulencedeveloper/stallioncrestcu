# Phase 7A report: public site and sign-in redesign, four public pages, the trailing-slash fix, "Manager", the accessibility pass

Date: 2026-12-21. Student project: no real money, banks or customers.

## Result
- **Walkthrough:** 446 of 446 steps (223 a run) on two runs with all eleven specs each; 0 failed, 0 not run, 0 console errors, 0 CSP violations.
- **Unit and API tests:** 3,247 of 3,247 pass (1,741 unit, 1,506 API).
- **Features now passing:** MEM-011 and OPS-005, with MEM-009 proven again: 83 of 86.
- **An earlier final set failed one step**, and the cause was a change made in this phase (see "Earlier failed runs").

## Commits
- **Final commit:** the one that adds this report. The message that sends the report names it.
- **The walkthroughs and the unit and API tests ran on:** f29be6b.
- Phase 6B approval and feature ids aa08e0f; trailing slash 35e14d4; Manager 1863947 and 74796c7; signed-in pictures script aa4f230; design 4883176; audit scan 4fffc2e; ordinary names for the seed's people c4c2d17; redesign, pages and wording da3a77c; Help labels and 200% text 0b9f546; staff bar and focus c2b31a7; side-by-side runs and route coverage 1973294; phase-7a spec and changed 1A steps 6e8478f; snackbar and focus d29c340; first final set kept as a record f29be6b.

## What was built
- **Public site:** black header with a drawer on phones, black footer, a new landing page in black and white bands, and four pages: `/accounts-and-rates`, `/features`, `/security-center` (`/security` is the member's own page) and `/help`.
- **Sign-in pages** (member and staff): black brand panel from 1200 px, a dark strip from 600 px, form only with the logo on phones; labels above 56 px fields, pill buttons. Behaviour unchanged.
- **Mockup:** our own components with fixed data in a phone drawn in CSS. It can't be focused, has a text alternative, and shows masked numbers only. No screenshots.
- **Motion (owner's addition):** hero, mockup, bands, pills, Help answers and the drawer. Transform and opacity only, once each, off with reduced motion, and nothing is hidden without JavaScript.
- **Where the public numbers come from:** `publicFacts()` (src/lib/server/public-site/facts.ts) reads them from the config's interest, certificate, fee, transfer, check-deposit, lockout, code and session settings. A unit test compares each with config and refuses a typed rate, amount or percentage in the copy.
- **Seed:** the two seeded members and three staff got ordinary names on dev, each with an audit record. No money changed.

## Task 1
- **a) Trailing slash (35e14d4):** src/proxy.ts sends one 308 with CSP, X-Robots-Tag and the other security headers, and never leaves our origin. Proven by tests/unit/proxy/trailing-slash.test.ts and 7A step 12. **Limit:** for repeated slashes (`//evil.example/`) Next.js answers first with its own 308. It stays on our origin but doesn't carry our headers, and it can't be turned off without a custom server.
- **b) "Manager":** the staff chip ("STAFF · Manager"), the staff home, the audit viewer's actors and staff filter, and the reversal texts. One function, `staffRoleLabel`.
- **c) Old landing copy** said interest wasn't calculated yet and certificates and cards were planned. Replaced.
- **d) Feature ids** are in PROGRESS.md.

## Decisions (architecture.md §12, for review)
| Id | Subject | Whose |
|---|---|---|
| D82 | Design language | Owner; the `PublicScope` wrapper is my choice |
| D83, D84 | Dark-band tokens, type scale and shapes | Mine (the prompt's proposals) |
| D85 | The four pages | Owner; addresses and `publicFacts()` mine |
| D86 | Mockup | Mine (the prompt's proposal) |
| D87 | Motion | Owner; the mockup plays twice (4.8 s) and then rests, because WCAG 2.2.2 asks for a pause control over 5 s |
| D88 | Trailing slash | Mine (the prompt's proposal) |
| D89 | Manager | Owner |
| D90 | Accessibility pass, route coverage, picture comparison | Mine |
| D91 | No test, simulation or "made up" wording | Owner; the phone field's texts and the test's exact exceptions mine |
| D92 | The two final runs go side by side, each with its own server, port and database | Mine; same steps, waits and checks |

**Where the result differs from the prompt:**
- Help has no "Is Stallion Crest a real bank?" question and no line about having no support line (D91, owner).
- The three landing questions show their answers; only Help's questions open and close.
- The two final runs went at the same time, not one after the other (D92).

## New tokens and contrast
`canvasDark` #000000, `surfaceElevatedDark` #16181A, `onDark` #FFFFFF, `onDarkMuted` #B4B9C2, `hairlineDark` #2E3135 (decoration only).

| Pair | Ratio |
|---|---|
| onDark on canvasDark / surfaceElevatedDark | 21.00 / 17.80 |
| onDarkMuted on canvasDark / surfaceElevatedDark | 10.66 / 9.04 |
| gold on canvasDark / surfaceElevatedDark; black on gold | 9.66 / 8.19; 9.66 |
| navy on white; white on navy | 11.27; 11.27 |
| black on the white pill | 21.00 |
| focus ring: white on black; secondary on white | 21.00; 6.41 |

## Walkthrough
Folder: docs/qa/2026-12-21T07-22-32-255Z-phase-7a. Production build, full network speed, times in UTC.

| Run and spec | Start | End | Planned | Run | Passed | Failed | Not run | Console errors | CSP violations |
|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | 07:22:49 | 07:28:18 | 31 | 31 | 31 | 0 | 0 | 0 | 0 |
| prod-phone 1B | 07:28:19 | 07:32:35 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-phone 2 | 07:32:38 | 07:38:33 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-phone 3 | 07:38:35 | 07:41:18 | 22 | 22 | 22 | 0 | 0 | 0 | 0 |
| prod-phone 4A | 07:41:21 | 07:45:13 | 24 | 24 | 24 | 0 | 0 | 0 | 0 |
| prod-phone 4B | 07:45:16 | 07:49:18 | 23 | 23 | 23 | 0 | 0 | 0 | 0 |
| prod-phone 5A | 07:49:21 | 07:55:26 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-phone 5B | 07:55:29 | 08:03:41 | 19 | 19 | 19 | 0 | 0 | 0 | 0 |
| prod-phone 6A | 08:03:43 | 08:07:05 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-phone 6B | 08:07:07 | 08:13:35 | 20 | 20 | 20 | 0 | 0 | 0 | 0 |
| prod-phone 7A | 08:13:37 | 08:18:31 | 14 | 14 | 14 | 0 | 0 | 0 | 0 |
| prod-desktop 1A | 07:22:49 | 07:29:18 | 31 | 31 | 31 | 0 | 0 | 0 | 0 |
| prod-desktop 1B | 07:29:19 | 07:33:36 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-desktop 2 | 07:33:39 | 07:39:33 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-desktop 3 | 07:39:36 | 07:42:18 | 22 | 22 | 22 | 0 | 0 | 0 | 0 |
| prod-desktop 4A | 07:42:20 | 07:46:13 | 24 | 24 | 24 | 0 | 0 | 0 | 0 |
| prod-desktop 4B | 07:46:16 | 07:50:15 | 23 | 23 | 23 | 0 | 0 | 0 | 0 |
| prod-desktop 5A | 07:50:17 | 07:56:26 | 17 | 17 | 17 | 0 | 0 | 0 | 0 |
| prod-desktop 5B | 07:56:30 | 08:04:51 | 19 | 19 | 19 | 0 | 0 | 0 | 0 |
| prod-desktop 6A | 08:04:54 | 08:08:14 | 18 | 18 | 18 | 0 | 0 | 0 | 0 |
| prod-desktop 6B | 08:08:16 | 08:14:50 | 20 | 20 | 20 | 0 | 0 | 0 | 0 |
| prod-desktop 7A | 08:14:53 | 08:19:21 | 14 | 14 | 14 | 0 | 0 | 0 | 0 |

- **ECONNRESET:** the line did not appear in either run's log.
- **Banned wording:** found in 0 of 1,035 checks.

| Design checks | States | Axe violations | Targets (under 48 px) | Amounts (clipped) | Floating buttons (covering) | Footer line covered | Behind bottom navigation | Safeguard problems | Sideways scroll |
|---|---|---|---|---|---|---|---|---|---|
| prod-phone | 518 | 0 | 6,934 (0) | 2,874 (0) | 61 (0) | 0 | 0 | 0 | 0 px |
| prod-desktop | 517 | 0 | 7,017 (0) | 2,874 (0) | 61 (0) | 0 | 0 | 0 | 0 px |

## Accessibility pass (OPS-005)
- **Route coverage:** 57 page routes and the not-found and error pages, all checked at phone and desktop. `src/app/global-error.tsx` can't be reached: it shows only when the root layout itself fails.
- **Sticky-bar look:** by keyboard through sign-up (18 stops), a transfer (6), a schedule (14), a check deposit (10), a staff hold (12) and a staff reversal (5), at 320×640 and 390×844. Final result: 0 problems. This look ran after the staff bar fix and before the snackbar fix; the 6A and 7A keyboard steps cover the code after both.
- **Found and fixed:**
  - Staff pages on a phone: after "Skip to main content", or going back with Shift+Tab, focus could sit under the top bar, which is 169 to 225 px high. The skip-link case also happened with the bar as it was before 7A.
  - Staff pages on a phone: a success message at the bottom could cover the focused button.
  - At 200% text size, the public header was wider than the window and some titles were cut.
- **Side effect:** between 840 and about 980 px wide the public header takes two rows.

## Signed-in pages before and after
Same database copy and fixed clock, 390×844 and 1440×900, taken again on the final code.

| Page | Desktop | Phone | Why |
|---|---|---|---|
| Member Home, Account history, Cards | 0 px | 0 px | |
| Security | 2,068 px | 0 px | "Last used" shows the real time of the sign-in |
| Move money | 2,882 px | height 3,720 → 3,660 | Check deposit wording (D91) |
| Staff home | 7,239 px | height 4,824 → 4,992 | "Manager" chip and role |
| Staff member view | 6,156 px | height 6,597 → 6,765 | "Manager" chip |

Phone pictures are at 3 pixels per CSS pixel. On phones the longer chip pushes "Sign out" to its own row, so the staff bar is 56 px taller. Pictures whose heights differ can't be compared pixel by pixel; those were compared by eye. Before using `npm run screens:signed-in -- shoot`, empty the walkthrough database (`npm run db:reset-walkthrough`): a first attempt after the final set showed 4 waiting check deposits left over from it, and was taken again.

## Unit and API tests
- 3,247 pass, up from 2,519. The unit tests ran on their own; the API tests ran in two halves at the same time, the second on a temporary test database that was dropped afterwards.
- **Changed because the product changed:** the seed test (new names), the contrast test (new pairs), the audit coverage test and its cases (seed corrections; a card's last 4 is no longer mistaken for a PIN), the check-deposit submit test (new refusal text). The brand, banned-words, public-numbers, public-copy, trailing-slash, role-label and route-coverage tests are new.

## Changed walkthrough steps
- **1A:** header, menu and footer links; landing buttons; the landing questions (always open now, so the "questions open" state is gone); the sign-up sentence, phone error and checkbox (D91); the keyboard walk now expects exactly 23 stops on desktop and 18 on phone instead of at least 12.
- **1B and 6B:** "Manager" instead of "Compliance admin".
- **5B:** the check's wording and file name, and no watermark (it was required before; owner).
- **Every spec:** design checks first scroll each band into view and wait for motion to end; a hidden keyboard stop now says where it was.
- **Loosened:** nothing apart from the changes above that follow the owner's decisions.

## Changed wording (D91, pages that existed before 7A)
The sign-in brand panel's lines were also rewritten, and the drawn check lost its watermark.

| File | Before | After |
|---|---|---|
| page.tsx | Open a membership with made-up details only. | Open a Stallion Crest membership online. |
| page.tsx | Deposit the sample check with two photos. | Deposit a check with two photos. |
| layout.tsx | Online banking with simulated accounts and no real money. | Online banking for Stallion Crest members. |
| SignUpForm.tsx | Use a fictional number from 555-0100 to 555-0199, e.g. 212-555-0142 | Enter a valid phone number |
| SignUpForm.tsx | Confirm that this is a student project and every detail is made up | Confirm that your details are correct |
| validator.ts | Use a fictional number from 555-0100 to 555-0199, e.g. 212-555-0142 | Enter a valid phone number |
| validator.ts | Confirm that this is a student project and every detail is made up | Confirm that your details are correct |
| service.ts | It isn't the Stallion Crest sample check | This check can't be accepted |
| check-deposits.ts | It isn't the Stallion Crest sample check | This check can't be accepted |
| validator.ts | "number.max": "The sample check can be up to $5,000.00" | "number.max": "The check can be up to $5,000.00" |
| auth.ts | Use made-up details only, apart from an email address that can receive your code. You'll get a Member number instead of giving a Social Security number. | Tell us about yourself, with an email address where you can receive your code. You'll get a Member number; we never ask for a Social Security number. |
| auth.ts | phoneHelp: "A fictional number from 555-0100 to 555-0199, e.g. 212-555-0142.", | phoneHelp: "For example, 212-555-0142.", |
| auth.ts | I understand this is a student project, every detail I enter apart from my email address is made up, and no real money is involved. | I confirm the details I've entered are correct. |
| check-deposits.ts | warning: "Never upload a real check. Use the sample check below.", | warning: "Deposit the check you get below.", |
| check-deposits.ts | sampleTitle: "Get a sample check", | sampleTitle: "Get a check to deposit", |
| check-deposits.ts | sampleAmount: "Amount on the sample check", | sampleAmount: "Amount on the check", |
| check-deposits.ts | Upload photos of the sample check. Staff review it before the money is added. | Upload photos of your check. Staff review it before the money is added. |
| external-transfers.ts | Your accounts at other banks, for moving money there and back. They are made up, like everything here. | Your accounts at other banks, for moving money there and back. |
| payees.ts | Who you pay bills to. The billers are made up, like everything here. | Who you pay bills to. |
| staff-members.ts | you can add a first name: Sample Av. | you can add a first name: Rivera Al. |
| sample.ts | Sample for mobile deposit | For mobile deposit |
| sample.ts | text-anchor="middle">SAMPLE SIGNATURE | text-anchor="middle">AUTHORIZED SIGNATURE |
| sample.ts | Sample back no. ${number} | Check no. ${number} |
| controller.ts | filename="sample-check-${side}.png" | filename="check-${side}.png" |

## Ledger, dev database, secrets
- **ledger:verify:** OK on test (empty after the tests), both walkthrough databases (154 accounts, 1,772 journals, 3,545 entries each) and dev (13 accounts, 4 journals, 8 entries). It also notes that dev savings have 6 days waiting for the interest job, because no job was run on dev.
- **Dev money:** the snapshots before and after match (content bae512c8dae390a1): 13 accounts, $30,000.00 held by members. The hash differs from Phase 6B's because the seed corrected the names on two cards.
- **`npm run secrets:check`:** 209 commits scanned, no leaks, run before the commit that adds this report.

## Earlier failed runs
- **First final set on 6e8478f** (docs/qa/2026-12-21T06-10-39-501Z-phase-7a, kept): 443 of 446 steps passed. The phone 6A keyboard step failed and the 2 after it did not run. With the staff bar fix in place, "Release" and "Place a hold" landed under the "Hold placed" message. Fixed in d29c340, then both runs were repeated in full.
- **API tests:** an earlier run on this phase's code had 5 failures in 4 files: 4 timeouts while the Mac was asleep on battery, and 1 caused by one of them. The four files passed on their own, and everything passed in the final run.
- **7A's own first single-spec runs** failed at 200% text size, which led to the fix above.

## Not proven, or open for the owner
- Users are no longer told why some things are refused: only phone numbers from 555-0100 to 555-0199, and only the app's own check. The sign-up checkbox no longer explains its purpose.
- Sign-up no longer asks for made-up details, while the rule (no real personal data) stays. Decide in 7B whether real visitors need another guard.
- Sign-in and sign-up errors are announced to screen readers but don't move focus; only the code step's error does. Unchanged behaviour, though 7A step 8 in the prompt says "announced and focused".
- One 1A desktop step (keyboard on the landing page) once took 174.6 s in a single-spec run. It passed, and the cause is unknown.
- One older lint warning remains in tests/walkthrough/phase-6b.spec.ts.
- Real email sending and image handling on the host are for 7B.
