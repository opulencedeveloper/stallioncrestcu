// Owner, 2026-12-21: nothing users see describes the product, its money or
// its data as a test, a sample, simulated, fake, made up, mock, dummy,
// fictional, fictitious, invented, practice or pretend, or says it isn't
// real. Whole words, any case. The footer line ("Student project. Not a
// real financial institution.") is the one exception (SAFE-001, SAFE-002):
// callers take it out before testing. Used by the unit safeguard test and
// by the walkthrough's check of every page.
export const BANNED_UI_WORDS =
  /\b(tests?|testing|samples?|simulated|simulations?|simulate|fake|made[- ]up|mock|mocks|mocked|dummy|fictional|fictitious|invented|practice|pretend)\b|\bnot (a )?real\b|\bisn't real\b|\bno real\b/i;

// Owner, 2026-12-21 (Phase 7C): the product is Tavren Holt. Nothing users see
// says the old name, or "crest" or "shield" (the old mark). Whole words, any
// case, so the internal names that still hold the old name run together
// (the databases stallioncrestcu_*, the token issuer and key labels
// stallioncrestcu, docs/architecture.md §2) never match.
export const OLD_NAME_WORDS = /\b(stallion|crest|shield)s?\b/i;
