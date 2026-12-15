import { AccountType } from "@/lib/server/account/enum";
import type { OpeningDeposits } from "@/lib/server/account/interface";

// Apart from ./ledger, so a browser spec can use it without the database.
export const DEPOSITS: OpeningDeposits = { [AccountType.Checking]: 5_000_00, [AccountType.Savings]: 10_000_00 };
