import { describe, expect, it, vi } from "vitest";
import Account from "@/lib/server/account/entity";
import { accountService } from "@/lib/server/account/service";
import { LedgerErrorCode } from "@/lib/server/ledger/enum";
import { LedgerError } from "@/lib/server/ledger/error";
import { ledgerService } from "@/lib/server/ledger/service";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { account, openAccounts, transfer } from "../../support/ledger";

// D59: once a job has read an account's end-of-day balance for a day, no
// posting dated on or before that day can commit.
describe("day close (D59)", () => {
  it("refuses a posting dated a day that is closed, and takes one dated after it", async () => {
    const { checking, savings } = await openAccounts();
    const today = calendarDate.today();
    const before = (await account(savings.id)).balanceCents;
    await Account.updateOne({ _id: savings.id }, { $set: { closedThrough: today } });
    const refused = await transfer(checking.id, savings.id, 100).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(LedgerError);
    expect((refused as LedgerError).code).toBe(LedgerErrorCode.DayClosed);
    expect((await account(savings.id)).balanceCents).toBe(before);

    await Account.updateOne({ _id: savings.id }, { $set: { closedThrough: calendarDate.addDays(today, -1) } });
    await transfer(checking.id, savings.id, 100);
    expect((await account(savings.id)).balanceCents).toBe(before + 100);
  });

  it("the posting's balance update checks closedThrough, so a close committed after it read the account wins", async () => {
    const { checking, savings } = await openAccounts();
    const today = calendarDate.today();
    const before = (await account(savings.id)).balanceCents;
    // The close lands between the posting's read of the account and its
    // write: the write must not go through for a closed day.
    const original = Account.findOneAndUpdate.bind(Account);
    let closed = false;
    const spy = vi.spyOn(Account, "findOneAndUpdate").mockImplementation(((...args: Parameters<typeof original>) => {
      const query = original(...args);
      const exec = query.exec.bind(query);
      query.exec = (async () => {
        if (!closed && String((args[0] as { _id?: unknown })?._id) === savings.id) {
          closed = true;
          await Account.collection.updateOne({ _id: savings._id }, { $set: { closedThrough: today } });
        }
        return exec();
      }) as typeof query.exec;
      return query;
    }) as typeof original);
    try {
      const refused = await transfer(checking.id, savings.id, 100).catch((error: unknown) => error);
      expect(closed).toBe(true);
      expect((refused as LedgerError).code).toBe(LedgerErrorCode.DayClosed);
    } finally {
      spy.mockRestore();
    }
    expect((await account(savings.id)).balanceCents).toBe(before);
  });

  // The one place it is written (owner, Phase 5A review): forward only, and
  // only from what the job read.
  it("accountService.closeDay moves it forward from what was read, never back, and conflicts when it moved meanwhile", async () => {
    const { savings } = await openAccounts();
    const today = calendarDate.today();
    const [d1, d2, d3] = [-3, -2, -1].map((days) => calendarDate.addDays(today, days));
    const read = async () => (await Account.findById(savings.id).lean())!;

    await ledgerService.transaction(async (session) => accountService.closeDay(await read(), d2, session));
    expect((await read()).closedThrough).toBe(d2);
    // Earlier or the same: nothing changes.
    for (const through of [d1, d2]) await ledgerService.transaction(async (session) => accountService.closeDay(await read(), through, session));
    expect((await read()).closedThrough).toBe(d2);

    // Read at d2, but someone closed through d3 meanwhile: a retryable conflict, nothing written.
    const stale = await read();
    await Account.updateOne({ _id: savings.id }, { $set: { closedThrough: d3 } });
    const conflict = await Account.startSession().then(async (session) => {
      try {
        return await session.withTransaction(() => accountService.closeDay({ ...stale, closedThrough: d2 }, today, session)).catch((error: unknown) => error);
      } finally {
        await session.endSession();
      }
    });
    expect((conflict as LedgerError).code).toBe(LedgerErrorCode.VersionConflict);
    expect((await read()).closedThrough).toBe(d3);
  });
});
