// Money is integer cents everywhere (MONEY RULES). These helpers never
// divide or multiply by 100 as floats: they split and join digit strings.

const MINUS = "−";
const groupDollars = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0, useGrouping: true });

export type SignDisplay = "auto" | "always" | "never";

// 123456 → "$1,234.56"; -1234 → "−$12.34"; with sign "always", 4000 → "+$40.00".
export function formatCents(cents: number, { sign = "auto" }: { sign?: SignDisplay } = {}): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError("formatCents expects an integer number of cents");
  const negative = cents < 0;
  const abs = BigInt(Math.abs(cents));
  const dollars = abs / BigInt(100);
  const remainder = abs % BigInt(100);
  const body = `$${groupDollars.format(dollars)}.${remainder.toString().padStart(2, "0")}`;
  if (sign === "never") return body;
  if (negative) return `${MINUS}${body}`;
  if (sign === "always" && cents > 0) return `+${body}`;
  return body;
}

// "1,234.5" → 123450; "$12" → 1200; ".05" → 5. Null for anything else:
// negatives, more than two decimals, letters, badly placed commas, or
// amounts beyond the safe integer range.
export function parseDollarsToCents(input: string): number | null {
  const text = input.trim().replace(/^\$/, "").trim();
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d{0,2})?$/.test(text) || text === "" || text === ".") return null;
  const [wholeRaw, fraction = ""] = text.split(".");
  const whole = (wholeRaw ?? "").replace(/,/g, "") || "0";
  const digits = `${whole}${fraction.padEnd(2, "0")}`.replace(/^0+(?=\d)/, "");
  const cents = Number(digits);
  return Number.isSafeInteger(cents) ? cents : null;
}

// 123450 → "1234.50", as a person would type it.
export function centsToInput(cents: number): string {
  return formatCents(cents, { sign: "never" }).replace(/[$,]/g, "");
}

// Basis points: 200 → "2.00%".
export function formatRate(bps: number): string {
  if (!Number.isSafeInteger(bps) || bps < 0) throw new RangeError("formatRate expects whole basis points");
  const digits = String(bps).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}%`;
}
