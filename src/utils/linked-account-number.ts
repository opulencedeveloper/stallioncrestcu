// The account numbers at other banks this app takes (architecture.md D100),
// for the browser and the server alike. This is a student project: the only
// banks are its own invented ones (config.linkedAccounts.banks), whose routing
// numbers can't be a real bank's, and their account numbers have a shape of
// their own, 12 digits starting with 99. A real person's bank details must
// never be stored, so there is no argument, setting or variable that changes
// this, and there must never be one.
const ACCOUNT_NUMBER = /^99\d{10}$/;
const ROUTING_NUMBER = /^\d{9}$/;

const withoutGaps = (text: string) => text.replace(/[\s-]/g, "");

// The 12 digits, or null for anything else. Spaces and dashes people paste
// along are dropped.
export function linkedAccountDigits(text: string): string | null {
  const digits = withoutGaps(text);
  return ACCOUNT_NUMBER.test(digits) ? digits : null;
}

// The 9 digits, or null. Which bank they belong to is looked up in the list.
export function routingDigits(text: string): string | null {
  const digits = withoutGaps(text);
  return ROUTING_NUMBER.test(digits) ? digits : null;
}
