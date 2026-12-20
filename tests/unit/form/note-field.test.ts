import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NoteField from "@/components/shared/NoteField";

// Phase 6B task 1b: a focused multi-line field shows only its cursor line
// in Chromium, so the rest of its frame could stay under the footer line or
// the bottom bars on a phone. The whole-frame fix (6A, the hold note) lives
// in one shared piece, NoteField, and every multi-line field is one.
const ROOT = path.resolve(__dirname, "../../../src");
const SHARED = path.join(ROOT, "components/shared/NoteField.tsx");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("multi-line note fields (Phase 6B task 1b)", () => {
  it("no component but NoteField makes a multi-line field itself", () => {
    const offenders = files(path.join(ROOT, "components"))
      .filter((file) => file !== SHARED)
      .filter((file) => /\bmultiline\b|<TextareaAutosize|<textarea/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(ROOT, file));
    expect(offenders).toEqual([]);
  });

  it("NoteField is multi-line and scrolls its whole frame into view on focus", () => {
    const source = readFileSync(SHARED, "utf8");
    expect(source).toMatch(/\bmultiline\b/);
    expect(source).toMatch(/onFocus/);
    expect(source).toMatch(/closest\("\.MuiOutlinedInput-root"\)/);
    expect(source).toMatch(/scrollIntoView\(\{ block: "nearest" \}\)/);
    const html = renderToStaticMarkup(createElement(NoteField, { id: "x-note", label: "Note for staff", value: "", onChange: () => undefined, maxLength: 500, testId: "x-note" }));
    expect(html).toContain("<textarea");
    expect(html).toContain('maxLength="500"');
    expect(html).toContain('data-testid="x-note"');
  });

  it("the notes of the staff screens all use it", () => {
    for (const [file, testId] of [
      ["components/staff/members/PlaceHoldPage.tsx", "hold-note"],
      ["components/staff/members/StaffActionDialog.tsx", "action-note"],
      ["components/staff/check-deposits/StaffCheckDepositPage.tsx", "staff-note"],
    ]) {
      const source = readFileSync(path.join(ROOT, file), "utf8");
      expect(source, file).toMatch(/<NoteField\b/);
      expect(source, file).toContain(`testId="${testId}"`);
    }
  });
});
