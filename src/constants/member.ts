// Mirror src/lib/server/member/identity-fields.ts and config.members.
export const OCCUPATION_MAX_LENGTH = 60;
export const OCCUPATION_PATTERN = /^\p{L}[\p{L}\p{M} .,'&/()-]*$/u;

// Mirrors US_STATE_CODES in src/lib/server/auth/constant.ts.
export const US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY", "PR", "GU", "VI", "AS", "MP",
] as const;
