const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function hundreds(n: number): string {
  const parts: string[] = [];
  if (n >= 100) parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
  const rest = n % 100;
  if (rest >= 20) parts.push(`${TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${ONES[rest % 10]}` : ""}`);
  else if (rest) parts.push(ONES[rest]);
  return parts.join(" ");
}

function words(n: number): string {
  if (n === 0) return "zero";
  const [thousands, rest] = [Math.floor(n / 1000), n % 1000];
  return [thousands && `${hundreds(thousands)} thousand`, rest && hundreds(rest)].filter(Boolean).join(" ");
}

// An amount as a check spells it: "One thousand two hundred and 00/100".
export function amountInWords(amountCents: number): string {
  const text = words(Math.floor(amountCents / 100));
  return `${text[0].toUpperCase()}${text.slice(1)} and ${String(amountCents % 100).padStart(2, "0")}/100`;
}
