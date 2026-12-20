// npm run db:walkthrough-history
//
// Creates the walkthrough's members with a past in the walkthrough
// database, from WALKTHROUGH_HISTORY (tests/support/walkthrough-history.ts).
// Every entry goes through ledgerService and every hold through
// holdService, never through a direct write. Nothing secret is printed.
import { assertTestDatabase } from "../tests/support/db-guard";
import type { WalkthroughHistory } from "../tests/support/walkthrough-history";

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const { robin, max, jordan, riley, casey, morgan, avery, quinn, harper, rowan, skyler, emerson, sloane, dakota, tatum, reese, ellis, blake, paidBefore } = JSON.parse(process.env.WALKTHROUGH_HISTORY ?? "null") as WalkthroughHistory;
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { createPastMember } = await import("../tests/support/history");
  const { recordTransfer } = await import("../tests/support/ledger");
  const { holdService } = await import("../src/lib/server/hold/service");
  const { HoldReason, StaffHoldReason } = await import("../src/lib/server/hold/enum");
  const { default: Staff } = await import("../src/lib/server/staff/entity");
  const { StaffRole } = await import("../src/lib/server/staff/enum");
  const { AuditActorType } = await import("../src/lib/server/audit/enum");
  const { ledgerService } = await import("../src/lib/server/ledger/service");
  await connectDB();
  try {
    const { savings } = await createPastMember(robin);
    for (const member of [max, riley, casey, morgan, quinn, harper, rowan, skyler, emerson, sloane, dakota, tatum, reese, ellis, blake]) await createPastMember(member);
    const [sender, known] = [await createPastMember(jordan), await createPastMember(avery)];
    await recordTransfer({
      memberId: sender.memberId,
      fromId: sender.checking.id,
      toId: known.checking.id,
      memo: "Transfer to another member",
      amountCents: paidBefore.amountCents,
      effectiveDate: paidBefore.date,
      firstTo: { memberId: known.memberId, name: "Avery W.", senderName: "Jordan W." },
    });
    // A staff hold, as the walkthrough's teller would place it (D69).
    const teller = await Staff.findOne({ role: StaffRole.Teller }).sort({ _id: 1 }).lean();
    if (!teller) throw new Error("No walkthrough teller");
    await ledgerService.transaction((session) =>
      holdService.place(
        { accountId: savings.id, amountCents: robin.savingsHoldCents, reason: HoldReason.Staff, staffReason: StaffHoldReason.AccountReview, placedBy: { type: AuditActorType.Staff, id: String(teller._id) } },
        session,
        { role: StaffRole.Teller, reason: StaffHoldReason.AccountReview },
      ),
    );
    console.log(`Walkthrough history created: ${robin.transfers.length} transfers over five finished months, one hold`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Walkthrough history failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
