import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountService } from "@/lib/server/account/service";
import { statementService } from "@/lib/server/statement/service";
import { transactionController } from "@/lib/server/transaction/controller";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { hashMoney } from "../../../scripts/money-snapshot";
import { ledgerCheck } from "../../support/ledger";
import { createPayer, payMember, protect, type Payer } from "../../support/transfers";

afterEach(() => vi.useRealTimers());

// This month's statement, read once the month is over.
async function statementOf(who: Payer, type: "checking" | "savings") {
  const period = calendarDate.today().slice(0, 7);
  const account = (await accountService.listForMember(who.id)).find((candidate) => candidate.type === type)!;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 32 * 24 * 60 * 60 * 1000 });
  const statement = await statementService.get(account, period);
  vi.useRealTimers();
  return statement!.transactions.map((row) => [row.memo, transactionController.typeLabel(row), row.direction, row.amountCents]).slice(-2);
}

describe("statements show each side's own text (D41)", () => {
  it("for the sender, their savings and the recipient", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 50_00, savings: 100_00 });
    const riley = await createPayer("Riley", "Example");
    await protect(jordan);
    expect((await payMember(jordan, riley, 80_00, { note: "Dinner" })).status).toBe(201);
    const last = (id: string) => id.slice(-4);
    const numbers = { checking: last(accountService.maskedNumber(jordan.checking)), savings: last(accountService.maskedNumber(jordan.savings)) };
    expect(await statementOf(jordan, "checking")).toEqual([
      [`Overdraft protection from savings ••••${numbers.savings}`, "Overdraft protection", "credit", 30_00],
      ["To Riley E. · Dinner", "Transfer to a member", "debit", 80_00],
    ]);
    expect((await statementOf(jordan, "savings")).at(-1)).toEqual([`Overdraft protection to checking ••••${numbers.checking}`, "Overdraft protection", "debit", 30_00]);
    expect((await statementOf(riley, "checking")).at(-1)).toEqual(["From Jordan S. · Dinner", "Transfer from a member", "credit", 80_00]);
  });
});

describe("the money snapshot covers transfers and limits", () => {
  it("changes with any field of a transfer, the day's usage or a known recipient", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    await payMember(jordan, await createPayer("Riley", "Example"), 20_00);
    const db = mongoose.connection.db!;
    const before = await hashMoney(db);
    expect(await hashMoney(db)).toBe(before);
    ledgerCheck.skipNext = true;
    const seen = new Set([before]);
    for (const [name, $set] of [["transfers", { note: "x" }], ["transfer_usage", { sentCents: 1 }], ["p2p_recipients", { createdAt: new Date(0) }]] as const) {
      await db.collection(name).updateOne({}, { $set });
      seen.add(await hashMoney(db));
    }
    expect(seen.size).toBe(4);
  });
});
