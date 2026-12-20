# Outside reference: a design-language analysis (record only)

These two files are kept as a record of where the Phase 7A design language came from (owner decision, 2026-12-21).

- **Source:** github.com/VoltAgent/awesome-design-md, folder `design-md/revolut`, commit `f263c872e7ca1d41581cfee762df0017ce9018cc`. Fetched from raw.githubusercontent.com at that commit on 2026-12-21, unchanged.
- **Licence:** MIT, in [LICENSE](LICENSE) beside it (the repository's own licence file at the same commit).
- **What it is:** an outside analysis of a fintech's public marketing pages, written by the authors of that repository (its own README calls it a "Revolut Inspired Design System Analysis"). It is not that company's material, and nothing here comes from that company.
- **How it is used:** for design language only (two-mode full-bleed bands, oversized display type, pill buttons, rounded cards, flat surfaces). Never the brand: no name, logo, wordmark, copy, plan names, plan cards, card art, app-store tiles, colours or photos of it appear in the app.
- **Not the source of truth.** [docs/design.md](../../design.md) §13 is: it says what was taken, what was not (R13 onwards), and where our own rules win (48 px targets, the 3:1 input outline, gold with dark text only, the footer line).
- Nothing in `src`, `public` or `tests` imports or reads this folder (a safeguard test checks it).
