# PROGRESS

## Current state (2026-12-15)
**Phase 1A (Foundation and member sign-in) is in progress, waiting on the owner for two things (below).** The owner approved the Phase 0 docs (commit 3667906) on 2026-12-15 with changes: Phase 1 is split into 1A and 1B (PROJECT_SPEC.md dated change, architecture.md §11, D21); owner answers to Q1–Q20 are written into architecture.md §13; light theme only (D22); one sign-in failure message for every case (architecture.md §5.4); check holds follow Regulation CC's $275 next-day amount (E5, §7); MEM-010 (demo inbox) added to feature_list.json.

Environment: git 2.54.0, Docker 29.10.1, Node 22.16.0, npm 11.7.0, gitleaks 8.30.1. Remote `origin` = github.com/opulencedeveloper/stallioncrestcu (public). Disk: 28 GB free. The owner created `.env.local` (never opened by Claude).

## Done in 1A (committed and pushed)
- Task 3: `init.sh` end to end (docker-compose `mongo:8` single-node replica set on 127.0.0.1, named volume, healthcheck, clear failure without a primary).
- Task 4: Tailwind/PostCSS removed; every dependency pinned exactly; versions recorded in architecture.md (top). D24: Cache Components off (tested, evidence in §12).
- Task 5: server foundation (config, db, logger with requestId, responses, BaseValidator rejecting unknown fields, Mongo rate limiter, secret box, append-only hash-chained audit log).
- Tasks 6–9: MUI light theme (48 px targets, Geist, tabular figures), money utils, root layout with demo banner and footer notice, noindex everywhere, landing + /about-this-demo, `proxy.ts` security headers, nonce CSP, cross-site write refusal, page guards. D23 recorded: production adds only `style-src-attr 'unsafe-inline'` (MUI style attributes); dev allows inline `<style>` for Next's dev tools. Browser check: 0 CSP violations, 0 console errors on 6 pages, dev and production.
- Task 10: member auth API + pages (sign-up with Demo ID, email code via log transport + demo inbox, sign-in, sign-out, rotating refresh with reuse detection, CSRF, rate limits, audit). D25 recorded (demo inbox scope, existing-member notice).
- Task 11: `scripts/seed.ts` written (2 verified demo members, refuses `_test`/`_walkthrough`, never prints credentials). Guard checked; not yet run (see below).
- Task 12: 268 Vitest unit + API tests pass; money snapshot before/after matches (dev DB: 0 journals, 0 accounts).
- Tasks 13–15 harness written: `scripts/reset-walkthrough-db.ts`, `playwright.config.ts`, `tests/walkthrough/{support,phase-1a.spec,global-setup}.ts`, `scripts/walkthrough.ts` (dev + prod × phone slow 3G + desktop, plus a tablet design pass), `scripts/speed.ts`.
- Speed (docs/qa/2026-12-15T01-06-59Z-phase-1a-speed/, production, phone 390×844 first visit, Lighthouse 12.8.2 default mobile profile: slow 4G, 4× CPU): applied throttling LCP 1397 ms (/) and 1357 ms (/sign-in), target met; Lighthouse's simulated estimate 2919 ms and 3071 ms, missed (its model counts every script chunk started before LCP; observed unthrottled LCP = FCP = 158 ms). API GET /api/v1/members/me: 400 requests, 0 non-2xx, p50 26.9 ms, p95 38 ms, p99 46 ms.

## Waiting on the owner
1. Approve running `npm run db:reset-walkthrough` (empties only the `_walkthrough` database; the auto-mode classifier stopped it). Every walkthrough run needs it.
2. Add `SEED_MEMBER_1_EMAIL`, `SEED_MEMBER_1_PASSWORD`, `SEED_MEMBER_2_EMAIL`, `SEED_MEMBER_2_PASSWORD` to `.env.local` (fake @example.com addresses; passwords of 12+ characters). Names are in `.env.example`.

## Continue from here
1. `npm run seed` (dev database) once the seed variables exist.
2. `npm run walkthrough`; fix any failed step (failing test first), rerun until 0 failed steps in all 4 required runs; check every file in the new `docs/qa/<timestamp>-phase-1a/` for secrets before staging.
3. Speed is measured; re-run `npm run speed` only if pages change (at least 15 min after the last run).
4. feature_list.json: set `passes: true` only for entries whose tests and walkthrough steps all pass.
5. Final Phase 1A report (versions, init.sh output, test counts, walkthrough table, design checks per size, speed with profile, money snapshots, console/CSP counts, passing feature ids, anything partial), commit, push, STOP. Phase 1B starts only after the owner reviews 1A.

## Decisions
Approved: D1–D20 (architecture.md §12), C1–C11 (CONVENTIONS.md §17). New in 1A: D21 Phase 1 split, D22 light theme only until Phase 7, D23 CSP style attributes, D24 Cache Components off, D25 demo inbox scope (all in architecture.md §12; D23–D25 await the owner's review).
