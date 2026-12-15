// npm run seed
//
// Seeds the development database with two verified demo members: fake
// names, fake addresses, 555-01xx phone numbers, generated Demo IDs. No
// money, no accounts, no staff (Phase 1A). Emails and passwords come from
// SEED_MEMBER_{1,2}_{EMAIL,PASSWORD} in .env.local and are never printed.
// Running it again leaves existing members as they are.
import config from "../src/lib/server/config";
import { connectDB, disconnectDB } from "../src/lib/server/utils/db";
import { password as passwords } from "../src/lib/server/utils/password";
import { memberService } from "../src/lib/server/member/service";
import { auditService } from "../src/lib/server/audit/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";

// Fictional people (PROJECT_SPEC.md safeguards). Phones are in the 555-0100
// to 555-0199 range reserved for fiction.
const PROFILES = [
  {
    firstName: "Jordan",
    lastName: "Demo",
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

function checkPassword(value: string, n: number) {
  const { minLength, maxLength, commonPasswords } = config.password;
  if (value.length < minLength || value.length > maxLength || commonPasswords.includes(value.toLowerCase())) {
    throw new Error(`SEED_MEMBER_${n}_PASSWORD must be ${minLength}-${maxLength} characters and not a common password`);
  }
}

async function main() {
  const database = config.db.name;
  if (config.seed.refusedDbNamePattern.test(database)) {
    throw new Error(`Refusing to seed "${database}": test and walkthrough databases build their own data`);
  }
  const credentials = config.seed.members;
  credentials.forEach((c, i) => checkPassword(c.password, i + 1));

  await connectDB();
  try {
    for (const [i, profile] of PROFILES.entries()) {
      const { email, password } = credentials[i];
      if (await memberService.findByEmail(email)) {
        console.log(`Demo member ${i + 1}: already present, left unchanged`);
        continue;
      }
      const member = await memberService.createVerified({
        ...profile,
        email,
        passwordHash: await passwords.hash(password),
      });
      await auditService.record({
        actor: { type: AuditActorType.System },
        action: AuditAction.SeedMemberCreated,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Member, id: member.id },
      });
      console.log(`Demo member ${i + 1}: created (${profile.firstName} ${profile.lastName}, ${member.demoId})`);
    }
    console.log(`Seeded database: ${database}. No accounts or money in Phase 1A.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
