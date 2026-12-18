// npm run db:walkthrough-account-status
//
// Freezes a member's account in the walkthrough database, or opens it again:
// no route does that before Phase 6, and the Phase 4B walkthrough needs a bill
// payment that fails at the cut-off because its account isn't open (D53).
// WALKTHROUGH_ACCOUNT_STATUS is {"email","type","status"}, status "open" or
// "frozen". Only the status changes: never a balance. Prints nothing about
// the member.
import { assertTestDatabase } from "../tests/support/db-guard";

process.env.MONGODB_DB_NAME = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(process.env.MONGODB_DB_NAME, "_walkthrough");

async function main() {
  const { email, type, status } = JSON.parse(process.env.WALKTHROUGH_ACCOUNT_STATUS ?? "null") as { email: string; type: "checking" | "savings"; status: "open" | "frozen" };
  const { connectDB, disconnectDB } = await import("../src/lib/server/utils/db");
  const { accountService } = await import("../src/lib/server/account/service");
  const { AccountStatus } = await import("../src/lib/server/account/enum");
  const { default: Account } = await import("../src/lib/server/account/entity");
  const { memberService } = await import("../src/lib/server/member/service");
  if (status !== AccountStatus.Open && status !== AccountStatus.Frozen) throw new Error("Status must be open or frozen");
  await connectDB();
  try {
    const member = await memberService.findByEmailOrNumber(email);
    const account = member && (await accountService.listForMember(member.id)).find((candidate) => candidate.type === type);
    if (!account) throw new Error("No such member or account");
    await Account.updateOne({ _id: account.id }, { $set: { status } });
    console.log(`Account ${status}`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(`Walkthrough account status failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
