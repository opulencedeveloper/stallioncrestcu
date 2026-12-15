# Phase 1B walkthrough, 2026-12-15T11-13-10-760Z

Counted from the results files in this folder (one per run and spec). Steps that did not run count as failed. The tablet run is the design pass; it runs every step too.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev-phone 1A | dev server | no throttling | 390×844 | 2026-12-15T11:13:23.267Z | 2026-12-15T11:18:11.541Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| dev-phone 1B | dev server | no throttling | 390×844 | 2026-12-15T11:18:13.654Z | 2026-12-15T11:23:03.226Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| dev-desktop 1A | dev server | no throttling | 1440×900 | 2026-12-15T11:23:08.344Z | 2026-12-15T11:28:11.268Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| dev-desktop 1B | dev server | no throttling | 1440×900 | 2026-12-15T11:28:12.779Z | 2026-12-15T11:32:46.934Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-15T11:32:57.349Z | 2026-12-15T11:37:41.506Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-15T11:37:43.558Z | 2026-12-15T11:42:08.231Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-15T11:42:12.059Z | 2026-12-15T11:47:45.516Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-15T11:47:47.217Z | 2026-12-15T11:52:03.516Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |
| prod-tablet 1A | production build | no throttling | 820×1180 | 2026-12-15T11:52:06.288Z | 2026-12-15T11:57:06.989Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-tablet 1B | production build | no throttling | 820×1180 | 2026-12-15T11:57:08.531Z | 2026-12-15T12:01:10.717Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 87 |

## Steps of phase 1A

| Step | dev-phone | dev-desktop | prod-phone | prod-desktop | prod-tablet |
|---|---|---|---|---|---|
| Landing page: banner, footer notice, no regulator terms, noindex | passed | passed | passed | passed | passed |
| Every page: noindex, security headers, a fresh CSP nonce per load, banner on top, no regulator terms | passed | passed | passed | passed | passed |
| Header links open real pages and Back returns | passed | passed | passed | passed | passed |
| Mobile menu links open real pages and Back returns (desktop: no menu button, every link is in the header) | passed | passed | passed | passed | passed |
| Footer links open real pages and Back returns | passed | passed | passed | passed | passed |
| Landing page buttons, banner link and questions work | passed | passed | passed | passed | passed |
| Links between the sign-in and sign-up pages and the logo work | passed | passed | passed | passed | passed |
| Unknown URL shows the styled not-found page | passed | passed | passed | passed | passed |
| Sign-up: the empty form shows an error on every required field and sends nothing | passed | passed | passed | passed | passed |
| Sign-up: bad email, non-fictional phone, under-18 date, short password and unchecked terms each show their own error and send nothing | passed | passed | passed | passed | passed |
| Sign up with valid fake data | passed | passed | passed | passed | passed |
| Read the code in the demo inbox | passed | passed | passed | passed | passed |
| Verify: a wrong code shows the generic message | passed | passed | passed | passed | passed |
| Verify: resend is disabled with a countdown, then sends a new code to the demo inbox | passed | passed | passed | passed | passed |
| Verify with the new code and land on member home (greeting, Demo ID, accounts notice, no dollar amounts) | passed | passed | passed | passed | passed |
| Signed in: the sign-in and sign-up pages redirect to member home | passed | passed | passed | passed | passed |
| Sign out | passed | passed | passed | passed | passed |
| Signed-out member home goes to sign-in with redirectTo, and signing in returns to the original page | passed | passed | passed | passed | passed |
| A redirectTo of //evil.example or https://evil.example lands on member home | passed | passed | passed | passed | passed |
| A wrong password and an unknown email show exactly the same message | passed | passed | passed | passed | passed |
| Sign up again with a verified email: same success screen, and the demo inbox shows a notice with no code | passed | passed | passed | passed | passed |
| An unverified member who signs in is sent to verify, with a new code in this browser's demo inbox | passed | passed | passed | passed | passed |
| Access token gone, page reloaded: the silent refresh keeps the session | passed | passed | passed | passed | passed |
| Two tabs reloading at once without an access token both stay signed in | passed | passed | passed | passed | passed |
| Two members in two browsers: neither sees the other's messages, name or Demo ID | passed | passed | passed | passed | passed |
| A member's copied access cookie shows nothing of theirs after they sign out | passed | passed | passed | passed | passed |
| CSRF: a write without the CSRF header is refused (403) with the friendly message | passed | passed | passed | passed | passed |
| CSRF: writes from another origin (a second local port) are refused and change nothing | passed | passed | passed | passed | passed |
| Keyboard only: skip link, then sign in with Tab and Enter, focus always visible | passed | passed | passed | passed | passed |
| Keyboard only: every stop on the landing page shows its focus | passed | passed | passed | passed | passed |
| Repeated sign-in attempts hit the rate limit and show the Too many attempts message | passed | passed | passed | passed | passed |

## Steps of phase 1B

| Step | dev-phone | dev-desktop | prod-phone | prod-desktop | prod-tablet |
|---|---|---|---|---|---|
| Forgot password from sign-in in a known browser: code in the demo inbox, reset, the old password fails, the new one works | passed | passed | passed | passed | passed |
| The same reset request from a second, unknown browser shows the same page and nothing in its demo inbox | passed | passed | passed | passed | passed |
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

## Design and safeguard checks per page

| Run | Page | State | axe violations | Targets checked | Under 48 px | Amounts checked | Clipped | FABs checked | Under FAB | Banner covered | Safeguard problems | Sideways scroll |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev-phone 1A | / | default | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /about-this-demo | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /demo-inbox | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-in | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /demo-inbox | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | / | menu open | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | / | anchor | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | / | questions open | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /no-such-page | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /demo-inbox | with a message | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /dashboard | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /dashboard | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-in | failed sign-in | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /demo-inbox | existing membership notice | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1A | /sign-in | too many attempts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /forgot-password | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /forgot-password | form error | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /forgot-password | request sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /demo-inbox | with a reset code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /reset-password | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /reset-password | form errors | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /sign-in | after a reset | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /reset-password | wrong code | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | two-factor off, no alerts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | wrong password | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | QR code and key | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | setup, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | recovery codes | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | two-factor on | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | empty | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | wrong code | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /mfa | used recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | turn off, wrong code | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | two sessions, one alert | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | sessions can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /security | lock and password alerts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/setup-mfa | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/setup-mfa | QR code and key | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/setup-mfa | recovery codes | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone 1B | /staff/mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | / | default | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /about-this-demo | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /demo-inbox | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-in | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /demo-inbox | loading | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | / | anchor | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | / | questions open | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /no-such-page | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /demo-inbox | with a message | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /dashboard | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /dashboard | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-in | failed sign-in | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /demo-inbox | existing membership notice | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1A | /sign-in | too many attempts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /forgot-password | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /forgot-password | form error | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /forgot-password | request sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /demo-inbox | with a reset code | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /reset-password | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /reset-password | form errors | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /sign-in | after a reset | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /reset-password | wrong code | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | two-factor off, no alerts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | wrong password | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | QR code and key | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | setup, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | recovery codes | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | two-factor on | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | empty | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | wrong code | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /mfa | used recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | turn off, wrong code | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | two sessions, one alert | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | sessions can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /security | lock and password alerts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/setup-mfa | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/setup-mfa | QR code and key | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/setup-mfa | recovery codes | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop 1B | /staff/mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | default | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /about-this-demo | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /demo-inbox | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-in | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /demo-inbox | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | menu open | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | anchor | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | / | questions open | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /no-such-page | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /demo-inbox | with a message | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /dashboard | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /dashboard | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-in | failed sign-in | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /demo-inbox | existing membership notice | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1A | /sign-in | too many attempts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /forgot-password | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /forgot-password | form error | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /forgot-password | request sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /demo-inbox | with a reset code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /reset-password | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /reset-password | form errors | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /sign-in | after a reset | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /reset-password | wrong code | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | two-factor off, no alerts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | wrong password | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | QR code and key | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | setup, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | recovery codes | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | two-factor on | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | empty | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | wrong code | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /mfa | used recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | turn off, wrong code | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | two sessions, one alert | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | sessions can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /security | lock and password alerts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/setup-mfa | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/setup-mfa | QR code and key | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/setup-mfa | recovery codes | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone 1B | /staff/mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | / | default | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /about-this-demo | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /demo-inbox | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-in | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /demo-inbox | loading | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | / | anchor | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | / | questions open | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /no-such-page | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /demo-inbox | with a message | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /dashboard | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /dashboard | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-in | failed sign-in | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /demo-inbox | existing membership notice | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1A | /sign-in | too many attempts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /forgot-password | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /forgot-password | form error | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /forgot-password | request sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /demo-inbox | with a reset code | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /reset-password | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /reset-password | form errors | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /sign-in | after a reset | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /reset-password | wrong code | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | two-factor off, no alerts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | wrong password | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | QR code and key | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | setup, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | recovery codes | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | two-factor on | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | empty | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | wrong code | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /mfa | used recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | turn off, wrong code | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | two sessions, one alert | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | sessions can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /security | lock and password alerts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/setup-mfa | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/setup-mfa | QR code and key | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/setup-mfa | recovery codes | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop 1B | /staff/mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | default | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /about-this-demo | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /demo-inbox | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-in | default | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /demo-inbox | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | menu open | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | anchor | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | / | questions open | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /no-such-page | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /demo-inbox | with a message | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /dashboard | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /dashboard | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-in | failed sign-in | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /demo-inbox | existing membership notice | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1A | /sign-in | too many attempts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /forgot-password | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /forgot-password | form error | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /forgot-password | request sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /demo-inbox | with a reset code | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /reset-password | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /reset-password | form errors | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /sign-in | after a reset | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /reset-password | wrong code | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | two-factor off, no alerts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | wrong password | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | QR code and key | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | setup, wrong code | 0 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | recovery codes | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | two-factor on | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | empty | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | wrong code | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /mfa | used recovery code | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | turn off, wrong code | 0 | 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | two sessions, one alert | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | sessions can't be loaded | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /security | lock and password alerts | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/sign-in | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/setup-mfa | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/setup-mfa | QR code and key | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/setup-mfa | recovery codes | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/sign-in | failed sign-in | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet 1B | /staff/mfa | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |

## Expected 4xx responses per step

Chrome logs these as console errors; each is what the step sets out to cause, so they are listed here and not counted above.

- dev-phone 1A: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- dev-phone 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- dev-phone 1A: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- dev-phone 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- dev-phone 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×2
- dev-phone 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×8
- dev-phone 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×4, /api/v1/auth/refresh 401 ×1
- dev-phone 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- dev-phone 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- dev-phone 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- dev-phone 1B: Forgot password from sign-in in a known browser: code in the demo inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- dev-phone 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- dev-phone 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- dev-phone 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- dev-phone 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- dev-phone 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- dev-phone 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/mfa 401 ×2, /api/v1/sessions 401 ×2, /api/v1/notifications 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-phone 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×2, /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-phone 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- dev-phone 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- dev-phone 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×2, /api/v1/members/me 401 ×2
- dev-desktop 1A: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- dev-desktop 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- dev-desktop 1A: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- dev-desktop 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- dev-desktop 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×2
- dev-desktop 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×8
- dev-desktop 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×4, /api/v1/auth/refresh 401 ×1
- dev-desktop 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- dev-desktop 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- dev-desktop 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- dev-desktop 1B: Forgot password from sign-in in a known browser: code in the demo inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- dev-desktop 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- dev-desktop 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- dev-desktop 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- dev-desktop 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- dev-desktop 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- dev-desktop 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/mfa 401 ×2, /api/v1/notifications 401 ×2, /api/v1/sessions 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-desktop 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×2, /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- dev-desktop 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- dev-desktop 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- dev-desktop 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×2, /api/v1/members/me 401 ×2
- prod-phone 1A: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- prod-phone 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-phone 1A: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- prod-phone 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-phone 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1
- prod-phone 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×4
- prod-phone 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-phone 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-phone 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-phone 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-phone 1B: Forgot password from sign-in in a known browser: code in the demo inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- prod-phone 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- prod-phone 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- prod-phone 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- prod-phone 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- prod-phone 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- prod-phone 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/mfa 401 ×1, /api/v1/notifications 401 ×1, /api/v1/sessions 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-phone 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×1, /api/v1/members/me 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-phone 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- prod-phone 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- prod-phone 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×1, /api/v1/members/me 401 ×1
- prod-desktop 1A: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- prod-desktop 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-desktop 1A: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- prod-desktop 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-desktop 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1
- prod-desktop 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×4
- prod-desktop 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-desktop 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-desktop 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-desktop 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-desktop 1B: Forgot password from sign-in in a known browser: code in the demo inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- prod-desktop 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- prod-desktop 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- prod-desktop 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- prod-desktop 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- prod-desktop 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- prod-desktop 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/mfa 401 ×1, /api/v1/sessions 401 ×1, /api/v1/notifications 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-desktop 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×1, /api/v1/members/me 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-desktop 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- prod-desktop 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- prod-desktop 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/staff/me 401 ×1, /api/v1/members/me 401 ×1
- prod-tablet 1A: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- prod-tablet 1A: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-tablet 1A: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- prod-tablet 1A: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-tablet 1A: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1
- prod-tablet 1A: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×4
- prod-tablet 1A: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-tablet 1A: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-tablet 1A: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-tablet 1A: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-tablet 1B: Forgot password from sign-in in a known browser: code in the demo inbox, reset, the old password fails, the new one works: /api/v1/auth/sign-in 401 ×1
- prod-tablet 1B: A wrong reset code shows the generic message: /api/v1/auth/reset-password 400 ×2
- prod-tablet 1B: Turn two-factor on with the key from the page, save the recovery codes, sign out: /api/v1/mfa/setup 400 ×1, /api/v1/mfa/confirm 400 ×1
- prod-tablet 1B: Sign in with a code: a wrong code shows an error, pasting a code works: /api/v1/auth/mfa 400 ×1
- prod-tablet 1B: Sign in with a recovery code; the same one fails the second time: /api/v1/auth/mfa 400 ×1
- prod-tablet 1B: New recovery codes replace the old ones; turn two-factor off and sign in without a code: /api/v1/mfa/disable 400 ×1
- prod-tablet 1B: A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in: /api/v1/mfa 401 ×1, /api/v1/sessions 401 ×1, /api/v1/notifications 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-tablet 1B: End one session from the list; ending this device's own signs out: /api/v1/sessions 503 ×1, /api/v1/members/me 401 ×1, /api/v1/auth/refresh 401 ×1
- prod-tablet 1B: 5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account: /api/v1/auth/sign-in 401 ×6
- prod-tablet 1B: Staff sign out, then sign in with a code; a wrong password shows the generic message: /api/v1/staff/auth/sign-in 401 ×1, /api/v1/staff/auth/mfa 400 ×1
- prod-tablet 1B: Member and staff signed in at once in one browser: signing one out leaves the other signed in: /api/v1/members/me 401 ×1, /api/v1/staff/me 401 ×1

Runs: 5, each with 2 results file(s); failed or not-run steps: 0.
