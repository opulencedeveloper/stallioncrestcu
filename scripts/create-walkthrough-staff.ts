// npm run db:walkthrough-staff
//
// Creates the walkthrough's own staff accounts (one per role) in the
// walkthrough database, from WALKTHROUGH_STAFF: fake names, addresses on
// example.com and passwords made up for one run by
// tests/support/walkthrough-staff.ts. Never the SEED_ accounts, never
// another database, and nothing secret is printed.
import { assertTestDatabase } from "../tests/support/db-guard";
import type { WalkthroughStaff } from "../tests/support/walkthrough-staff";

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const people = JSON.parse(process.env.WALKTHROUGH_STAFF ?? "[]") as WalkthroughStaff[];
  if (!people.length) throw new Error("WALKTHROUGH_STAFF is empty");
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { password } = await import("../src/lib/server/utils/password");
  const { staffService } = await import("../src/lib/server/staff/service");
  await connectDB();
  try {
    for (const person of people) {
      await staffService.create({ name: person.name, email: person.email, role: person.role, passwordHash: await password.hash(person.password) });
    }
    console.log(`Walkthrough staff created: ${people.map((person) => person.role).join(", ")}`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Walkthrough staff failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
