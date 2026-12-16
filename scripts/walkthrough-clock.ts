// npm run db:walkthrough-clock -- <ISO time>
//
// Moves the clock of the walkthrough database forward (D49). clock.moveTo
// refuses every database that isn't for tests, and every move back. Prints
// the New York date and time it is there now.
export {};

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;

async function main() {
  const { clock } = await import("../src/lib/server/clock/service");
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  await connectDB();
  try {
    await clock.moveTo(new Date(process.argv[2] ?? ""));
    console.log(`Walkthrough clock: ${clock.now().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "full", timeStyle: "medium" })} ET`);
  } finally {
    await disconnectDB();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(`walkthrough-clock failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
