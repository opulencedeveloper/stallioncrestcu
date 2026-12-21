// Identity numbers for tests and walkthroughs: only ones src/utils/ssn.ts
// accepts, none of which can belong to anyone (D93). Each caller has its own
// middle pair, so two of them never draw the same one.
const TAKEN = "9001"; // fails the identity check (D96)

// "9AA-GG-SSSS" for the nth number of a pair from 20 to 27.
export function numberedSsn(n: number, pair = 24): string {
  const area = 900 + (Math.floor(n / 9998) % 100);
  const serial = String((n % 9998) + 1).padStart(4, "0");
  return `${area}-${pair}-${serial === TAKEN ? "9999" : serial}`;
}

// Every number the tests of this file typed, in both forms: the scans
// search for them.
export const typedNumbers = new Set<string>();
export function typed(number: string): string {
  typedNumbers.add(number).add(number.replace(/-/g, ""));
  return number;
}

let counter = 0;
export function nextSsn(): string {
  counter += 1;
  return typed(numberedSsn(counter));
}

// Passes the rule and fails the identity check.
export const failingSsn = (area = 912) => typed(`${area}-24-${TAKEN}`);
