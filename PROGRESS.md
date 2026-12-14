# PROGRESS

## Current state (2026-12-15)
**Phase 0 complete; waiting for the owner's review.** No app code has been written. Do not start Phase 1 until the owner approves CONVENTIONS.md, docs/architecture.md and docs/design.md.

Repo contents: the create-next-app scaffold (Next 16.5.1, React 19.3.1, Tailwind v4 still installed), PROJECT_SPEC.md (saved by the owner, verified against the brief), Phase 0 docs, feature_list.json (all `passes: false`), init.sh (written, not yet working end to end: there is no docker-compose.yml or app scripts yet), .gitignore, .env.example, .claude/settings.json (attribution trailer off).

Environment checked: git 2.54.0, Docker 29.10.1, Node 22.16.0, npm 11.7.0, gitleaks 8.30.1. Remote `origin` = github.com/opulencedeveloper/stallioncrestcu. Disk: ~15 GiB free (93% used): see owner question 19.

## Decisions made in Phase 0 (all pending owner approval)
See docs/architecture.md §12 (D1–D20) and CONVENTIONS.md §17 (C1–C11). Highlights: Demo ID instead of SSN; card last4 only; routing 990000001 (verified to fail the ABA checksum); journals + ledger_entries + versioned cached balances; DB-backed sessions with rotating refresh tokens; argon2id; Joi rejects unknown fields; MUI only (remove Tailwind); Mongo-backed rate limits; GridFS for check images; test-only demo clock.

## Open owner questions
docs/architecture.md §13 (Q1–Q20). Most important before Phase 1: Q1 deployment/scheduler, Q2 rate limits, Q7 staff accounts, Q8 repo visibility, Q9 database names, Q10 demo inbox, Q11 remove Tailwind, Q19 disk space.

## Next step
After approval: Phase 1 (Foundation). First task: make `init.sh` work end to end (docker-compose.yml with `mongo:8` single-node replica set bound to 127.0.0.1, replica-set init, npm scripts), then the rest of Phase 1 in docs/architecture.md §11.
