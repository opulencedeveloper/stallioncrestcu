// "No limit" (owner, 2026-12-25: deposits are unlimited in this test app).
// Still a number, so every sum stays a whole, safe number of cents:
// $1,000,000,000.00, more than anyone will type.
export const NO_LIMIT_CENTS = 100_000_000_000;

export const isNoLimit = (cents: number) => cents >= NO_LIMIT_CENTS;
