import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";
import { auditService } from "../src/lib/server/audit/service";
import { StaffRole } from "../src/lib/server/staff/enum";
import { staffService } from "../src/lib/server/staff/service";

// The seeded staff's names. Ordinary names: nothing users see may call a
// person a sample, a placeholder or a mockup (owner, 2026-12-21).
export const STAFF_NAMES: Record<StaffRole, string> = {
  [StaffRole.ComplianceAdmin]: "Morgan Hale",
  [StaffRole.Teller]: "Casey Brennan",
  [StaffRole.Support]: "Taylor Quinn",
};

// The names they had before 2026-12-21.
const OLD_STAFF_NAMES: Record<StaffRole, string> = {
  [StaffRole.ComplianceAdmin]: "Morgan Sample",
  [StaffRole.Teller]: "Casey Placeholder",
  [StaffRole.Support]: "Taylor Mockup",
};

// A seeded staff member who still has the old name gets the new one, with
// an audit record. True when it changed now; any other name stays.
export async function correctStaffName(staffId: string, role: StaffRole): Promise<boolean> {
  if (!(await staffService.replaceName(staffId, OLD_STAFF_NAMES[role], STAFF_NAMES[role]))) return false;
  await auditService.record({
    actor: { type: AuditActorType.System },
    action: AuditAction.SeedStaffNameCorrected,
    outcome: AuditOutcome.Success,
    target: { type: AuditTargetType.Staff, id: staffId },
    details: { field: "name" },
  });
  return true;
}
