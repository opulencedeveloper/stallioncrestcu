import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountStatus, AccountType } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditActorType } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import { HoldReason } from "@/lib/server/hold/enum";
import { holdService } from "@/lib/server/hold/service";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "@/lib/server/ledger/enum";
import type { IPostRequest } from "@/lib/server/ledger/interface";
import { ledgerService } from "@/lib/server/ledger/service";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { account, entriesOf, funding, moneyState, newKey, openAccounts, post, transfer, transferRequest } from "../../support/ledger";

const SYSTEM = { type: AuditActorType.System };
const refusal = (code: LedgerErrorCode) => expect.objectContaining({ name: "LedgerError", code });
const reverse = (journalId: string, idempotencyKey = newKey()) =>
  ledgerService.transaction((session) => ledgerService.reverse({ journalId, idempotencyKey, initiator: SYSTEM }, session));

// Refused, and nothing at all was written.
async function expectRefused(work: () => Promise<unknown>, code: LedgerErrorCode) {
  const before = await moneyState();
  await expect(work()).rejects.toEqual(refusal(code));
  expect(await moneyState()).toEqual(before);
}

describe("worked examples (architecture.md §4), field by field", () => {
  it("E1: opening deposit of $5,000.00 into checking", async () => {
    const { memberId, checking } = await openAccounts();
    const journal = (await Journal.findOne({ idempotencyKey: `opening:${memberId}:checking` }).lean())!;
    const today = calendarDate.today();
    expect(journal).toEqual({
      _id: expect.any(mongoose.Types.ObjectId),
      reference: expect.stringMatching(/^[A-HJ-NP-Z2-9]{12}$/),
      type: "opening_deposit",
      memo: "Opening deposit",
      currency: "USD",
      postedAt: expect.any(Date),
      effectiveDate: today,
      initiator: { type: "system", id: null },
      idempotencyKey: `opening:${memberId}:checking`,
      contentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      entryCount: 2,
      requestId: null,
    });
    const gl = await funding();
    const entries = await LedgerEntry.find({ journalId: journal._id }, { _id: 0, createdAt: 0 }).sort({ side: -1 }).lean();
    expect(entries).toEqual([
      { journalId: journal._id, accountId: gl._id, side: "debit", amountCents: 500000, accountVersion: 1, balanceAfterCents: 500000, effectiveDate: today },
      { journalId: journal._id, accountId: checking._id, side: "credit", amountCents: 500000, accountVersion: 1, balanceAfterCents: 500000, effectiveDate: today },
    ]);
    expect(await account(checking.id)).toMatchObject({ normalSide: "credit", balanceCents: 500000, holdsCents: 0, version: 1, lastEffectiveDate: today });
    // Both deposits came out of the funding account.
    expect(gl).toMatchObject({ kind: "internal", type: "gl", glCode: "DEMO_FUNDING", normalSide: "debit", balanceCents: 1500000, version: 2 });

    // Counted on, not restarted, by the next member.
    await openAccounts();
    expect(await funding()).toMatchObject({ balanceCents: 3000000, version: 4 });
  });

  it("E2: own transfer of $250.00, checking to savings", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 500000, [AccountType.Savings]: 100 });
    await transfer(savings.id, checking.id, 100);
    await transfer(checking.id, savings.id, 100);
    const beforeFunding = await funding();

    const { journal, replayed } = await transfer(checking.id, savings.id, 25000, { memo: "Rainy day" });
    expect(replayed).toBe(false);
    expect(journal).toMatchObject({ type: "internal_transfer", memo: "Rainy day", entryCount: 2, currency: "USD" });
    const [out, into] = [(await entriesOf(checking.id)).at(-1), (await entriesOf(savings.id)).at(-1)];
    expect(out).toMatchObject({ journalId: journal._id, side: "debit", amountCents: 25000, accountVersion: 4, balanceAfterCents: 475000 });
    expect(into).toMatchObject({ journalId: journal._id, side: "credit", amountCents: 25000, accountVersion: 4, balanceAfterCents: 25100 });
    expect(await account(checking.id)).toMatchObject({ balanceCents: 475000, holdsCents: 0, version: 4 });
    expect(await account(savings.id)).toMatchObject({ balanceCents: 25100, holdsCents: 0, version: 4 });
    // Own transfers never touch the funding account.
    expect(await funding()).toEqual(beforeFunding);
  });

  it("writes one audit record per journal, with the amount and no account numbers", async () => {
    const { checking, savings } = await openAccounts();
    const { journal } = await transfer(checking.id, savings.id, 4000);
    const record = (await AuditLog.findOne({ "target.id": journal.id }).lean())!;
    expect(record).toMatchObject({
      action: AuditAction.JournalPosted,
      outcome: "success",
      target: { type: "journal", id: journal.id },
      details: { type: "internal_transfer", reference: journal.reference, amountCents: 4000, effectiveDate: journal.effectiveDate },
    });
    expect(JSON.stringify(await AuditLog.find().lean())).not.toMatch(/SC\d{10}/);
  });
});

describe("what a journal must look like (LED-001, LED-002)", () => {
  it.each<[string, (a: string, b: string) => Partial<IPostRequest>]>([
    ["one entry", (a) => ({ entries: [{ accountId: a, side: EntrySide.Debit, amountCents: 100 }] })],
    ["no entries", () => ({ entries: [] })],
    ["debits and credits that differ", (a, b) => ({ entries: [{ accountId: a, side: EntrySide.Debit, amountCents: 100 }, { accountId: b, side: EntrySide.Credit, amountCents: 99 }] })],
    ["two debits", (a, b) => ({ entries: [{ accountId: a, side: EntrySide.Debit, amountCents: 100 }, { accountId: b, side: EntrySide.Debit, amountCents: 100 }] })],
    ["the same account twice", (a) => ({ entries: [{ accountId: a, side: EntrySide.Debit, amountCents: 100 }, { accountId: a, side: EntrySide.Credit, amountCents: 100 }] })],
    ["another currency", () => ({ currency: "EUR" as never })],
    ["no idempotency key", () => ({ idempotencyKey: "" })],
    ["an empty memo", () => ({ memo: "  " })],
    ["an unknown type", () => ({ type: "gift" as never })],
  ])("refuses %s", async (_name, change) => {
    const { checking, savings } = await openAccounts();
    await expectRefused(() => post({ ...transferRequest(checking.id, savings.id, 100), ...change(checking.id, savings.id) }), LedgerErrorCode.InvalidJournal);
  });

  it.each([0, -1, 1.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "100" as never])("refuses an amount of %s", async (amountCents) => {
    const { checking, savings } = await openAccounts();
    await expectRefused(() => transfer(checking.id, savings.id, amountCents), LedgerErrorCode.InvalidJournal);
  });

  it("refuses a balance beyond whole numbers that can be trusted", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 2, [AccountType.Savings]: Number.MAX_SAFE_INTEGER - 2 });
    // The funding account already holds the largest safe number.
    await transfer(checking.id, savings.id, 2);
    await expectRefused(async () => openAccounts({ [AccountType.Checking]: 1, [AccountType.Savings]: 1 }), LedgerErrorCode.InvalidJournal);
  });

  it("refuses an account that doesn't exist, and a session without a transaction", async () => {
    const { checking } = await openAccounts();
    await expectRefused(() => transfer(checking.id, "0".repeat(24), 100), LedgerErrorCode.AccountNotFound);
    await expect(ledgerService.post(transferRequest(checking.id, checking.id, 1), undefined as never)).rejects.toThrow("only inside");
  });

  it("works with more than two entries", async () => {
    const a = await openAccounts();
    const b = await openAccounts();
    await post({
      ...transferRequest(a.checking.id, a.savings.id, 1),
      entries: [
        { accountId: a.checking.id, side: EntrySide.Debit, amountCents: 300 },
        { accountId: a.savings.id, side: EntrySide.Credit, amountCents: 100 },
        { accountId: b.checking.id, side: EntrySide.Credit, amountCents: 200 },
      ],
    });
    expect((await account(a.checking.id)).balanceCents).toBe(499700);
    expect((await account(b.checking.id)).balanceCents).toBe(500200);
  });
});

describe("money that isn't there, and accounts that aren't open (LED-003)", () => {
  it("a debit takes the available balance to zero and not a cent further", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 1000, [AccountType.Savings]: 1 });
    await expectRefused(() => transfer(checking.id, savings.id, 1001), LedgerErrorCode.InsufficientFunds);
    await transfer(checking.id, savings.id, 1000);
    expect((await account(checking.id)).balanceCents).toBe(0);
    await expectRefused(() => transfer(checking.id, savings.id, 1), LedgerErrorCode.InsufficientFunds);
  });

  it("held money isn't available, until it is released", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 1000, [AccountType.Savings]: 1 });
    const hold = await ledgerService.transaction((session) => holdService.place({ accountId: checking.id, amountCents: 400, reason: HoldReason.Staff, placedBy: SYSTEM }, session));
    expect(await account(checking.id)).toMatchObject({ balanceCents: 1000, holdsCents: 400, version: 1 });
    await expectRefused(() => transfer(checking.id, savings.id, 601), LedgerErrorCode.InsufficientFunds);
    await expectRefused(() => ledgerService.transaction((session) => holdService.place({ accountId: checking.id, amountCents: 601, reason: HoldReason.Staff, placedBy: SYSTEM }, session)), LedgerErrorCode.InsufficientFunds);
    await transfer(checking.id, savings.id, 600);
    const release = () => ledgerService.transaction((session) => holdService.release(hold.id, SYSTEM, session));
    expect((await release())?.status).toBe("released");
    expect(await release()).toBeNull();
    expect(await account(checking.id)).toMatchObject({ balanceCents: 400, holdsCents: 0, version: 2 });
    expect((await AuditLog.find({ "target.id": hold.id }).sort({ seq: 1 }).lean()).map((r) => r.action)).toEqual([AuditAction.HoldPlaced, AuditAction.HoldReleased]);
  });

  it.each([AccountStatus.Frozen, AccountStatus.Closed])("a %s account accepts nothing, in or out", async (status) => {
    const { checking, savings } = await openAccounts();
    await Account.updateOne({ _id: checking.id }, { $set: { status } });
    await expectRefused(() => transfer(checking.id, savings.id, 100), LedgerErrorCode.AccountNotOpen);
    await expectRefused(() => transfer(savings.id, checking.id, 100), LedgerErrorCode.AccountNotOpen);
  });
});

describe("idempotency keys (D35)", () => {
  it("the same key again returns the first journal and moves nothing", async () => {
    const { checking, savings } = await openAccounts();
    const request = transferRequest(checking.id, savings.id, 5000);
    const first = await post(request);
    const before = await moneyState();
    const again = await post({ ...request, entries: [...request.entries].reverse() });
    expect(again.replayed).toBe(true);
    expect(again.journal.id).toBe(first.journal.id);
    expect(await moneyState()).toEqual(before);
  });

  it("two requests with one key at once: one journal, one movement", async () => {
    const { checking, savings } = await openAccounts();
    const request = transferRequest(checking.id, savings.id, 5000);
    const results = await Promise.all([post(request), post(request), post(request)]);
    expect(new Set(results.map((result) => result.journal.id)).size).toBe(1);
    expect(results.filter((result) => !result.replayed)).toHaveLength(1);
    expect((await account(checking.id)).balanceCents).toBe(495000);
  });

  it.each<[string, Partial<IPostRequest>]>([
    ["memo", { memo: "Something else" }],
    ["type", { type: JournalType.OpeningDeposit }],
    ["date", { effectiveDate: calendarDate.today() }],
    ["initiator", { initiator: { type: AuditActorType.Job } }],
  ])("the same key with another %s is refused", async (_name, change) => {
    const { checking, savings } = await openAccounts();
    const request = transferRequest(checking.id, savings.id, 5000);
    await post(request);
    await expectRefused(() => post({ ...request, ...change }), LedgerErrorCode.IdempotencyMismatch);
  });

  it("the same key with another amount or the other way round is refused", async () => {
    const { checking, savings } = await openAccounts();
    const request = transferRequest(checking.id, savings.id, 5000);
    await post(request);
    await expectRefused(() => transfer(checking.id, savings.id, 5001, { idempotencyKey: request.idempotencyKey }), LedgerErrorCode.IdempotencyMismatch);
    await expectRefused(() => transfer(savings.id, checking.id, 5000, { idempotencyKey: request.idempotencyKey }), LedgerErrorCode.IdempotencyMismatch);
  });
});

describe("reversing entries (LED-004)", () => {
  it("swaps the sides in a new journal and points back to the first", async () => {
    const { checking, savings } = await openAccounts();
    const { journal } = await transfer(checking.id, savings.id, 30000);
    const original = await Journal.findById(journal.id).lean();
    const { journal: undo } = await reverse(journal.id);
    expect(undo).toMatchObject({ type: "reversal", memo: `Reversal of ${journal.reference}`, entryCount: 2 });
    expect(String(undo.reversesJournalId)).toBe(journal.id);
    expect((await entriesOf(checking.id)).at(-1)).toMatchObject({ side: "credit", amountCents: 30000, accountVersion: 3, balanceAfterCents: 500000 });
    expect((await entriesOf(savings.id)).at(-1)).toMatchObject({ side: "debit", amountCents: 30000, accountVersion: 3, balanceAfterCents: 1000000 });
    expect(await Journal.findById(journal.id).lean()).toEqual(original);
  });

  it("works once, also when two people try at the same moment, and a repeated key is a replay", async () => {
    const { checking, savings } = await openAccounts();
    const { journal } = await transfer(checking.id, savings.id, 30000);
    const results = await Promise.allSettled([reverse(journal.id, "undo:a"), reverse(journal.id, "undo:b")]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toEqual(refusal(LedgerErrorCode.AlreadyReversed));
    const winner = results[0].status === "fulfilled" ? "undo:a" : "undo:b";
    expect((await reverse(journal.id, winner)).replayed).toBe(true);
    await expectRefused(() => reverse(journal.id), LedgerErrorCode.AlreadyReversed);
    expect((await account(checking.id)).balanceCents).toBe(500000);
  });

  it("is refused when the money has moved on, and for a journal that doesn't exist", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 1000, [AccountType.Savings]: 1 });
    const { journal } = await transfer(checking.id, savings.id, 1000);
    await transfer(savings.id, checking.id, 900);
    await expectRefused(() => reverse(journal.id), LedgerErrorCode.InsufficientFunds);
    await expectRefused(() => reverse("0".repeat(24)), LedgerErrorCode.JournalNotFound);
    await expectRefused(() => reverse("nonsense"), LedgerErrorCode.JournalNotFound);
  });
});

describe("a failure in the middle leaves nothing behind (D33)", () => {
  it("no journal, entry, balance change or audit record, at whichever step it stops", async () => {
    const { checking, savings } = await openAccounts();
    const before = await moneyState();
    const boom = new Error("power cut");
    // After everything was written, before the commit.
    await expect(
      ledgerService.transaction(async (session) => {
        await ledgerService.post(transferRequest(checking.id, savings.id, 100), session);
        expect(await Journal.countDocuments({}, { session })).toBe(before.journals + 1);
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await moneyState()).toEqual(before);

    // At each write inside a posting.
    for (const [target, method] of [[Journal, "create"], [LedgerEntry, "create"], [auditService, "record"]] as const) {
      const real = target[method as never] as (...args: unknown[]) => unknown;
      let calls = 0;
      Object.assign(target, { [method]: () => { calls += 1; throw boom; } });
      try {
        await expect(transfer(checking.id, savings.id, 100)).rejects.toBe(boom);
      } finally {
        Object.assign(target, { [method]: real });
      }
      expect(calls).toBe(1);
      expect(await moneyState()).toEqual(before);
    }
    expect(await auditService.verifyChain()).toBeNull();
  });

  it("the second of two postings failing takes the first one with it", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 100, [AccountType.Savings]: 1 });
    await expectRefused(
      () =>
        ledgerService.transaction(async (session) => {
          await ledgerService.post(transferRequest(checking.id, savings.id, 100), session);
          await ledgerService.post(transferRequest(checking.id, savings.id, 100), session);
        }),
      LedgerErrorCode.InsufficientFunds,
    );
  });
});
