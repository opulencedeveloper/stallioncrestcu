# Phase 4B final set on 430a36e, stopped (kept as a record)

Started as the five-run set (dev-phone, dev-desktop, prod-phone, prod-desktop, prod-tablet). Stopped by Claude at about 20:23 UTC during prod-phone, because the owner decided (2026-12-18) that walkthroughs run on the production build only, phone and desktop: no dev-mode runs and no tablet run. It is not the final set.

Counted from the results files in this folder:

| Run | 1A | 1B | 2 | 3 | 4A | 4B | Console errors | CSP violations | ledger:verify |
|---|---|---|---|---|---|---|---|---|---|
| dev-phone | 31/31 | 17/17 | 18/18 | 22/22 | 24/24 | 23/23 | 0 | 0 | OK |
| dev-desktop | 31/31 | 17/17 | 18/18 | 22/22 | 24/24 | 23/23 | 0 | 0 | OK |
| prod-phone | 31/31 | 17/17 | 18/18 | 21/22 | not run | not run | 0 | 0 | not run |

The one prod-phone step marked failed (phase 3, "Move money while loading…", started 20:22:58 UTC) ended with "Target page, context or browser has been closed" 3.5 seconds later: the moment the set was stopped. prod-desktop and prod-tablet never started.
