import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";
import { auditService } from "../src/lib/server/audit/service";
import config from "../src/lib/server/config";
import { password as passwords } from "../src/lib/server/utils/password";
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

// A password the seed accepts: the app's own length and common-password
// rules. The message names the variable, never the value.
export function checkPassword(value: string, variable: string) {
  const { minLength, maxLength, commonPasswords } = config.password;
  if (value.length < minLength || value.length > maxLength || commonPasswords.includes(value.toLowerCase())) {
    throw new Error(`${variable} must be ${minLength}-${maxLength} characters and not a common password`);
  }
}

// The staff accounts from SEED_ADMIN, SEED_TELLER, SEED_SUPPORT and, when
// both are set, SEED_ADMIN_2 (D111). Every variable is judged before anything
// is written. Existing staff keep their password and two-factor; only a
// missing public id or an old name is put right. Returns one line each, for
// the terminal: names and roles, never an email or a password.
export async function seedStaffAccounts(otherEmails: string[] = []): Promise<string[]> {
  const lines: string[] = [];
  const staffCredentials = config.seed.staff;
  staffCredentials.forEach((c) => checkPassword(c.password, `${c.prefix}_PASSWORD`));
  const second = planSecondManager(config.seed.secondManager, [...otherEmails, ...staffCredentials.map((c) => c.email)]);
  if (second.make) checkPassword(second.password, `${config.seed.secondManager.prefix}_PASSWORD`);
  for (const { role, email, password } of staffCredentials) {
    const existing = await staffService.findByEmail(email);
    if (existing) {
      // Staff from before Phase 6B: a public id for the audit viewer (D78).
      const issued = await staffService.ensurePublicId(existing.id);
      if (issued) {
        await auditService.record({ actor: { type: AuditActorType.System }, action: AuditAction.StaffPublicIdIssued, outcome: AuditOutcome.Success, target: { type: AuditTargetType.Staff, id: existing.id } });
      }
      const renamed = await correctStaffName(existing.id, role);
      const changes = [issued && "staff id issued", renamed && "name corrected"].filter(Boolean).join(", ");
      lines.push(`Staff ${role}: already present, ${changes || "left unchanged"}`);
      continue;
    }
    const staff = await staffService.create({ name: STAFF_NAMES[role], email, role, passwordHash: await passwords.hash(password) });
    await auditService.record({
      actor: { type: AuditActorType.System },
      action: AuditAction.SeedStaffCreated,
      outcome: AuditOutcome.Success,
      target: { type: AuditTargetType.Staff, id: staff.id },
      details: { role },
    });
    lines.push(`Staff ${role}: created (${STAFF_NAMES[role]}), two-factor not set up yet`);
  }
  if (!second.make) {
    lines.push(`Staff second Manager: none made; ${second.missing.join(" and ")} not set`);
  } else {
    const result = await seedSecondManager(second.email, () => passwords.hash(second.password));
    lines.push(`Staff second Manager: ${result === "created" ? `created (${SECOND_MANAGER_NAME}), two-factor not set up yet` : "already present, left unchanged"}`);
  }
  return lines;
}
