// npm run db:walkthrough-hold
//
// Places or releases a hold in the walkthrough database, through
// holdService: no route does that (architecture.md §4). WALKTHROUGH_HOLD is
// {"email","type","cents"}; without "cents" the account's holds are released.
// Prints nothing about the member.
import { assertTestDatabase } from "../tests/support/db-guard";

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const { email, type, cents } = JSON.parse(process.env.WALKTHROUGH_HOLD ?? "null") as { email: string; type: "checking" | "savings"; cents?: number };
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { accountService } = await import("../src/lib/server/account/service");
  const { AuditActorType } = await import("../src/lib/server/audit/enum");
  const { HoldReason, HoldStatus } = await import("../src/lib/server/hold/enum");
  const { default: Hold } = await import("../src/lib/server/hold/entity");
  const { holdService } = await import("../src/lib/server/hold/service");
  const { ledgerService } = await import("../src/lib/server/ledger/service");
  const { memberService } = await import("../src/lib/server/member/service");
  await connectDB();
  try {
    const member = await memberService.findByEmailOrNumber(email);
    const account = member && (await accountService.listForMember(member.id)).find((candidate) => candidate.type === type);
    if (!account) throw new Error("No such member or account");
    const by = { type: AuditActorType.System };
    if (cents) {
      await ledgerService.transaction((session) => holdService.place({ accountId: account.id, amountCents: cents, reason: HoldReason.Staff, placedBy: by }, session));
    } else {
      for (const hold of await Hold.find({ accountId: account.id, status: HoldStatus.Active })) {
        await ledgerService.transaction((session) => holdService.release(hold.id, by, session));
      }
    }
    console.log(cents ? "Hold placed" : "Holds released");
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Walkthrough hold failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
