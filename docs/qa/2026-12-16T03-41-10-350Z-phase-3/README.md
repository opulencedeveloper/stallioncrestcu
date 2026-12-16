# Phase 3 walkthrough, 2026-12-16T03-41-10-350Z

Counted from the results files in this folder (one per run and spec). Steps that did not run count as failed. The tablet run is the design pass; it runs every step too.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev-phone 1A | dev server | no throttling | 390×844 | 2026-12-16T03:41:19.590Z | 2026-12-16T03:46:07.828Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 63 |
| dev-phone 1B | dev server | no throttling | 390×844 | 2026-12-16T03:46:10.212Z | 2026-12-16T03:51:04.354Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| dev-phone 2 | dev server | no throttling | 390×844 | 2026-12-16T03:51:08.194Z | 2026-12-16T03:58:14.006Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 80 |
| dev-phone 3 | dev server | no throttling | 390×844 | 2026-12-16T03:58:17.684Z | 2026-12-16T04:01:36.272Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 29 |
| dev-desktop 1A | dev server | no throttling | 1440×900 | 2026-12-16T04:01:43.575Z | 2026-12-16T04:07:11.680Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 63 |
| dev-desktop 1B | dev server | no throttling | 1440×900 | 2026-12-16T04:07:13.675Z | 2026-12-16T04:12:02.143Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| dev-desktop 2 | dev server | no throttling | 1440×900 | 2026-12-16T04:12:06.012Z | 2026-12-16T04:18:44.744Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 80 |
| dev-desktop 3 | dev server | no throttling | 1440×900 | 2026-12-16T04:18:48.056Z | 2026-12-16T04:22:07.351Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 29 |
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-16T04:22:29.129Z | 2026-12-16T04:26:58.650Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 63 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-16T04:27:00.860Z | 2026-12-16T04:31:11.014Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| prod-phone 2 | production build | no throttling | 390×844 | 2026-12-16T04:31:14.815Z | 2026-12-16T04:37:16.747Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 80 |
| prod-phone 3 | production build | no throttling | 390×844 | 2026-12-16T04:37:20.962Z | 2026-12-16T04:40:06.045Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 29 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-16T04:40:13.112Z | 2026-12-16T04:45:16.593Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 63 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-16T04:45:18.965Z | 2026-12-16T04:49:40.759Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| prod-desktop 2 | production build | no throttling | 1440×900 | 2026-12-16T04:49:44.502Z | 2026-12-16T04:55:45.224Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 80 |
| prod-desktop 3 | production build | no throttling | 1440×900 | 2026-12-16T04:55:49.221Z | 2026-12-16T04:58:34.780Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 29 |
| prod-tablet 1A | production build | no throttling | 820×1180 | 2026-12-16T04:58:42.425Z | 2026-12-16T05:03:28.648Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 63 |
| prod-tablet 1B | production build | no throttling | 820×1180 | 2026-12-16T05:03:31.137Z | 2026-12-16T05:07:41.685Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| prod-tablet 2 | production build | no throttling | 820×1180 | 2026-12-16T05:07:45.529Z | 2026-12-16T05:13:47.844Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 80 |
| prod-tablet 3 | production build | no throttling | 820×1180 | 2026-12-16T05:13:51.123Z | 2026-12-16T05:16:36.417Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 29 |

## ledger:verify after each run

- dev-phone: ledger:verify stallioncrestcu_walkthrough: OK (accounts 35, journals 128, entries 256, activeHolds 1, transfers 92, usageRecords 4, auditRecords 472)
- dev-desktop: ledger:verify stallioncrestcu_walkthrough: OK (accounts 35, journals 128, entries 256, activeHolds 1, transfers 92, usageRecords 4, auditRecords 472)
- prod-phone: ledger:verify stallioncrestcu_walkthrough: OK (accounts 35, journals 128, entries 256, activeHolds 1, transfers 92, usageRecords 4, auditRecords 472)
- prod-desktop: ledger:verify stallioncrestcu_walkthrough: OK (accounts 35, journals 128, entries 256, activeHolds 1, transfers 92, usageRecords 4, auditRecords 472)
- prod-tablet: ledger:verify stallioncrestcu_walkthrough: OK (accounts 35, journals 128, entries 256, activeHolds 1, transfers 92, usageRecords 4, auditRecords 472)

## Steps of phase 1A

| Step | dev-phone | dev-desktop | prod-phone | prod-desktop | prod-tablet |
|---|---|---|---|---|---|
| Landing page: footer line, no "demo", no regulator terms, noindex | passed | passed | passed | passed | passed |
| Every page: noindex, security headers, a fresh CSP nonce per load, footer line in view and uncovered, no "demo", no regulator terms | passed | passed | passed | passed | passed |
| Header links open real pages and Back returns | passed | passed | passed | passed | passed |
| Mobile menu links open real pages and Back returns (desktop: no menu button, every link is in the header) | passed | passed | passed | passed | passed |
| Footer links open real pages and Back returns | passed | passed | passed | passed | passed |
| Landing page buttons and questions work, and the footer line has nothing to dismiss or follow | passed | passed | passed | passed | passed |
| Links between the sign-in and sign-up pages and the logo work | passed | passed | passed | passed | passed |
| Unknown URLs and the removed about and inbox addresses show the styled not-found page | passed | passed | passed | passed | passed |
| Sign-up: the empty form shows an error on every required field and sends nothing | passed | passed | passed | passed | passed |
| Sign-up: bad email, non-fictional phone, under-18 date, short password and unchecked terms each show their own error and send nothing | passed | passed | passed | passed | passed |
| Sign up with valid fake data | passed | passed | passed | passed | passed |
| Read the code in the Inbox | passed | passed | passed | passed | passed |
| Verify: a wrong code shows the generic message | passed | passed | passed | passed | passed |
| Verify: resend is disabled with a countdown, then sends a new code to the Inbox | passed | passed | passed | passed | passed |
| Verify with the new code and land on member home (greeting, Member number, checking $1,000.00 and savings $2,000.00) | passed | passed | passed | passed | passed |
| Signed in: the sign-in and sign-up pages redirect to member home | passed | passed | passed | passed | passed |
| Sign out | passed | passed | passed | passed | passed |
| Signed-out member home goes to sign-in with redirectTo, and signing in returns to the original page | passed | passed | passed | passed | passed |
| A redirectTo of //evil.example or https://evil.example lands on member home | passed | passed | passed | passed | passed |
| A wrong password and an unknown email show exactly the same message | passed | passed | passed | passed | passed |
| Sign up again with a verified email: same success screen, and the Inbox shows a notice with no code | passed | passed | passed | passed | passed |
| An unverified member who signs in is sent to verify, with a new code in this browser's Inbox | passed | passed | passed | passed | passed |
| Access token gone, page reloaded: the silent refresh keeps the session | passed | passed | passed | passed | passed |
| Two tabs reloading at once without an access token both stay signed in | passed | passed | passed | passed | passed |
| Two members in two browsers: neither sees the other's messages, name or Member number | passed | passed | passed | passed | passed |
| A member's copied access cookie shows nothing of theirs after they sign out | passed | passed | passed | passed | passed |
| CSRF: a write without the CSRF header is refused (403) with the friendly message | passed | passed | passed | passed | passed |
| CSRF: writes from another origin (a second local port) are refused and change nothing | passed | passed | passed | passed | passed |
| Keyboard only: skip link, then sign in with Tab and Enter, focus always visible | passed | passed | passed | passed | passed |
| Keyboard only: every stop on the landing page shows its focus | passed | passed | passed | passed | passed |
| Repeated sign-in attempts hit the rate limit and show the Too many attempts message | passed | passed | passed | passed | passed |

## Steps of phase 1B

| Step | dev-phone | dev-desktop | prod-phone | prod-desktop | prod-tablet |
|---|---|---|---|---|---|
| Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works | passed | passed | passed | passed | passed |
| The same reset request from a second, unknown browser shows the same page and nothing in its Inbox | passed | passed | passed | passed | passed |
| A wrong reset code shows the generic message | passed | passed | passed | passed | passed |
| Turn two-factor on with the key from the page, save the recovery codes, sign out | passed | passed | passed | passed | passed |
| Sign in with a code: a wrong code shows an error, pasting a code works | passed | passed | passed | passed | passed |
| Sign in with a recovery code; the same one fails the second time | passed | passed | passed | passed | passed |
| redirectTo survives the code step, and an outside address still lands on member home | passed | passed | passed | passed | passed |
| After a reset, sign-in still asks for the two-factor code | passed | passed | passed | passed | passed |
| Keyboard only: through /mfa and the Security page, focus always visible | passed | passed | passed | passed | passed |
| New recovery codes replace the old ones; turn two-factor off and sign in without a code | passed | passed | passed | passed | passed |
| A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in | passed | passed | passed | passed | passed |
| End one session from the list; ending this device's own signs out | passed | passed | passed | passed | passed |
| 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account | passed | passed | passed | passed | passed |
| Staff: first sign-in forces two-factor setup, /staff before setup is refused, then staff home shows the right role, for all three roles | passed | passed | passed | passed | passed |
| Staff sign out, then sign in with a code; a wrong password shows the generic message | passed | passed | passed | passed | passed |
| A member opening /staff and staff opening /dashboard are sent to the right sign-in page | passed | passed | passed | passed | passed |
| Member and staff signed in at once in one browser: signing one out leaves the other signed in | passed | passed | passed | passed | passed |

## Steps of phase 2

| Step | dev-phone | dev-desktop | prod-phone | prod-desktop | prod-tablet |
|---|---|---|---|---|---|
| A new sign-up lands on home with $1,000.00 checking and $2,000.00 savings | passed | passed | passed | passed | passed |
| Both opening deposits show in the history as "Opening deposit", and the balances match | passed | passed | passed | passed | passed |
| Account page: available and current balance, masked number, and the hold note on the account with a hold | passed | passed | passed | passed | passed |
| Page to the last row: every row once, with the right running balance | passed | passed | passed | passed | passed |
| Each filter alone, two together, no results, clear; filters survive a reload and Back | passed | passed | passed | passed | passed |
| Wrong filters: an error on the field, and a plain message for a broken address | passed | passed | passed | passed | passed |
| Hide balances hides every amount on home, with the right label, and stores nothing | passed | passed | passed | passed | passed |
| Export CSV: every row of the file matches the page, with and without filters | passed | passed | passed | passed | passed |
| Statements: the list, every statement's totals add up, and each opens with the last one's closing balance | passed | passed | passed | passed | passed |
| The print layout as a PDF: every row, headings and the footer line on every page, no navigation, nothing cut off | passed | passed | passed | passed | passed |
| Loading, error and not-found states, and the error page, all with the footer line | passed | passed | passed | passed | passed |
| A second member at the first one's account, statement and CSV addresses gets the not-found page and no data | passed | passed | passed | passed | passed |
| Signed out, the same addresses go to sign-in and return afterwards; after signing out, Back shows nothing | passed | passed | passed | passed | passed |
| Signing out while the page still loads goes to plain sign-in | passed | passed | passed | passed | passed |
| 320 px wide with $99,999,999.99: no amount is cut off on any page | passed | passed | passed | passed | passed |
| Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets | passed | passed | passed | passed | passed |
| Takeover, "sign out other devices": the same two ways back in are closed | passed | passed | passed | passed | passed |
| Keyboard only: filters, history and statement, focus always visible | passed | passed | passed | passed | passed |

## Steps of phase 3

| Step | dev-phone | dev-desktop | prod-phone | prod-desktop | prod-tablet |
|---|---|---|---|---|---|
| Checking to savings: details, review, done; both balances and both histories right without a reload | passed | passed | passed | passed | passed |
| Savings back to checking | passed | passed | passed | passed | passed |
| Form errors: empty, zero, more than two decimals, same account, over the limit; nothing is sent | passed | passed | passed | passed | passed |
| More than is available with a hold: refused with the available amount; after the release it goes through | passed | passed | passed | passed | passed |
| To another member by email: masked name, review, done; the other member sees the money, "From" and the note | passed | passed | passed | passed | passed |
| To another member by Member number | passed | passed | passed | passed | passed |
| Unknown email, unverified member and malformed number look the same; own email gets its own message | passed | passed | passed | passed | passed |
| First transfer to someone new: over $500.00 refused, $500.00 goes through, then a larger one | passed | passed | passed | passed | passed |
| The daily limit: the message names what is left, and nothing moves | passed | passed | passed | passed | passed |
| Double click on submit: one transfer | passed | passed | passed | passed | passed |
| The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once | passed | passed | passed | passed | passed |
| The access token expires on the review step: submit still works, once | passed | passed | passed | passed | passed |
| Back, reload, and Back from the done page never send again | passed | passed | passed | passed | passed |
| Overdraft protection: off refused, on takes the missing amount from savings, both histories show it, off again | passed | passed | passed | passed | passed |
| Overdraft protection with too little in savings: nothing moves | passed | passed | passed | passed | passed |
| Filters, search and CSV show the new types and each side's own text | passed | passed | passed | passed | passed |
| Neither member's pages or API answers hold the other's email, Member number, account or balance | passed | passed | passed | passed | passed |
| Signed out, the Move money address goes to sign-in and returns afterwards; nothing shows after sign-out | passed | passed | passed | passed | passed |
| Phase 1B follow-up: a stolen-password browser that had signed out is forgotten | passed | passed | passed | passed | passed |
| Keyboard only: both kinds of transfer and the overdraft switch, focus always visible | passed | passed | passed | passed | passed |
| 320 px wide with the largest amounts: nothing is cut off in the whole flow | passed | passed | passed | passed | passed |
| Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit | passed | passed | passed | passed | passed |

## Design and safeguard checks per page

| Run | Page | State | axe violations | Targets checked | Under 48 px | Amounts checked | Clipped | FABs checked | Under FAB | Footer line covered | Behind bottom navigation | Safeguard problems | Sideways scroll |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev-phone 1A | / | default | 0 | 13 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /inbox | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-up | default | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /verify-email | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /inbox | loading | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | / | menu open | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | / | anchor | 0 | 13 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | / | questions open | 0 | 13 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /no-such-page | default | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-up | form errors | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /verify-email | code sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /inbox | with a message | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /verify-email | wrong code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /dashboard | default | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /dashboard | loading | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /inbox | existing membership notice | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-in | too many attempts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /forgot-password | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /forgot-password | form error | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /forgot-password | request sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /inbox | with a reset code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /reset-password | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /reset-password | form errors | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /sign-in | after a reset | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /reset-password | wrong code | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | two-factor off, no alerts | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | wrong password | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | QR code and key | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | setup, wrong code | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | recovery codes | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | two-factor on | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | empty | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | wrong code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | used recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | turn off, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | loading | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | two sessions, one alert | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | sessions can't be loaded | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | lock and password alerts | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/sign-in | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/setup-mfa | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/setup-mfa | QR code and key | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/setup-mfa | recovery codes | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff | loading | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/sign-in | failed sign-in | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /dashboard | new member | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements | no statements yet | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /dashboard | with history and a hold | 0 | 14 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts | default | 0 | 14 | 0 | 5 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | with a hold | 0 | 16 | 0 | 103 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | default | 0 | 17 | 0 | 102 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | every row | 0 | 16 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | filters open | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | no transactions match | 0 | 24 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | filter errors | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | broken filter in the address | 0 | 17 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /dashboard | balances hidden | 0 | 14 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements | default | 0 | 16 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | default | 0 | 12 | 0 | 56 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | many rows | 0 | 12 | 0 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | no activity | 0 | 12 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts | loading | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /dashboard | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | can't be loaded | 0 | 16 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /dashboard | no accounts yet | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/b/c/d | not found | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts | error page | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /dashboard | 320 px, largest amounts | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts | 320 px, largest amounts | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id] | 320 px, largest amounts | 0 | 23 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements | 320 px, largest amounts | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 2 | /accounts/[id]/statements/[period] | 320 px, largest amounts | 0 | 12 | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /dashboard | with the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /accounts/[id] | after a transfer, overdraft protection off | 0 | 16 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /accounts | with the Move money button | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | own details with errors | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | member details | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | member details with errors | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | refused by the server | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | member review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | member done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | member not found | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | over the daily limit | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | result not known | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | details, last result not known | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /accounts/[id] | overdraft protection on | 0 | 16 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | review with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | done with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | done, amount from savings changed | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /accounts/[id] | transfers to members | 0 | 25 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /accounts/[id] | transfers from a member | 0 | 25 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /security | only this session | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /security | other browsers forgotten | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /dashboard | 320 px, largest amounts and the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | 320 px, own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | 320 px, own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | 320 px, own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | 320 px, member review, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | 320 px, member done, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | 320 px, choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /accounts/[id] | 320 px, after a transfer | 0 | 16 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 3 | /move-money | no accounts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | / | default | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /inbox | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-up | default | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /verify-email | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /inbox | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | / | anchor | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | / | questions open | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /no-such-page | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-up | form errors | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /verify-email | code sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /inbox | with a message | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /verify-email | wrong code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /dashboard | default | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /dashboard | loading | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /inbox | existing membership notice | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-in | too many attempts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /forgot-password | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /forgot-password | form error | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /forgot-password | request sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /inbox | with a reset code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /reset-password | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /reset-password | form errors | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /sign-in | after a reset | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /reset-password | wrong code | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | two-factor off, no alerts | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | wrong password | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | QR code and key | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | setup, wrong code | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | recovery codes | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | two-factor on | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | empty | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | wrong code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | used recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | turn off, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | loading | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | two sessions, one alert | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | sessions can't be loaded | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | lock and password alerts | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/sign-in | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/setup-mfa | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/setup-mfa | QR code and key | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/setup-mfa | recovery codes | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff | loading | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/sign-in | failed sign-in | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /dashboard | new member | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements | no statements yet | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /dashboard | with history and a hold | 0 | 14 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts | default | 0 | 14 | 0 | 5 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | with a hold | 0 | 16 | 0 | 103 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | default | 0 | 17 | 0 | 102 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | every row | 0 | 16 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | filters open | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | no transactions match | 0 | 24 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | filter errors | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | broken filter in the address | 0 | 17 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /dashboard | balances hidden | 0 | 14 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements | default | 0 | 16 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | default | 0 | 12 | 0 | 56 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | many rows | 0 | 12 | 0 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | no activity | 0 | 12 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts | loading | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /dashboard | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | can't be loaded | 0 | 16 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /dashboard | no accounts yet | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/b/c/d | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts | error page | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /dashboard | 320 px, largest amounts | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts | 320 px, largest amounts | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id] | 320 px, largest amounts | 0 | 23 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements | 320 px, largest amounts | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 2 | /accounts/[id]/statements/[period] | 320 px, largest amounts | 0 | 12 | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /dashboard | with the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /accounts/[id] | after a transfer, overdraft protection off | 0 | 16 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /accounts | with the Move money button | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | own details with errors | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | member details | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | member details with errors | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | refused by the server | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | member review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | member done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | member not found | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | over the daily limit | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | result not known | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | details, last result not known | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /accounts/[id] | overdraft protection on | 0 | 16 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | review with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | done with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | done, amount from savings changed | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /accounts/[id] | transfers to members | 0 | 25 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /accounts/[id] | transfers from a member | 0 | 25 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /security | only this session | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /security | other browsers forgotten | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /dashboard | 320 px, largest amounts and the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | 320 px, own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | 320 px, own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | 320 px, own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | 320 px, member review, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | 320 px, member done, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | 320 px, choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /accounts/[id] | 320 px, after a transfer | 0 | 16 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 3 | /move-money | no accounts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | default | 0 | 13 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /inbox | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-up | default | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /verify-email | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /inbox | loading | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | menu open | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | anchor | 0 | 13 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | questions open | 0 | 13 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /no-such-page | default | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-up | form errors | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /verify-email | code sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /inbox | with a message | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /verify-email | wrong code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /dashboard | default | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /dashboard | loading | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /inbox | existing membership notice | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-in | too many attempts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /forgot-password | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /forgot-password | form error | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /forgot-password | request sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /inbox | with a reset code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /reset-password | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /reset-password | form errors | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /sign-in | after a reset | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /reset-password | wrong code | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | two-factor off, no alerts | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | wrong password | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | QR code and key | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | setup, wrong code | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | recovery codes | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | two-factor on | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | empty | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | wrong code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | used recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | turn off, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | loading | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | two sessions, one alert | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | sessions can't be loaded | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | lock and password alerts | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/sign-in | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/setup-mfa | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/setup-mfa | QR code and key | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/setup-mfa | recovery codes | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff | loading | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/sign-in | failed sign-in | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /dashboard | new member | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements | no statements yet | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /dashboard | with history and a hold | 0 | 14 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts | default | 0 | 14 | 0 | 5 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | with a hold | 0 | 16 | 0 | 103 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | default | 0 | 17 | 0 | 102 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | every row | 0 | 16 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | filters open | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | no transactions match | 0 | 24 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | filter errors | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | broken filter in the address | 0 | 17 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /dashboard | balances hidden | 0 | 14 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements | default | 0 | 16 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | default | 0 | 12 | 0 | 56 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | many rows | 0 | 12 | 0 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | no activity | 0 | 12 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts | loading | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /dashboard | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | can't be loaded | 0 | 16 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /dashboard | no accounts yet | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/b/c/d | not found | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts | error page | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /dashboard | 320 px, largest amounts | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts | 320 px, largest amounts | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id] | 320 px, largest amounts | 0 | 23 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements | 320 px, largest amounts | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 2 | /accounts/[id]/statements/[period] | 320 px, largest amounts | 0 | 12 | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /dashboard | with the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /accounts/[id] | after a transfer, overdraft protection off | 0 | 16 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /accounts | with the Move money button | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | own details with errors | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | member details | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | member details with errors | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | refused by the server | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | member review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | member done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | member not found | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | over the daily limit | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | result not known | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | details, last result not known | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /accounts/[id] | overdraft protection on | 0 | 16 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | review with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | done with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | done, amount from savings changed | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /accounts/[id] | transfers to members | 0 | 25 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /accounts/[id] | transfers from a member | 0 | 25 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /security | only this session | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /security | other browsers forgotten | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /dashboard | 320 px, largest amounts and the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | 320 px, own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | 320 px, own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | 320 px, own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | 320 px, member review, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | 320 px, member done, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | 320 px, choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /accounts/[id] | 320 px, after a transfer | 0 | 16 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 3 | /move-money | no accounts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | / | default | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /inbox | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-up | default | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /verify-email | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /inbox | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | / | anchor | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | / | questions open | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /no-such-page | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-up | form errors | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /verify-email | code sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /inbox | with a message | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /verify-email | wrong code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /dashboard | default | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /dashboard | loading | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /inbox | existing membership notice | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-in | too many attempts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /forgot-password | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /forgot-password | form error | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /forgot-password | request sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /inbox | with a reset code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /reset-password | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /reset-password | form errors | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /sign-in | after a reset | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /reset-password | wrong code | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | two-factor off, no alerts | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | wrong password | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | QR code and key | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | setup, wrong code | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | recovery codes | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | two-factor on | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | empty | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | wrong code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | used recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | turn off, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | loading | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | two sessions, one alert | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | sessions can't be loaded | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | lock and password alerts | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/sign-in | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/setup-mfa | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/setup-mfa | QR code and key | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/setup-mfa | recovery codes | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff | loading | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/sign-in | failed sign-in | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /dashboard | new member | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements | no statements yet | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /dashboard | with history and a hold | 0 | 14 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts | default | 0 | 14 | 0 | 5 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | with a hold | 0 | 16 | 0 | 103 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | default | 0 | 17 | 0 | 102 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | every row | 0 | 16 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | filters open | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | no transactions match | 0 | 24 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | filter errors | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | broken filter in the address | 0 | 17 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /dashboard | balances hidden | 0 | 14 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements | default | 0 | 16 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | default | 0 | 12 | 0 | 56 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | many rows | 0 | 12 | 0 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | no activity | 0 | 12 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts | loading | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /dashboard | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | can't be loaded | 0 | 16 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /dashboard | no accounts yet | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/b/c/d | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts | error page | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /dashboard | 320 px, largest amounts | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts | 320 px, largest amounts | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id] | 320 px, largest amounts | 0 | 23 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements | 320 px, largest amounts | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 2 | /accounts/[id]/statements/[period] | 320 px, largest amounts | 0 | 12 | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /dashboard | with the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /accounts/[id] | after a transfer, overdraft protection off | 0 | 16 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /accounts | with the Move money button | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | own details with errors | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | member details | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | member details with errors | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | refused by the server | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | member review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | member done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | member not found | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | over the daily limit | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | result not known | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | details, last result not known | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /accounts/[id] | overdraft protection on | 0 | 16 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | review with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | done with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | done, amount from savings changed | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /accounts/[id] | transfers to members | 0 | 25 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /accounts/[id] | transfers from a member | 0 | 25 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /security | only this session | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /security | other browsers forgotten | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /dashboard | 320 px, largest amounts and the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | 320 px, own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | 320 px, own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | 320 px, own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | 320 px, member review, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | 320 px, member done, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | 320 px, choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /accounts/[id] | 320 px, after a transfer | 0 | 16 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 3 | /move-money | no accounts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | default | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /inbox | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-up | default | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /verify-email | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /inbox | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | menu open | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | anchor | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | questions open | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /no-such-page | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-up | form errors | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /verify-email | code sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /inbox | with a message | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /verify-email | wrong code | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /dashboard | default | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /dashboard | loading | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /inbox | existing membership notice | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-in | too many attempts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /forgot-password | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /forgot-password | form error | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /forgot-password | request sent | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /inbox | with a reset code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /reset-password | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /reset-password | form errors | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /sign-in | after a reset | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /reset-password | wrong code | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | two-factor off, no alerts | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | wrong password | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | QR code and key | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | setup, wrong code | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | recovery codes | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | two-factor on | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | empty | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | wrong code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | used recovery code | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | turn off, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | loading | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | two sessions, one alert | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | sessions can't be loaded | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | lock and password alerts | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/sign-in | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/setup-mfa | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/setup-mfa | QR code and key | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/setup-mfa | recovery codes | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff | default | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff | loading | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/sign-in | failed sign-in | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/mfa | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /dashboard | new member | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements | no statements yet | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /dashboard | with history and a hold | 0 | 14 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts | default | 0 | 14 | 0 | 5 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | with a hold | 0 | 16 | 0 | 103 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | default | 0 | 17 | 0 | 102 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | every row | 0 | 16 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | filters open | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | no transactions match | 0 | 24 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | filter errors | 0 | 24 | 0 | 294 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | broken filter in the address | 0 | 17 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /dashboard | balances hidden | 0 | 14 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements | default | 0 | 16 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | default | 0 | 12 | 0 | 56 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | many rows | 0 | 12 | 0 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | no activity | 0 | 12 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts | loading | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /dashboard | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts | can't be loaded | 0 | 12 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | can't be loaded | 0 | 16 | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /dashboard | no accounts yet | 0 | 11 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements | not found | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/b/c/d | not found | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts | error page | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /dashboard | 320 px, largest amounts | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts | 320 px, largest amounts | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id] | 320 px, largest amounts | 0 | 23 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements | 320 px, largest amounts | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 2 | /accounts/[id]/statements/[period] | 320 px, largest amounts | 0 | 12 | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /dashboard | with the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /accounts/[id] | after a transfer, overdraft protection off | 0 | 16 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /accounts | with the Move money button | 0 | 14 | 0 | 4 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | own details with errors | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | member details | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | member details with errors | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | refused by the server | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | member review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | member done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | member not found | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | over the daily limit | 0 | 16 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | result not known | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | details, last result not known | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /accounts/[id] | overdraft protection on | 0 | 16 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | review with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | done with money from savings | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | done, amount from savings changed | 0 | 12 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /accounts/[id] | transfers to members | 0 | 25 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /accounts/[id] | transfers from a member | 0 | 25 | 0 | 10 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /security | only this session | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /security | other browsers forgotten | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /dashboard | 320 px, largest amounts and the Move money button | 0 | 14 | 0 | 6 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | 320 px, own details | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | 320 px, own review | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | 320 px, own done | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | 320 px, member review, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | 320 px, member done, longest note | 0 | 12 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | 320 px, choose | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /accounts/[id] | 320 px, after a transfer | 0 | 16 | 0 | 14 | 0 | 1 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 3 | /move-money | no accounts | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |

## Expected 4xx responses per step

Chrome logs these as console errors; each is what the step sets out to cause, so they are listed here and not counted above.

- dev-phone 1A: Unknown URLs and the removed about and inbox addresses show the styled not-found page: /about-this-demo 404 ×1, /demo-inbox 404 ×1, /no-such-page 404 ×1
- dev-phone 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- dev-phone 1A: Verify: resend is disabled with a countdown, then sends a new code to the Inbox: /api/v1/auth/verify-email 400 ×1
- dev-phone 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- dev-phone 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2
- dev-phone 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/accounts 401 ×8, /api/v1/members/me 401 ×8
- dev-phone 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×4, /api/v1/accounts 401 ×4, /api/v1/auth/refresh 401 ×1
- dev-phone 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- dev-phone 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- dev-phone 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- dev-phone 1B: Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- dev-phone 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- dev-phone 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- dev-phone 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- dev-phone 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- dev-phone 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- dev-phone 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/members/me 401 ×1, /api/v1/mfa 401 ×2, /api/v1/sessions 401 ×2, /api/v1/notifications 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-phone 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×2, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-phone 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- dev-phone 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- dev-phone 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×2, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2
- dev-phone 2: Wrong filters: an error on the field, and a plain message for a broken address: /api/v1/accounts/[id]/transactions 400 ×2
- dev-phone 2: Loading, error and not-found states, and the error page, all with the footer line: /api/v1/accounts 503 ×4, /api/v1/accounts/[id]/transactions 503 ×2, /api/v1/accounts/[id]/statements 503 ×2, /api/v1/accounts/[id]/statements/[period] 503 ×2, /api/v1/accounts/[id] 404 ×4, /api/v1/accounts/[id]/statements/[period] 404 ×2, /api/v1/accounts/[id]/statements 404 ×2, /accounts/[id]/b/c/d 404 ×1
- dev-phone 2: A second member at the first one's account, statement and CSV addresses gets the not-found page and no data: /api/v1/accounts/[id] 404 ×6, /api/v1/accounts/[id]/statements 404 ×2, /api/v1/accounts/[id]/statements/[period] 404 ×2
- dev-phone 2: Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets: /api/v1/auth/reset-password 400 ×2, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1, /api/v1/auth/sign-in 401 ×1
- dev-phone 2: Takeover, "sign out other devices": the same two ways back in are closed: /api/v1/auth/reset-password 400 ×1, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-phone 3: More than is available with a hold: refused with the available amount; after the release it goes through: /api/v1/transfers/internal 422 ×1
- dev-phone 3: Unknown email, unverified member and malformed number look the same; own email gets its own message: /api/v1/transfers/recipient 404 ×3, /api/v1/transfers/recipient 400 ×1
- dev-phone 3: The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once: /api/v1/transfers/internal  ×1
- dev-phone 3: The access token expires on the review step: submit still works, once: /api/v1/transfers/internal 401 ×1
- dev-phone 3: Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit: /api/v1/accounts 503 ×2, /api/v1/transfers/internal 500 ×1
- dev-desktop 1A: Unknown URLs and the removed about and inbox addresses show the styled not-found page: /about-this-demo 404 ×1, /demo-inbox 404 ×1, /no-such-page 404 ×1
- dev-desktop 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- dev-desktop 1A: Verify: resend is disabled with a countdown, then sends a new code to the Inbox: /api/v1/auth/verify-email 400 ×1
- dev-desktop 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- dev-desktop 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2
- dev-desktop 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×8, /api/v1/accounts 401 ×8
- dev-desktop 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×4, /api/v1/accounts 401 ×4, /api/v1/auth/refresh 401 ×1
- dev-desktop 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- dev-desktop 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- dev-desktop 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- dev-desktop 1B: Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- dev-desktop 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- dev-desktop 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- dev-desktop 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- dev-desktop 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- dev-desktop 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- dev-desktop 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/members/me 401 ×1, /api/v1/mfa 401 ×2, /api/v1/sessions 401 ×2, /api/v1/notifications 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-desktop 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×2, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-desktop 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- dev-desktop 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- dev-desktop 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×2, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2
- dev-desktop 2: Wrong filters: an error on the field, and a plain message for a broken address: /api/v1/accounts/[id]/transactions 400 ×2
- dev-desktop 2: Loading, error and not-found states, and the error page, all with the footer line: /api/v1/accounts 503 ×4, /api/v1/accounts/[id]/transactions 503 ×2, /api/v1/accounts/[id]/statements 503 ×2, /api/v1/accounts/[id]/statements/[period] 503 ×2, /api/v1/accounts/[id] 404 ×4, /api/v1/accounts/[id]/statements/[period] 404 ×2, /api/v1/accounts/[id]/statements 404 ×2, /accounts/[id]/b/c/d 404 ×1
- dev-desktop 2: A second member at the first one's account, statement and CSV addresses gets the not-found page and no data: /api/v1/accounts/[id] 404 ×6, /api/v1/accounts/[id]/statements 404 ×2, /api/v1/accounts/[id]/statements/[period] 404 ×2
- dev-desktop 2: Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets: /api/v1/auth/reset-password 400 ×2, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1, /api/v1/auth/sign-in 401 ×1
- dev-desktop 2: Takeover, "sign out other devices": the same two ways back in are closed: /api/v1/auth/reset-password 400 ×1, /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-desktop 3: More than is available with a hold: refused with the available amount; after the release it goes through: /api/v1/transfers/internal 422 ×1
- dev-desktop 3: Unknown email, unverified member and malformed number look the same; own email gets its own message: /api/v1/transfers/recipient 404 ×3, /api/v1/transfers/recipient 400 ×1
- dev-desktop 3: The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once: /api/v1/transfers/internal  ×1
- dev-desktop 3: The access token expires on the review step: submit still works, once: /api/v1/transfers/internal 401 ×1
- dev-desktop 3: Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit: /api/v1/accounts 503 ×2, /api/v1/transfers/internal 500 ×1
- prod-phone 1A: Unknown URLs and the removed about and inbox addresses show the styled not-found page: /about-this-demo 404 ×1, /demo-inbox 404 ×1, /no-such-page 404 ×1
- prod-phone 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-phone 1A: Verify: resend is disabled with a countdown, then sends a new code to the Inbox: /api/v1/auth/verify-email 400 ×1
- prod-phone 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-phone 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1
- prod-phone 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/accounts 401 ×4, /api/v1/members/me 401 ×4
- prod-phone 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/accounts 401 ×2, /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-phone 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-phone 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-phone 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-phone 1B: Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- prod-phone 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- prod-phone 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- prod-phone 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- prod-phone 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- prod-phone 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- prod-phone 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/members/me 401 ×1, /api/v1/mfa 401 ×1, /api/v1/sessions 401 ×1, /api/v1/notifications 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-phone 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-phone 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- prod-phone 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- prod-phone 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1
- prod-phone 2: Wrong filters: an error on the field, and a plain message for a broken address: /api/v1/accounts/[id]/transactions 400 ×1
- prod-phone 2: Loading, error and not-found states, and the error page, all with the footer line: /api/v1/accounts 503 ×2, /api/v1/accounts/[id]/transactions 503 ×1, /api/v1/accounts/[id]/statements 503 ×1, /api/v1/accounts/[id]/statements/[period] 503 ×1, /api/v1/accounts/[id] 404 ×2, /api/v1/accounts/[id]/statements/[period] 404 ×1, /api/v1/accounts/[id]/statements 404 ×1, /accounts/[id]/b/c/d 404 ×1
- prod-phone 2: A second member at the first one's account, statement and CSV addresses gets the not-found page and no data: /api/v1/accounts/[id] 404 ×3, /api/v1/accounts/[id]/statements 404 ×1, /api/v1/accounts/[id]/statements/[period] 404 ×1
- prod-phone 2: Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets: /api/v1/auth/reset-password 400 ×2, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1, /api/v1/auth/sign-in 401 ×1
- prod-phone 2: Takeover, "sign out other devices": the same two ways back in are closed: /api/v1/auth/reset-password 400 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-phone 3: More than is available with a hold: refused with the available amount; after the release it goes through: /api/v1/transfers/internal 422 ×1
- prod-phone 3: Unknown email, unverified member and malformed number look the same; own email gets its own message: /api/v1/transfers/recipient 404 ×3, /api/v1/transfers/recipient 400 ×1
- prod-phone 3: The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once: /api/v1/transfers/internal  ×1
- prod-phone 3: The access token expires on the review step: submit still works, once: /api/v1/transfers/internal 401 ×1
- prod-phone 3: Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit: /api/v1/accounts 503 ×1, /api/v1/transfers/internal 500 ×1
- prod-desktop 1A: Unknown URLs and the removed about and inbox addresses show the styled not-found page: /about-this-demo 404 ×1, /demo-inbox 404 ×1, /no-such-page 404 ×1
- prod-desktop 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-desktop 1A: Verify: resend is disabled with a countdown, then sends a new code to the Inbox: /api/v1/auth/verify-email 400 ×1
- prod-desktop 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-desktop 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1
- prod-desktop 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/accounts 401 ×4, /api/v1/members/me 401 ×4
- prod-desktop 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/accounts 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-desktop 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-desktop 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-desktop 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-desktop 1B: Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- prod-desktop 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- prod-desktop 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- prod-desktop 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- prod-desktop 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- prod-desktop 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- prod-desktop 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/members/me 401 ×1, /api/v1/mfa 401 ×1, /api/v1/sessions 401 ×1, /api/v1/notifications 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-desktop 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-desktop 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- prod-desktop 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- prod-desktop 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1
- prod-desktop 2: Wrong filters: an error on the field, and a plain message for a broken address: /api/v1/accounts/[id]/transactions 400 ×1
- prod-desktop 2: Loading, error and not-found states, and the error page, all with the footer line: /api/v1/accounts 503 ×2, /api/v1/accounts/[id]/transactions 503 ×1, /api/v1/accounts/[id]/statements 503 ×1, /api/v1/accounts/[id]/statements/[period] 503 ×1, /api/v1/accounts/[id] 404 ×2, /api/v1/accounts/[id]/statements/[period] 404 ×1, /api/v1/accounts/[id]/statements 404 ×1, /accounts/[id]/b/c/d 404 ×1
- prod-desktop 2: A second member at the first one's account, statement and CSV addresses gets the not-found page and no data: /api/v1/accounts/[id] 404 ×3, /api/v1/accounts/[id]/statements 404 ×1, /api/v1/accounts/[id]/statements/[period] 404 ×1
- prod-desktop 2: Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets: /api/v1/auth/reset-password 400 ×2, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1, /api/v1/auth/sign-in 401 ×1
- prod-desktop 2: Takeover, "sign out other devices": the same two ways back in are closed: /api/v1/auth/reset-password 400 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-desktop 3: More than is available with a hold: refused with the available amount; after the release it goes through: /api/v1/transfers/internal 422 ×1
- prod-desktop 3: Unknown email, unverified member and malformed number look the same; own email gets its own message: /api/v1/transfers/recipient 404 ×3, /api/v1/transfers/recipient 400 ×1
- prod-desktop 3: The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once: /api/v1/transfers/internal  ×1
- prod-desktop 3: The access token expires on the review step: submit still works, once: /api/v1/transfers/internal 401 ×1
- prod-desktop 3: Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit: /api/v1/accounts 503 ×1, /api/v1/transfers/internal 500 ×1
- prod-tablet 1A: Unknown URLs and the removed about and inbox addresses show the styled not-found page: /about-this-demo 404 ×1, /demo-inbox 404 ×1, /no-such-page 404 ×1
- prod-tablet 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-tablet 1A: Verify: resend is disabled with a countdown, then sends a new code to the Inbox: /api/v1/auth/verify-email 400 ×1
- prod-tablet 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-tablet 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1
- prod-tablet 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/accounts 401 ×4, /api/v1/members/me 401 ×4
- prod-tablet 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/accounts 401 ×2, /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-tablet 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-tablet 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-tablet 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-tablet 1B: Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- prod-tablet 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- prod-tablet 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- prod-tablet 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- prod-tablet 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- prod-tablet 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- prod-tablet 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/members/me 401 ×1, /api/v1/mfa 401 ×1, /api/v1/sessions 401 ×1, /api/v1/notifications 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-tablet 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-tablet 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- prod-tablet 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- prod-tablet 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1
- prod-tablet 2: Wrong filters: an error on the field, and a plain message for a broken address: /api/v1/accounts/[id]/transactions 400 ×1
- prod-tablet 2: Loading, error and not-found states, and the error page, all with the footer line: /api/v1/accounts 503 ×2, /api/v1/accounts/[id]/transactions 503 ×1, /api/v1/accounts/[id]/statements 503 ×1, /api/v1/accounts/[id]/statements/[period] 503 ×1, /api/v1/accounts/[id] 404 ×2, /api/v1/accounts/[id]/statements/[period] 404 ×1, /api/v1/accounts/[id]/statements 404 ×1, /accounts/[id]/b/c/d 404 ×1
- prod-tablet 2: A second member at the first one's account, statement and CSV addresses gets the not-found page and no data: /api/v1/accounts/[id] 404 ×3, /api/v1/accounts/[id]/statements 404 ×1, /api/v1/accounts/[id]/statements/[period] 404 ×1
- prod-tablet 2: Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets: /api/v1/auth/reset-password 400 ×2, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1, /api/v1/auth/sign-in 401 ×1
- prod-tablet 2: Takeover, "sign out other devices": the same two ways back in are closed: /api/v1/auth/reset-password 400 ×1, /api/v1/members/me 401 ×1, /api/v1/accounts 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-tablet 3: More than is available with a hold: refused with the available amount; after the release it goes through: /api/v1/transfers/internal 422 ×1
- prod-tablet 3: Unknown email, unverified member and malformed number look the same; own email gets its own message: /api/v1/transfers/recipient 404 ×3, /api/v1/transfers/recipient 400 ×1
- prod-tablet 3: The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once: /api/v1/transfers/internal  ×1
- prod-tablet 3: The access token expires on the review step: submit still works, once: /api/v1/transfers/internal 401 ×1
- prod-tablet 3: Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit: /api/v1/accounts 503 ×1, /api/v1/transfers/internal 500 ×1

## Console errors of a page broken on purpose

One step sends a page data it can't draw, to see the error page. Listed here and not counted above.

- dev-phone 2: Loading, error and not-found states, and the error page, all with the footer line: 1
- dev-desktop 2: Loading, error and not-found states, and the error page, all with the footer line: 1
- prod-phone 2: Loading, error and not-found states, and the error page, all with the footer line: 1
- prod-desktop 2: Loading, error and not-found states, and the error page, all with the footer line: 1
- prod-tablet 2: Loading, error and not-found states, and the error page, all with the footer line: 1

Runs: 5, each with 4 results file(s); failed or not-run steps and failed ledger checks: 0.
