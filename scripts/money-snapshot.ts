// npm run money:snapshot [-- --out <file>] [-- --compare <a.json> <b.json>]
//
// A read-only snapshot of the seeded demo money in the development database
// (MONEY RULES: tests never change it). Counts journals, ledger entries and
// accounts, and lists every account's cached balance, holds and version.
// Before Phase 2 there is no ledger yet, so every count is zero. Prints the
// database name and counts only, never the connection string.
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import config from "../src/lib/server/config";

export interface MoneySnapshot {
  takenAt: string;
  database: string;
  counts: { journals: number; ledgerEntries: number; accounts: number };
  totalBalanceCents: number;
  latestJournalId: string | null;
  accounts: { id: string; balanceCents: number; holdsCents: number; version: number }[];
}

export async function takeMoneySnapshot(): Promise<MoneySnapshot> {
  const database = config.db.name;
  if (/_test$|_walkthrough$/.test(database)) {
    throw new Error(`money:snapshot reads the development database, not "${database}"`);
  }
  const connection = await mongoose
    .createConnection(config.db.uri, { dbName: database, serverSelectionTimeoutMS: 10_000, readPreference: "primary" })
    .asPromise();
  try {
    const db = connection.db!;
    const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
    const count = (name: string) => (names.has(name) ? db.collection(name).countDocuments() : Promise.resolve(0));
    const accounts = names.has("accounts")
      ? await db
          .collection("accounts")
          .find({}, { projection: { balanceCents: 1, holdsCents: 1, version: 1 } })
          .sort({ _id: 1 })
          .toArray()
      : [];
    const latest = names.has("journals")
      ? await db.collection("journals").find({}, { projection: { _id: 1 } }).sort({ _id: -1 }).limit(1).next()
      : null;
    const rows = accounts.map((a) => ({
      id: String(a._id),
      balanceCents: Number(a.balanceCents ?? 0),
      holdsCents: Number(a.holdsCents ?? 0),
      version: Number(a.version ?? 0),
    }));
    return {
      takenAt: new Date().toISOString(),
      database,
      counts: { journals: await count("journals"), ledgerEntries: await count("ledger_entries"), accounts: rows.length },
      totalBalanceCents: rows.reduce((sum, row) => sum + row.balanceCents, 0),
      latestJournalId: latest ? String(latest._id) : null,
      accounts: rows,
    };
  } finally {
    await connection.close();
  }
}

// Equal when everything but the time matches.
export function sameMoney(a: MoneySnapshot, b: MoneySnapshot) {
  const strip = ({ takenAt, ...rest }: MoneySnapshot) => (void takenAt, JSON.stringify(rest));
  return strip(a) === strip(b);
}

export function summary(s: MoneySnapshot) {
  return `${s.database}: ${s.counts.journals} journals, ${s.counts.ledgerEntries} ledger entries, ${s.counts.accounts} accounts, total ${s.totalBalanceCents} cents, latest journal ${s.latestJournalId ?? "none"}`;
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  if (args[0] === "--compare") {
    const [a, b] = args.slice(1).map((file) => JSON.parse(fs.readFileSync(file, "utf8")) as MoneySnapshot);
    const same = sameMoney(a, b);
    console.log(same ? "Money snapshots match." : "Money snapshots DIFFER.");
    process.exit(same ? 0 : 1);
  }
  const snapshot = await takeMoneySnapshot();
  const outIndex = args.indexOf("--out");
  if (outIndex >= 0 && args[outIndex + 1]) {
    const file = args[outIndex + 1];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
  }
  console.log(`Money snapshot: ${summary(snapshot)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("scripts", "money-snapshot.ts"))) {
  main().catch((error) => {
    console.error(`money:snapshot failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
