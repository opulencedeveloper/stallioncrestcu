// The Social Security numbers this app accepts (architecture.md D93), for
// the browser and the server alike. This is a student project, so a real
// person's number must never be typed in, sent or stored: only numbers that
// can't belong to anyone pass. There is no argument, setting or variable
// that changes this, and there must never be one.
//
// 1. Three well-known specimen numbers: 078-05-1120 was printed on cards
//    sold with wallets and then voided by the Social Security
//    Administration, 219-09-9999 was the made-up number on a 1940
//    government pamphlet, and 123-45-6789 is the usual placeholder.
// 2. First digit 9: the administration has never assigned such a number
//    (POMS RM 10201.035). The IRS does use 9 for taxpayer numbers, told
//    apart by digits 4 and 5: ITINs 50-65, 70-88, 90-92 and 94-99, ATINs
//    93, its own numbers 01-10, 17-19, 28-29, 37-39, 49, 66 and 89. The
//    pairs 20 to 27 are none of these.
const SPECIMEN_NUMBERS = ["123456789", "078051120", "219099999"];
const NEVER_ISSUED = /^9\d{2}2[0-7](?!0000)\d{4}$/;
const TYPED = /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/;

export enum SsnCheck {
  Accepted = "accepted",
  Incomplete = "incomplete",
  Refused = "refused",
}

// The 9 digits, or null when the text isn't 9 digits with or without dashes.
export function ssnDigits(text: string): string | null {
  const typed = text.trim();
  return TYPED.test(typed) ? typed.replace(/-/g, "") : null;
}

export function checkSsn(text: string): SsnCheck {
  const digits = ssnDigits(text);
  if (!digits) return SsnCheck.Incomplete;
  return SPECIMEN_NUMBERS.includes(digits) || NEVER_ISSUED.test(digits) ? SsnCheck.Accepted : SsnCheck.Refused;
}

// Many people will type a specimen number, so any number of memberships may
// hold one (D96).
export const isSpecimenSsn = (digits: string) => SPECIMEN_NUMBERS.includes(digits);

// "123-45-6789" while it is typed: digits only, at most 9.
export function formatSsn(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 9);
  return [digits.slice(0, 3), digits.slice(3, 5), digits.slice(5)].filter(Boolean).join("-");
}

// The same while the caret is somewhere in the text: it stays after the
// digit it was after, whatever dashes come or go. Null when a tenth digit is
// typed or pasted, which changes nothing.
export function formatSsnAt(text: string, caret: number): { value: string; caret: number } | null {
  if (text.replace(/\D/g, "").length > 9) return null;
  const value = formatSsn(text);
  const before = text.slice(0, caret).replace(/\D/g, "").length;
  return { value, caret: formatSsn(value.replace(/\D/g, "").slice(0, before)).length };
}

// All anyone ever sees of a number again.
export const maskedSsn = (last4: string) => `•••-••-${last4}`;
