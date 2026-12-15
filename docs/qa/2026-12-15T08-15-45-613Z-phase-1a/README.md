# Phase 1A walkthrough, 2026-12-15T08-15-45-613Z: not clean, stopped early

First run at full network speed. It was stopped during prod-desktop because dev-phone and prod-phone had each failed one step, "Links between the sign-in and sign-up pages and the logo work"; the step after it in the same group did not run.

Cause: the test, not the app. The auth layout check added that day found the brand sentence by its text, which is in the page twice (large-screen panel and tablet strip), so on phones the check itself errored. It now counts only the copies on screen.

Counts are in the results files (one per run that started). prod-tablet never started. Not used as a result for the phase.

prod-desktop shows "Header links open real pages and Back returns" as failed ("Test ended"): that is the moment the run was stopped, with the browser closing mid-step.
