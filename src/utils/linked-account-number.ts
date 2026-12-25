// The account numbers at other banks this app takes, for the browser and
// the server alike. Any US bank, typed by the member (owner, 2026-12-25):
// a 9-digit routing number and an account number of 4 to 17 digits. The
// number is sealed for the member (D94); the routing number is never kept.
const ACCOUNT_NUMBER = /^\d{4,17}$/;
const ROUTING_NUMBER = /^\d{9}$/;

const withoutGaps = (text: string) => text.replace(/[\s-]/g, "");

// The digits, or null for anything else. Spaces and dashes people paste
// along are dropped.
export function linkedAccountDigits(text: string): string | null {
  const digits = withoutGaps(text);
  return ACCOUNT_NUMBER.test(digits) ? digits : null;
}

// The 9 digits, or null.
export function routingDigits(text: string): string | null {
  const digits = withoutGaps(text);
  return ROUTING_NUMBER.test(digits) ? digits : null;
}
