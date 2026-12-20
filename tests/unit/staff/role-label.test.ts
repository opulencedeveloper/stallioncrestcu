import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { StaffRole as ServerStaffRole } from "@/lib/server/staff/enum";
import { staffRoleLabel } from "@/resources/staff";
import { StaffRole } from "@/utils/enum";

// Phase 7A task 1b (owner, 2026-12-20): compliance_admin is shown as
// "Manager" everywhere users read a role. Label only: the stored value stays
// compliance_admin (audit records, seed, permissions, role tests).

function filesUnder(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

// What a file says to people: its code without comments. The stored value
// is allowed only as a value (an enum member's string), never as words.
function wordsOf(file: string) {
  return fs
    .readFileSync(file, "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
    .replace(/=\s*"compliance_admin"/g, "");
}

describe('the "Manager" label (Phase 7A, owner 2026-12-20)', () => {
  it("one function names every role, and compliance_admin is Manager", () => {
    expect(staffRoleLabel(StaffRole.ComplianceAdmin)).toBe("Manager");
    expect(staffRoleLabel(StaffRole.Teller)).toBe("Teller");
    expect(staffRoleLabel(StaffRole.Support)).toBe("Support");
  });

  it("the stored value is unchanged", () => {
    expect(StaffRole.ComplianceAdmin).toBe("compliance_admin");
    expect(ServerStaffRole.ComplianceAdmin).toBe("compliance_admin");
  });

  it('nothing users see says "compliance admin", in copy, components, pages or emails', () => {
    const dirs = ["src/resources", "src/components", "src/app", "src/lib/server/email", "src/lib/server/notification"].map((dir) => path.resolve(dir));
    const found = dirs
      .flatMap(filesUnder)
      .filter((file) => !file.includes(`${path.sep}api${path.sep}`))
      .flatMap((file) => wordsOf(file).split("\n").filter((line) => /compliance[ _-]?admin/i.test(line)).map((line) => `${path.relative(process.cwd(), file)}: ${line.trim()}`));
    expect(found).toEqual([]);
  });

  it("every message the server sends to people is free of it too", () => {
    const found = filesUnder(path.resolve("src/lib/server"))
      .flatMap((file) => wordsOf(file).split("\n").filter((line) => /["'`][^"'`]*compliance[ _-]?admin[^"'`]*["'`]/i.test(line) && !/"compliance_admin"/.test(line)).map((line) => `${path.relative(process.cwd(), file)}: ${line.trim()}`));
    expect(found).toEqual([]);
  });
});
