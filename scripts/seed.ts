// npm run seed
//
// Seeds the development database with two verified members (fake names
// and addresses, 555-01xx phone numbers, generated Member numbers) and three staff
// accounts (admin, teller, support; fake names, two-factor not set up yet).
// The members get checking and savings with $5,000.00 and $10,000.00 posted
// as "Opening deposit" journals, also when they were seeded before accounts
// existed or signed in first (architecture.md D34). Emails and passwords
// come from SEED_* in .env.local and are never printed. Running it again
// changes nothing.
import config from "../src/lib/server/config";
import { formatCents } from "../src/utils/money";
import { connectDB, disconnectDB } from "../src/lib/server/utils/db";
import { password as passwords } from "../src/lib/server/utils/password";
import { memberService } from "../src/lib/server/member/service";
import { MemberStatus } from "../src/lib/server/member/enum";
import { StaffRole } from "../src/lib/server/staff/enum";
import { staffService } from "../src/lib/server/staff/service";
import { accountService } from "../src/lib/server/account/service";
import { ledgerService } from "../src/lib/server/ledger/service";
import { auditService } from "../src/lib/server/audit/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";

// Fictional people (PROJECT_SPEC.md safeguards). Phones are in the 555-0100
// to 555-0199 range reserved for fiction.
const PROFILES = [
  {
    firstName: "Jordan",
    lastName: "Sample",
    dateOfBirth: "1988-06-21",
    address: { line1: "12 Sample Lane", city: "Springfield", state: "IL", zip: "62701" },
    phone: "217-555-0101",
  },
  {
    firstName: "Riley",
    lastName: "Example",
    dateOfBirth: "1994-11-03",
    address: { line1: "48 Placeholder Avenue", city: "Riverton", state: "WY", zip: "82501" },
    phone: "307-555-0102",
  },
];

const STAFF_NAMES: Record<StaffRole, string> = {
  [StaffRole.ComplianceAdmin]: "Morgan Sample",
  [StaffRole.Teller]: "Casey Placeholder",
  [StaffRole.Support]: "Taylor Mockup",
};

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
      const isNew = await ledgerService.transaction(async (session) => {
        const existing = await memberService.findByEmail(email);
        // An application someone started with a seed email is not ours.
        if (existing && existing.status !== MemberStatus.Active) return null;
        const member = existing ?? (await memberService.createVerified({ ...profile, email, passwordHash }, session));
        await accountService.openSeeded(member.id, session);
        if (!existing) {
          await auditService.record(
            {
              actor: { type: AuditActorType.System },
              action: AuditAction.SeedMemberCreated,
              outcome: AuditOutcome.Success,
              target: { type: AuditTargetType.Member, id: member.id },
            },
            session,
          );
        }
        return !existing;
      });
      const balances = await balancesOf(email);
      const what = isNew === null ? "not active, left unchanged" : isNew ? "created" : "already present, profile left unchanged";
      console.log(`Member ${i + 1}: ${what}; ${balances}`);
    }
    // Read after the members, so a missing staff variable doesn't stop them.
    const staffCredentials = config.seed.staff;
    staffCredentials.forEach((c) => checkPassword(c.password, `${c.prefix}_PASSWORD`));
    for (const { role, email, password } of staffCredentials) {
      if (await staffService.findByEmail(email)) {
        console.log(`Staff ${role}: already present, left unchanged`);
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
    console.log(`Seeded database: ${database}.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
