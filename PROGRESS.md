# PROGRESS

## Current state (2026-12-15)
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

## Open for the owner
- D26-D32 are approved (owner, 2026-12-15).
- The demo inbox and the about page still say the inbox shows only messages for sign-ups started in this browser, and MEM-010 says the same. Since D26 it also shows reset codes and security emails to known browsers. Not changed: 1B was not to touch demo wording.

## Next step: Phase 2 (accounts and ledger)
In progress since 2026-12-15 (the owner sent the reviewed prompt). Scope: architecture.md §11.

The dev database holds a third member, created 2026-12-15 04:24 UTC. The owner made it by hand: leave it alone.

## Decisions
Approved: D1–D20 (architecture.md §12), C1–C11 (CONVENTIONS.md §17). New in 1A: D21 Phase 1 split, D22 light theme only until Phase 7, D23 CSP style attributes, D24 Cache Components off, D25 demo inbox scope (all in architecture.md §12; D23–D25 approved by the owner 2026-12-15); walkthroughs at full network speed (2026-12-15). New in 1B: D26 (owner decision), D27-D32 (approved 2026-12-15), speed test dropped (owner, 2026-12-15).
