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

// The second Manager (Phase 7C, D111): an ordinary name, as the others.
export const SECOND_MANAGER_NAME = "Avery Lindqvist";

export type SecondManagerPlan = { make: false; missing: string[] } | { make: true; email: string; password: string };

// Whether to make the second Manager, from SEED_ADMIN_2_EMAIL and
// SEED_ADMIN_2_PASSWORD. Neither: skipped, naming both. Only one, or an
// email another seeded account has: the seed stops. Messages name
// variables, never a value.
export function planSecondManager(given: { prefix: string; email: string | null; password: string | null }, otherEmails: string[]): SecondManagerPlan {
  const names = { email: `${given.prefix}_EMAIL`, password: `${given.prefix}_PASSWORD` };
  if (!given.email && !given.password) return { make: false, missing: [names.email, names.password] };
  if (!given.email || !given.password) {
    const [set, missing] = given.email ? [names.email, names.password] : [names.password, names.email];
    throw new Error(`${set} is set but ${missing} is not: set both to make a second Manager, or neither`);
  }
  const email = given.email.toLowerCase();
  if (otherEmails.some((other) => other.trim().toLowerCase() === email)) {
    throw new Error(`${names.email} is the email of another seeded account: give the second Manager an email of their own`);
  }
  return { make: true, email: given.email, password: given.password };
}

// Makes the second Manager (a compliance_admin, two-factor set up at first
// sign-in, a public id and seed.staff.created, as the first) unless that
// email already has a staff account: then nothing changes.
export async function seedSecondManager(email: string, hashPassword: () => Promise<string>): Promise<"created" | "already present"> {
  if (await staffService.findByEmail(email)) return "already present";
  const staff = await staffService.create({ name: SECOND_MANAGER_NAME, email, role: StaffRole.ComplianceAdmin, passwordHash: await hashPassword() });
  await auditService.record({
    actor: { type: AuditActorType.System },
    action: AuditAction.SeedStaffCreated,
    outcome: AuditOutcome.Success,
    target: { type: AuditTargetType.Staff, id: staff.id },
    details: { role: StaffRole.ComplianceAdmin },
  });
  return "created";
}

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
