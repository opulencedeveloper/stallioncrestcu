// Runs a test command between two money snapshots of the development
// database and fails if they differ (MONEY RULES, OPS-002), then runs
// ledger:verify on the database the command used and on the development one:
//   scripts/run-with-money-snapshot.ts -- vitest run
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sameMoney, summary, takeMoneySnapshot } from "./money-snapshot";

async function main() {
  const separator = process.argv.indexOf("--");
  const command = process.argv.slice(separator + 1);
  if (separator < 0 || command.length === 0) throw new Error("Usage: run-with-money-snapshot.ts -- <command...>");

  const dir = process.env.MONEY_SNAPSHOT_DIR ?? path.join("test-results", "money");
  fs.mkdirSync(dir, { recursive: true });

  const before = await takeMoneySnapshot();
  fs.writeFileSync(path.join(dir, "money-snapshot-before.json"), `${JSON.stringify(before, null, 2)}\n`);
  console.log(`Money snapshot before: ${summary(before)}`);

  const run = spawnSync("npx", command, { stdio: "inherit", env: process.env });

  const after = await takeMoneySnapshot();
  fs.writeFileSync(path.join(dir, "money-snapshot-after.json"), `${JSON.stringify(after, null, 2)}\n`);
  console.log(`Money snapshot after:  ${summary(after)}`);

  const same = sameMoney(before, after);
  console.log(same ? "Money snapshots match: the seeded money is untouched." : "Money snapshots DIFFER: the seeded money changed!");

  const used = command[0] === "playwright" ? "walkthrough" : "test";
  const verified = [["--database", used], []].map((args) =>
    spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/ledger-verify.ts", ...args], { stdio: "inherit", env: process.env }).status === 0,
  );
  process.exit(run.status !== 0 ? (run.status ?? 1) : same && verified.every(Boolean) ? 0 : 1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
