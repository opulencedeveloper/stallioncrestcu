# PROGRESS

## Current state (2026-12-15)
**Phase 1A (Foundation and member sign-in) is in progress.** The owner approved the Phase 0 docs (commit 3667906) on 2026-12-15 with changes: Phase 1 is split into 1A and 1B (PROJECT_SPEC.md dated change, architecture.md §11, D21); owner answers to Q1–Q20 are written into architecture.md §13; light theme only (D22); one sign-in failure message for every case (architecture.md §5.4); check holds follow Regulation CC's $275 next-day amount (E5, §7); MEM-010 (demo inbox) added to feature_list.json.

Repo contents at the start of 1A: the create-next-app scaffold (Next 16.5.1, React 19.3.1, Tailwind v4 still installed), Phase 0 docs, feature_list.json (all `passes: false`), init.sh (not yet working end to end), .gitignore, .env.example, .claude/settings.json (attribution trailer off). The owner created `.env.local` (never opened by Claude).

Environment: git 2.54.0, Docker 29.10.1, Node 22.16.0, npm 11.7.0, gitleaks 8.30.1. Remote `origin` = github.com/opulencedeveloper/stallioncrestcu (public). Disk: 31 GB free at the start of 1A.

## Decisions
Approved: D1–D20 (architecture.md §12), C1–C11 (CONVENTIONS.md §17). New in 1A: D21 Phase 1 split, D22 light theme only until Phase 7, D23 CSP style attributes and D24 cacheComponents (both recorded after browser tests in 1A).

## Phase 1A plan (tasks from the owner's prompt)
3 init.sh end to end · 4 project setup, Tailwind removed, versions pinned, D24 · 5 server foundation · 6 MUI theme + money utils · 7 root layout, banner, noindex · 8 landing + about pages · 9 proxy.ts CSP/CSRF/guards, D23 · 10 member auth + demo inbox · 11 seed · 12 Vitest unit/API + DB guards + money snapshot · 13 walkthrough ×4 · 14 design checks · 15 speed · 16 feature_list.json

## Next step
Continue Phase 1A from the first unfinished task above. Phase 1B (TOTP, lockout, reset, sessions list, new-device alerts, staff) starts only after the owner reviews 1A.
