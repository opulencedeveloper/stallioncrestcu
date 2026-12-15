// Cells a spreadsheet would run as a formula start with one of these. An
// apostrophe in front makes them text.
const FORMULA_START = /^[=+\-@\t\r]/;

class Csv {
  // Text from people: made safe, then quoted when it has to be.
  public text(value: string) {
    const safe = FORMULA_START.test(value) ? `'${value}` : value;
    return /[",\r\n]|^\s|\s$/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }

  // 123456 → "1234.56", -5 → "-0.05". Digits only, never a float.
  public amount(cents: number) {
    if (!Number.isSafeInteger(cents)) throw new RangeError("amount expects an integer number of cents");
    const digits = String(Math.abs(cents)).padStart(3, "0");
    return `${cents < 0 ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
  }

  // RFC 4180: CRLF after every line.
  public file(rows: string[][]) {
    return rows.map((row) => `${row.join(",")}\r\n`).join("");
  }
}

export const csv = new Csv();
