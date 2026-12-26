import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { Permission, StaffRole } from "@/lib/server/staff/enum";
import { staffService } from "@/lib/server/staff/service";

// Each row of the table in architecture.md §6, and the permission it stands
// for. The audit row says "own actions" or "all", so it is two permissions.
const ROWS: [string, Permission][] = [
  ["Look up members, view balances and history (read-only)", Permission.MembersRead],
  ["Place / release holds", Permission.HoldsManage],
  ["Review check deposits (approve/reject)", Permission.CheckDepositsReview],
  ["Lock / unlock member sign-in", Permission.MembersLock],
  ["Revoke a member's sessions", Permission.MemberSessionsRevoke],
  ["Request a reversal", Permission.ReversalsRequest],
  ["Approve a reversal (second approver, never the requester)", Permission.ReversalsApprove],
  ["Resolve disputes, post provisional credit", Permission.DisputesResolve],
  ["Open the staff console and view own staff profile (D29)", Permission.StaffHome],
  // Phase 7C (D104).
  ["Post or request a cash deposit or withdrawal at the counter (Phase 7C)", Permission.CashPost],
  ["Approve a cash request (second person, a Manager, never the requester; Phase 7C)", Permission.CashApprove],
  // Owner, 2026-12-25.
  ["Add past activity to a member's history (owner, 2026-12-25)", Permission.PastActivityPost],
  // Owner, 2026-12-26.
  ["Delete a member (owner, 2026-12-26)", Permission.MembersDelete],
];
const ROLES = [StaffRole.Teller, StaffRole.Support, StaffRole.ComplianceAdmin];

function table() {
  const doc = readFileSync("docs/architecture.md", "utf8");
  const section = doc.slice(doc.indexOf("## 6. Roles and permissions"), doc.indexOf("## 7."));
  const rows = section.split("\n").filter((line) => line.startsWith("|")).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
  expect(rows[0]).toEqual(["Permission", "member", ...ROLES]);
  return new Map(rows.slice(2).map(([name, member, ...cells]) => [name, { member, cells }]));
}

describe("roles and permissions (STAFF-001, architecture.md §6)", () => {
  it("every role against every permission in the §6 table", () => {
    const rows = table();
    const expected = new Map<Permission, boolean[]>();
    for (const [name, permission] of ROWS) {
      const row = rows.get(name);
      expect(row, name).toBeDefined();
      expect(row!.cells.every((cell) => ["", "✓"].includes(cell)), name).toBe(true);
      expected.set(permission, row!.cells.map((cell) => cell === "✓"));
    }
    const audit = rows.get("View audit log")!.cells;
    expected.set(Permission.AuditReadOwn, audit.map((cell) => cell === "own actions"));
    expected.set(Permission.AuditReadAll, audit.map((cell) => cell === "✓ all"));

    // Nothing in the enum without a row, no row without a permission.
    expect([...expected.keys()].sort()).toEqual(Object.values(Permission).sort());
    expect(rows.size).toBe(ROWS.length + 3); // + audit log, the member row, the balance row
    for (const [permission, cells] of expected) {
      ROLES.forEach((role, i) => expect(staffService.can(role, permission), `${role} ${permission}`).toBe(cells[i]));
    }
  });

  it("no permission to set or edit a balance exists, for anyone", () => {
    const row = table().get("Set or edit any balance")!;
    expect([row.member, ...row.cells]).toEqual(Array(4).fill("✗ never"));
    for (const [name, value] of Object.entries(Permission)) expect(`${name} ${value}`).not.toMatch(/balance|money|amount|ledger|adjust/i);
    for (const permission of Object.values(config.staff.rolePermissions).flat()) expect(Object.values(Permission)).toContain(permission);
  });

  it("an unknown role can do nothing", () => {
    for (const permission of Object.values(Permission)) expect(staffService.can("member" as StaffRole, permission)).toBe(false);
  });
});
