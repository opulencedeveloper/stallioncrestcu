import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));

describe("text colours (design.md §2)", () => {
  // MUI 9 ignores a palette path in the `color` prop without a word, and the
  // text stays black: "textSecondary" is the name it knows. In `sx` the path
  // is right.
  it("no component passes a palette path as its color prop", () => {
    const wrong = files("src").filter((file) => file.endsWith(".tsx") && /\scolor="[a-z]+\.[a-z]+"/i.test(fs.readFileSync(file, "utf8")));
    expect(wrong).toEqual([]);
  });
});
