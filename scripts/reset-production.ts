// npm run reset:production -- --confirm stallioncrestcu_prod
//
// The weekly reset of the hosted database (Phase 7D, task 6c): empties the
// members and everything they made, then runs the staff-only seed again,
// so the internal accounts are back at $0.00 and the staff are as they were
// (their passwords and two-factor set-ups stay). It refuses any database but
// the production one, refuses to run on the laptop, refuses before 00:00
// New York time on 2026-12-29, and needs the database's name after
// --confirm (scripts/seed-guards.ts). Not scheduled: the owner switches its
// Cron Job on himself after the presentation (README.md). Run
// `npm run ledger:verify` after it.
import { AuditAction, AuditActorType, AuditOutcome } from "../src/lib/server/audit/enum";
import { auditService } from "../src/lib/server/audit/service";
import config from "../src/lib/server/config";
import { ledgerService } from "../src/lib/server/ledger/service";
import { connectDB, disconnectDB } from "../src/lib/server/utils/db";
import { emptyMemberData } from "./production-reset";
import { resetRefusal } from "./seed-guards";
import { checkPassword, seedStaffAccounts } from "./seed-staff";

function confirmFrom(args: string[]): string | null {
  const i = args.indexOf("--confirm");
  return i >= 0 ? (args[i + 1] ?? null) : null;
}

async function main() {
  const database = config.db.name;
  const refusal = resetRefusal({ database, appUrl: config.app.urlIfSet, platform: process.platform, now: new Date(), confirm: confirmFrom(process.argv.slice(2)) });
  if (refusal) throw new Error(refusal);
  // Judged before anything is emptied: a missing or weak variable stops it.
  config.seed.staff.forEach((c) => checkPassword(c.password, `${c.prefix}_PASSWORD`));
  await connectDB();
  try {
    const emptied = await emptyMemberData();
    await auditService.record({
      actor: { type: AuditActorType.System },
      action: AuditAction.SystemReset,
      outcome: AuditOutcome.Success,
      details: { collectionsEmptied: emptied.collections, recordsDeleted: emptied.records },
    });
    console.log(`Emptied: ${emptied.records} records in ${emptied.collections} collections; kept ${config.hosting.resetKeepsCollections.join(" and ")}`);
    await ledgerService.ensureInternalAccounts();
    for (const line of await seedStaffAccounts()) console.log(line);
    console.log(`Reset database: ${database}. Run npm run ledger:verify next.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Reset failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
