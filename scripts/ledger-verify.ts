// npm run ledger:verify [-- --database test|walkthrough]
//
// The rebuild check (architecture.md §4 rule 7), read only: every balance,
// hold and running balance against the entries, every journal, and the audit
// chain. The development database unless another one is named. Exits 1 on
// any problem. Accounts are named by their masked number only.
export {};

const args = process.argv.slice(2);
const which = args[args.indexOf("--database") + 1];
if (args.includes("--database")) {
  const name = { test: process.env.MONGODB_TEST_DB_NAME, walkthrough: process.env.MONGODB_WALKTHROUGH_DB_NAME }[which];
  if (!name) throw new Error('Usage: ledger:verify [-- --database test|walkthrough]');
  process.env.MONGODB_DB_NAME = name;
}

async function main() {
  const { default: config } = await import("../src/lib/server/config");
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { ledgerVerifier } = await import("../src/lib/server/ledger/verifier");
  await connectDB({ prepare: false });
  try {
    const { problems, notes, ...counts } = await ledgerVerifier.run();
    for (const problem of problems) console.log(`  ✗ ${problem}`);
    for (const note of notes) console.log(`  · ${note}`);
    const summary = Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(", ");
    console.log(`ledger:verify ${config.db.name}: ${problems.length ? `FAILED, ${problems.length} problem(s)` : "OK"} (${summary})`);
    return problems.length ? 1 : 0;
  } finally {
    await disconnectDB();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`ledger:verify failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
