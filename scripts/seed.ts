// npm run seed
//
// Seeds the development database with two verified members (fake names
// and addresses, 555-01xx phone numbers, generated Member numbers) and three staff
// accounts (admin, teller, support; fake names, two-factor not set up yet).
// The members get checking and savings with $5,000.00 and $10,000.00 posted
// as "Opening deposit" journals, also when they were seeded before accounts
// existed or signed in first (architecture.md D34). Emails and passwords
// come from SEED_* in .env.local and are never printed. A seeded member from
// before 2026-12-15 may still have the old last name (OLD_LAST_NAME in
// seed-members.ts): it gets the one in its profile (owner, 2026-12-15).
// Members and staff seeded before 2026-12-21 get the profiles' new names,
// street addresses and card names (owner, 2026-12-21), each audited.
// Seeded members get their debit card when their checking had none (D56),
// and alerts from before Phase 5A get their link (D55). An optional second
// Manager comes from SEED_ADMIN_2_* (Phase 7C, D111). Running it again
// changes nothing.
import config from "../src/lib/server/config";
import { formatCents } from "../src/utils/money";
import { connectDB, disconnectDB } from "../src/lib/server/utils/db";
import { password as passwords } from "../src/lib/server/utils/password";
import { memberService } from "../src/lib/server/member/service";
import { staffService } from "../src/lib/server/staff/service";
import { accountService } from "../src/lib/server/account/service";
import { auditService } from "../src/lib/server/audit/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";
import { notificationBackfill } from "../src/lib/server/notification/backfill";
import { PROFILES, seedMember } from "./seed-members";
import { SECOND_MANAGER_NAME, STAFF_NAMES, correctStaffName, planSecondManager, seedSecondManager } from "./seed-staff";

function checkPassword(value: string, variable: string) {
  const { minLength, maxLength, commonPasswords } = config.password;
  if (value.length < minLength || value.length > maxLength || commonPasswords.includes(value.toLowerCase())) {
    throw new Error(`${variable} must be ${minLength}-${maxLength} characters and not a common password`);
  }
}

async function balancesOf(email: string) {
  const member = await memberService.findByEmail(email);
  const accounts = member ? await accountService.listForMember(member.id) : [];
  return accounts.map((account) => `${account.type} ${accountService.maskedNumber(account)} ${formatCents(account.balanceCents)}`).join(", ");
}

async function main() {
  const database = config.db.name;
  if (config.seed.refusedDbNamePattern.test(database)) {
    throw new Error(`Refusing to seed "${database}": test and walkthrough databases build their own data`);
  }
  const credentials = config.seed.members;
  credentials.forEach((c, i) => checkPassword(c.password, `SEED_MEMBER_${i + 1}_PASSWORD`));

  await connectDB();
  try {
    for (const [i, profile] of PROFILES.entries()) {
      const { email, password } = credentials[i];
      const passwordHash = await passwords.hash(password);
      const result = await seedMember(profile, { email, passwordHash });
      const balances = await balancesOf(email);
      console.log(`Member ${i + 1}: ${result}; ${balances}`);
    }
    // Alerts from before Phase 5A stay where they are and get their link
    // (D55). Only the seeded members': one made by hand is left alone.
    const seeded = await Promise.all(credentials.map(async ({ email }) => (await memberService.findByEmail(email))?.id));
    const { linked, unmatched } = await notificationBackfill.run(seeded.filter((id): id is string => Boolean(id)));
    console.log(`Notifications: none moved; ${linked} linked to what they are about, ${unmatched} left without a link`);
    // Read after the members, so a missing staff variable doesn't stop them.
    const staffCredentials = config.seed.staff;
    staffCredentials.forEach((c) => checkPassword(c.password, `${c.prefix}_PASSWORD`));
    // Judged before anything is written for staff, so a wrong pair stops the seed there.
    const second = planSecondManager(config.seed.secondManager, [...credentials, ...staffCredentials].map((c) => c.email));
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
        console.log(`Staff ${role}: already present, ${changes || "left unchanged"}`);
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
      console.log(`Staff ${role}: created (${STAFF_NAMES[role]}), two-factor not set up yet`);
    }
    if (!second.make) {
      console.log(`Staff second Manager: none made; ${second.missing.join(" and ")} not set`);
    } else {
      const result = await seedSecondManager(second.email, () => passwords.hash(second.password));
      console.log(`Staff second Manager: ${result === "created" ? `created (${SECOND_MANAGER_NAME}), two-factor not set up yet` : "already present, left unchanged"}`);
    }
    console.log(`Seeded database: ${database}.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
