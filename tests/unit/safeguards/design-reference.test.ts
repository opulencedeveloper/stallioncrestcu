import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Phase 7A guardrails (design.md §13, D82): the outside reference gives a
// design language only, never its brand. Nothing in src or public carries
// its name, its font, its plan names or its copy, and no app or test file
// reads docs/reference.

function filesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

const rel = (file: string) => path.relative(process.cwd(), file);
const appFiles = [...filesUnder(path.resolve("src")), ...filesUnder(path.resolve("public"))];
const codeFiles = [...appFiles, ...filesUnder(path.resolve("tests"))].filter((file) => file !== __filename);

// Plan names are words with other meanings, so they are matched as whole
// capitalised words, as a plan's name is written.
const banned = [/revolut/i, /aeonik/i, /\b(Standard|Plus|Premium|Metal|Ultra)\b/, /Banking\s*&\s*Beyond/i, /70\+?\s*million/i];

describe("no trace of the design reference's brand", () => {
  it("scans the app's source and public files", () => {
    expect(appFiles.length).toBeGreaterThan(100);
  });

  it.each(appFiles.map((file) => [rel(file)]))("%s has none of its name, font, plans or copy", (file) => {
    const text = fs.readFileSync(path.resolve(file), "latin1");
    for (const pattern of banned) expect(pattern.exec(text)?.[0] ?? null, String(pattern)).toBeNull();
  });

  it("no file in src, public or tests reads docs/reference", () => {
    const readers = codeFiles.filter((file) => /docs[/\\]reference|revolut-design-md/.test(fs.readFileSync(file, "latin1"))).map(rel);
    expect(readers).toEqual([]);
  });
});
