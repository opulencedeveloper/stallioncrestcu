# Phase 1A walkthrough, 2026-12-15T07-14-51-732Z

Counted from the results files in this folder (one per run). Steps that did not run count as failed. The tablet run is the design pass; it runs every step too.

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev-phone | dev server | Slow 3G (Chrome DevTools preset: 2000 ms latency, 400 kbit/s down, 400 kbit/s up) | 390×844 | 2026-12-15T07:14:58.759Z | 2026-12-15T07:40:09.494Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 59 |
| dev-desktop | dev server | no throttling | 1440×900 | 2026-12-15T07:40:12.407Z | 2026-12-15T07:44:43.160Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 59 |
| prod-phone | production build | Slow 3G (Chrome DevTools preset: 2000 ms latency, 400 kbit/s down, 400 kbit/s up) | 390×844 | 2026-12-15T07:44:52.692Z | 2026-12-15T08:02:20.842Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 59 |
| prod-desktop | production build | no throttling | 1440×900 | 2026-12-15T08:02:23.699Z | 2026-12-15T08:07:38.820Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 59 |
| prod-tablet | production build | no throttling | 820×1180 | 2026-12-15T08:07:41.158Z | 2026-12-15T08:12:27.114Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 59 |

## Steps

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

## Design and safeguard checks per page

| Run | Page | State | axe violations | Targets checked | Under 48 px | Amounts checked | Clipped | FABs checked | Under FAB | Banner covered | Safeguard problems | Sideways scroll |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev-phone | / | default | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /about-this-demo | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /demo-inbox | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /sign-in | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /demo-inbox | loading | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | / | menu open | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | / | anchor | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | / | questions open | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /no-such-page | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /demo-inbox | with a message | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /dashboard | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /dashboard | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /sign-in | failed sign-in | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /demo-inbox | existing membership notice | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-phone | /sign-in | too many attempts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | / | default | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /about-this-demo | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /demo-inbox | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /sign-in | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /demo-inbox | loading | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | / | anchor | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | / | questions open | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /no-such-page | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /demo-inbox | with a message | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /dashboard | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /dashboard | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /sign-in | failed sign-in | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /demo-inbox | existing membership notice | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| dev-desktop | /sign-in | too many attempts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | / | default | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /about-this-demo | default | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /demo-inbox | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /sign-in | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /demo-inbox | loading | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | / | menu open | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | / | anchor | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | / | questions open | 0 | 15 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /no-such-page | default | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /demo-inbox | with a message | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /dashboard | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /dashboard | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /sign-in | failed sign-in | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /demo-inbox | existing membership notice | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-phone | /sign-in | too many attempts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | / | default | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /about-this-demo | default | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /demo-inbox | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /sign-in | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /demo-inbox | loading | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | / | anchor | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | / | questions open | 0 | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /no-such-page | default | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /demo-inbox | with a message | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /dashboard | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /dashboard | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /sign-in | failed sign-in | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /demo-inbox | existing membership notice | 0 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-desktop | /sign-in | too many attempts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | / | default | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /about-this-demo | default | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /demo-inbox | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /sign-in | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /sign-up | default | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /verify-email | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /demo-inbox | loading | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | / | menu open | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | / | anchor | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | / | questions open | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /no-such-page | default | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /sign-up | form errors | 0 | 21 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /verify-email | code sent | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /demo-inbox | with a message | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /verify-email | wrong code | 0 | 11 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /dashboard | default | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /dashboard | loading | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /sign-in | failed sign-in | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /demo-inbox | existing membership notice | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |
| prod-tablet | /sign-in | too many attempts | 0 | 12 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 px |

## Expected 4xx responses per step

Chrome logs these as console errors; each is what the step sets out to cause, so they are listed here and not counted above.

- dev-phone: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- dev-phone: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- dev-phone: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- dev-phone: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- dev-phone: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×2
- dev-phone: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×8
- dev-phone: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×4, /api/v1/auth/refresh 401 ×1
- dev-phone: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- dev-phone: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- dev-phone: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- dev-desktop: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- dev-desktop: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- dev-desktop: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- dev-desktop: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- dev-desktop: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×2
- dev-desktop: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×8
- dev-desktop: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×4, /api/v1/auth/refresh 401 ×1
- dev-desktop: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- dev-desktop: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- dev-desktop: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-phone: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- prod-phone: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-phone: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- prod-phone: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-phone: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1
- prod-phone: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×4
- prod-phone: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-phone: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-phone: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-phone: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-desktop: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- prod-desktop: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-desktop: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- prod-desktop: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-desktop: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1
- prod-desktop: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×4
- prod-desktop: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-desktop: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-desktop: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-desktop: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1
- prod-tablet: Unknown URL shows the styled not-found page: /no-such-page 404 ×1
- prod-tablet: Verify: a wrong code shows the generic message: /api/v1/auth/verify-email 400 ×1
- prod-tablet: Verify: resend is disabled with a countdown, then sends a new code to the demo inbox: /api/v1/auth/verify-email 400 ×1
- prod-tablet: A wrong password and an unknown email show exactly the same message: /api/v1/auth/sign-in 401 ×2
- prod-tablet: Access token gone, page reloaded: the silent refresh keeps the session: /api/v1/members/me 401 ×1
- prod-tablet: Two tabs reloading at once without an access token both stay signed in: /api/v1/members/me 401 ×4
- prod-tablet: A member's copied access cookie shows nothing of theirs after they sign out: /api/v1/members/me 401 ×2, /api/v1/auth/refresh 401 ×1
- prod-tablet: CSRF: a write without the CSRF header is refused (403) with the friendly message: /api/v1/auth/sign-in 403 ×1
- prod-tablet: CSRF: writes from another origin (a second local port) are refused and change nothing: /api/v1/auth/sign-out  ×1, /api/v1/auth/sign-out 403 ×1
- prod-tablet: Repeated sign-in attempts hit the rate limit and show the Too many attempts message: /api/v1/auth/sign-in 401 ×10, /api/v1/auth/sign-in 429 ×1

Runs: 5; failed or not-run steps: 0.
