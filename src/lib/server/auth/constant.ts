// US state and territory codes accepted in the address. Mirrored in
// src/constants/member.ts for the sign-up form.
export const US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY", "PR", "GU", "VI", "AS", "MP",
] as const;

// The one message for every failed sign-in: wrong password, unknown email,
// unverified-with-wrong-password or locked (architecture.md §5.4).
export const SIGN_IN_FAILURE_MESSAGE = "Email or password is incorrect.";

// The same for a failed identity check and a number that has a membership
// already, so nobody learns that a number is in use (D96).
export const NOT_OPENED_MESSAGE = "We can't open your membership online with these details.";

export const VERIFY_FAILURE_MESSAGE = "That code is incorrect or has expired. Check it, or request a new code.";

// The same for a new address and one that already has a membership, also
// when the email couldn't be sent (D48).
export const SIGN_UP_SENT_MESSAGE = "We sent a 6-digit code to your email.";

export const EMAIL_NOT_SENT_MESSAGE = "We couldn't send the email with your code. Send it again in a moment.";

export const RESEND_MESSAGE =
  "If a membership application is waiting for this email, we sent it a new 6-digit code.";

// The same for a wrong code, a used one and a locked sign-in, so the last
// sentence is always there.
export const MFA_FAILURE_MESSAGE =
  "That code didn't work. Wait for a new one and try again. After several wrong codes, sign-in is blocked for 15 minutes.";

// The same for every address, also when sending fails (D48). Mirrored in
// src/resources/auth.ts.
export const FORGOT_PASSWORD_MESSAGE = "If this email belongs to a member, we sent it a 6-digit code.";

export const RESET_FAILURE_MESSAGE = "That code is incorrect or has expired. Check it, or request a new code.";

// Turning two-factor on or off and replacing recovery codes.
export const CONFIRM_FAILURE_MESSAGE =
  "That didn't match. Check your password and code and try again. After several wrong tries, wait 15 minutes.";
