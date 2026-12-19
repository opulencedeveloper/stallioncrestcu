import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// D56: the card is our own; no real card network is named anywhere.
const NETWORKS = /\b(visa|master ?card|american express|amex|discover|maestro|unionpay|jcb|diners club|interac)\b/i;

function filesUnder(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : /\.(tsx?|css|json|svg)$/.test(entry.name) ? [full] : [];
  });
}

describe("no card network (D56)", () => {
  it("is named in src or public", () => {
    const files = [...filesUnder(path.resolve("src")), ...filesUnder(path.resolve("public"))];
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) expect(NETWORKS.exec(fs.readFileSync(file, "utf8"))?.[0] ?? null, file).toBeNull();
  });
});
