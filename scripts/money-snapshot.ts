// npm run money:snapshot [-- --out <file>] [-- --compare <a.json> <b.json>]
//
// A read-only snapshot of the seeded money in the development database
// (MONEY RULES: tests never change it). Counts journals, ledger entries,
// accounts, holds, transfers, limit records, linked accounts, payees, schedules, schedule dates, job runs, and from Phase 5A cards, interest
// accruals and postings and fee decisions, and from Phase 7C hashes the
// cash requests and cash days too; lists every account's cached
// balance, holds and version, and hashes every one of them in order, so a change
// to any field of any of them shows. Prints the database name, counts and
// the hash only, never the connection string.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { AccountKind } from "../src/lib/server/account/enum";
import config from "../src/lib/server/config";
import { formatCents } from "../src/utils/money";

export interface MoneySnapshot {
  takenAt: string;
  database: string;
  counts: { journals: number; ledgerEntries: number; accounts: number; holds: number; transfers: number; transferUsage: number; linkedAccounts: number; payees: number; schedules: number; scheduleDates: number; jobRuns: number; cards: number; interestAccruals: number; interestPostings: number; feeDecisions: number };
  // SHA-256 over every document of every collection in HASHED, in order.
  contentHash: string;
  // Members only: the internal accounts hold the same money from the other side.
  membersBalanceCents: number;
  latestJournalId: string | null;
  accounts: { id: string; isMember: boolean; balanceCents: number; holdsCents: number; version: number }[];
}

const HASHED = ["journals", "ledger_entries", "holds", "transfers", "transfer_usage", "p2p_recipients", "linked_accounts", "payees", "schedules", "schedule_dates", "job_runs", "cards", "interest_accruals", "interest_postings", "fee_decisions", "cash_requests", "cash_days"];

export function snapshotOf(read: Omit<MoneySnapshot, "takenAt" | "membersBalanceCents">): MoneySnapshot {
  const membersBalanceCents = read.accounts.filter(({ isMember }) => isMember).reduce((sum, { balanceCents }) => sum + balanceCents, 0);
  return { takenAt: new Date().toISOString(), ...read, membersBalanceCents };
}

export async function hashMoney(db: mongoose.mongo.Db) {
  const hash = crypto.createHash("sha256");
  for (const name of HASHED) {
    hash.update(`${name}\n`);
    for await (const doc of db.collection(name).find().sort({ _id: 1 })) hash.update(`${mongoose.mongo.BSON.EJSON.stringify(doc, { relaxed: false })}\n`);
  }
  return hash.digest("hex");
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
          .find({}, { projection: { kind: 1, balanceCents: 1, holdsCents: 1, version: 1 } })
          .sort({ _id: 1 })
          .toArray()
      : [];
    const latest = names.has("journals")
      ? await db.collection("journals").find({}, { projection: { _id: 1 } }).sort({ _id: -1 }).limit(1).next()
      : null;
    const rows = accounts.map((a) => ({
      id: String(a._id),
      isMember: a.kind === AccountKind.Member,
      balanceCents: Number(a.balanceCents ?? 0),
      holdsCents: Number(a.holdsCents ?? 0),
      version: Number(a.version ?? 0),
    }));
    return snapshotOf({
      database,
      counts: { journals: await count("journals"), ledgerEntries: await count("ledger_entries"), accounts: rows.length, holds: await count("holds"), transfers: await count("transfers"), transferUsage: await count("transfer_usage"), linkedAccounts: await count("linked_accounts"), payees: await count("payees"), schedules: await count("schedules"), scheduleDates: await count("schedule_dates"), jobRuns: await count("job_runs"), cards: await count("cards"), interestAccruals: await count("interest_accruals"), interestPostings: await count("interest_postings"), feeDecisions: await count("fee_decisions") },
      contentHash: await hashMoney(db),
      latestJournalId: latest ? String(latest._id) : null,
      accounts: rows,
    });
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
  return `${s.database}: ${s.counts.journals} journals, ${s.counts.ledgerEntries} ledger entries, ${s.counts.accounts} accounts, ${s.counts.holds} holds, ${s.counts.transfers} transfers, ${s.counts.transferUsage} limit records, ${s.counts.linkedAccounts} linked accounts, ${s.counts.payees} payees, ${s.counts.schedules} schedules, ${s.counts.scheduleDates} schedule dates, ${s.counts.jobRuns} job runs, ${s.counts.cards} cards, ${s.counts.interestAccruals} interest accruals, ${s.counts.interestPostings} interest postings, ${s.counts.feeDecisions} fee decisions, members' accounts hold ${formatCents(s.membersBalanceCents)} in all, latest journal ${s.latestJournalId ?? "none"}, content ${s.contentHash.slice(0, 16)}`;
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
