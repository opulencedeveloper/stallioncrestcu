// npm run db:walkthrough-member
//
// Creates one verified member in the walkthrough database, with checking
// and savings opened on the walkthrough clock's current day and the given
// opening deposits. The Phase 5A walkthrough needs members whose accounts
// open on a day of its own story, with amounts its hand-worked interest and
// fee figures start from (E13, E14). Through the same code as the history
// (tests/support/history.ts): the deposits go through ledgerService with
// their audit records, and the card is issued with checking (D56).
// WALKTHROUGH_MEMBER is {"firstName","lastName","email","password",
// "deposits":{"checking","savings"}} in cents, and "withoutDetails":true for
// a member from before Phase 7B (D98). Prints nothing about the member.
import { assertTestDatabase } from "../tests/support/db-guard";

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const member = JSON.parse(process.env.WALKTHROUGH_MEMBER ?? "null") as { firstName: string; lastName: string; email: string; password: string; deposits: { checking: number; savings: number }; withoutDetails?: boolean };
  if (!member?.email || !member.password || !Number.isSafeInteger(member.deposits?.checking) || !Number.isSafeInteger(member.deposits?.savings)) throw new Error("WALKTHROUGH_MEMBER is incomplete");
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { createPastMember } = await import("../tests/support/history");
  const { calendarDate } = await import("../src/lib/server/utils/calendar-date");
  await connectDB();
  try {
    await createPastMember({ ...member, openedOn: calendarDate.today(), transfers: [] });
    console.log("Walkthrough member created");
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Walkthrough member failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
