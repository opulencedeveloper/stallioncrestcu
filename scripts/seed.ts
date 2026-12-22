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
//
// npm run seed -- --staff-only (Phase 7D): the internal accounts at $0.00
// and the staff, no member and no money, for the production database. It
// refuses the development database; the full seed refuses production and
// any hosted app (scripts/seed-guards.ts).
import config from "../src/lib/server/config";
import { formatCents } from "../src/utils/money";
import { connectDB, disconnectDB } from "../src/lib/server/utils/db";
import { password as passwords } from "../src/lib/server/utils/password";
import { memberService } from "../src/lib/server/member/service";
import { accountService } from "../src/lib/server/account/service";
import { ledgerService } from "../src/lib/server/ledger/service";
import Account from "../src/lib/server/account/entity";
import { AccountKind } from "../src/lib/server/account/enum";
import Member from "../src/lib/server/member/entity";
import { notificationBackfill } from "../src/lib/server/notification/backfill";
import { PROFILES, seedMember } from "./seed-members";
import { seedModeFrom, seedRefusal } from "./seed-guards";
import { checkPassword, seedStaffAccounts } from "./seed-staff";

async function balancesOf(email: string) {
  const member = await memberService.findByEmail(email);
  const accounts = member ? await accountService.listForMember(member.id) : [];
  return accounts.map((account) => `${account.type} ${accountService.maskedNumber(account)} ${formatCents(account.balanceCents)}`).join(", ");
}

// The internal accounts and what they hold, for the terminal.
async function internalAccounts() {
  const accounts = await Account.find({ kind: AccountKind.Internal }, { balanceCents: 1 }).lean();
  return `${accounts.length}, holding ${formatCents(accounts.reduce((sum, { balanceCents }) => sum + balanceCents, 0))} in all`;
}

async function staffOnly(database: string) {
  // Judged before connecting: a missing or weak variable writes nothing.
  config.seed.staff.forEach((c) => checkPassword(c.password, `${c.prefix}_PASSWORD`));
  await connectDB();
  try {
    await ledgerService.ensureInternalAccounts();
    console.log(`Internal accounts: ${await internalAccounts()}`);
    for (const line of await seedStaffAccounts()) console.log(line);
    console.log(`Members: ${await Member.countDocuments()} (the staff-only seed makes none)`);
    console.log(`Seeded database: ${database} (staff only).`);
  } finally {
    await disconnectDB();
  }
}

async function main() {
  const database = config.db.name;
  const mode = seedModeFrom(process.argv.slice(2));
  const refusal = seedRefusal(mode, database, config.app.urlIfSet);
  if (refusal) throw new Error(refusal);
  if (mode === "staff-only") return staffOnly(database);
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
    const lines = await seedStaffAccounts(credentials.map((c) => c.email));
    for (const line of lines) console.log(line);
    console.log(`Seeded database: ${database}.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
