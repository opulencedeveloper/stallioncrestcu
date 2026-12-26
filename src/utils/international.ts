// Transfers abroad (owner, 2026-12-25), for the browser and the server
// alike: the IBAN and SWIFT code as the member typed them, and what the
// recipient gets at a fixed rate. Nothing here is looked up anywhere.

const withoutGaps = (text: string) => text.replace(/[\s-]/g, "").toUpperCase();

// ISO 13616: two letters of the country, two check digits, then letters and
// digits, with a length of its own per country. Null when anything is off.
export function ibanOf(text: string, country: string, length: number): string | null {
  const iban = withoutGaps(text);
  if (iban.length !== length || !iban.startsWith(country) || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return null;
  // Moved round and read as one number, it leaves 1 when divided by 97.
  const digits = [...`${iban.slice(4)}${iban.slice(0, 4)}`].map((char) => (/\d/.test(char) ? char : String(char.charCodeAt(0) - 55))).join("");
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1 ? iban : null;
}

// Where there are no IBANs (China): the account number, 8 to 30 digits.
export const ACCOUNT_DIGITS = { min: 8, max: 30 };
export function accountNumberOf(text: string): string | null {
  const number = withoutGaps(text);
  return new RegExp(`^\\d{${ACCOUNT_DIGITS.min},${ACCOUNT_DIGITS.max}}$`).test(number) ? number : null;
}

// The recipient's account: an IBAN where the country has them, else the
// account number.
export const recipientAccountOf = (text: string, country: { code: string; ibanLength: number | null }) =>
  country.ibanLength === null ? accountNumberOf(text) : ibanOf(text, country.code, country.ibanLength);

// ISO 9362: 4 letters of the bank, 2 of the country, 2 of the place and an
// optional branch of 3. Null when anything is off.
export function swiftOf(text: string, country: string): string | null {
  const swift = withoutGaps(text);
  return /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(swift) && swift.slice(4, 6) === country ? swift : null;
}

// "••••4021": the last 4 only, of an IBAN or an account number.
export const maskIban = (iban: string) => `••••${iban.slice(-4)}`;

// What the recipient gets for an amount in US cents, in the smallest unit
// of their currency, at a rate in millionths. Rounded to the nearest unit.
export const recipientAmountMinor = (amountCents: number, rateMicros: number) => Math.round((amountCents * rateMicros) / 1_000_000);

// "£79.00", "R$545.00": in the recipient's currency.
export const formatForeign = (minor: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);
