import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { auditService } from "@/lib/server/audit/service";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { P2pRecipient, Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { account, moneyState } from "../../support/ledger";
import { createPayer, find, freshRateLimits, hold, pay, payLongAgo, protect, sendOwn, standing } from "../../support/transfers";

const TIMEOUT = 120_000;
const tally = (answers: { status: number; refused: { reason?: string } }[]) => {
  const counts: Record<string, number> = {};
  for (const { status, refused } of answers) counts[refused?.reason ?? status] = (counts[refused?.reason ?? status] ?? 0) + 1;
  return counts;
};
const everything = async () => ({
  ...(await moneyState()),
  others: await Promise.all([Transfer, TransferUsage, P2pRecipient, IdempotencyKey].map((model) => (model as typeof Transfer).countDocuments())),
});

describe("many transfers at once (LED-008, D40)", () => {
  it("20 different keys on an account with money for one: exactly one succeeds", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 10000 });
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const answers = await Promise.all(Array.from({ length: 20 }, () => pay(jordan, found.confirmation, 10000)));
    expect(tally(answers)).toEqual({ 201: 1, insufficient_funds: 19 });
    expect((await standing(jordan)).checking).toBe(0);
    expect((await standing(riley)).checking).toBe(110000);
    expect(await Transfer.countDocuments()).toBe(1);
  }, TIMEOUT);

  it("the same between own accounts", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 10000, savings: 0 });
    expect(tally(await Promise.all(Array.from({ length: 20 }, () => sendOwn(jordan, 10000))))).toEqual({ 201: 1, insufficient_funds: 19 });
    expect(await standing(jordan)).toMatchObject({ checking: 0, savings: 10000 });
  }, TIMEOUT);

  it("the same key 20 times at once: one transfer, and 20 answers that agree", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 20 }, () => pay(jordan, found.confirmation, 100, { key })));
    expect(answers.map(({ status }) => status)).toEqual(Array(20).fill(201));
    expect(new Set(answers.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect([await Transfer.countDocuments(), await Journal.countDocuments({ type: JournalType.P2pTransfer })]).toEqual([1, 1]);
    expect((await standing(riley)).checking).toBe(100100);
  }, TIMEOUT);

  it("the same key with two contents at once: one transfer, the other content refused", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 10 }, (_, i) => sendOwn(jordan, i % 2 ? 100 : 200, { key })));
    expect(tally(answers)).toEqual({ 201: 5, idempotency_mismatch: 5 });
    expect(await Transfer.countDocuments()).toBe(1);
  }, TIMEOUT);

  it("A to B and B to A at once, many times: all succeed and the balances are right", async () => {
    const a = await createPayer("Jordan", "Sample");
    const b = await createPayer("Riley", "Example");
    const [toB, toA] = [(await find(a, b.email)).found.confirmation, (await find(b, a.email)).found.confirmation];
    const answers = await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? pay(a, toB, 300 + i) : pay(b, toA, 100 + i))));
    expect(tally(answers)).toEqual({ 201: 40 });
    const sent = (odd: number, base: number) => Array.from({ length: 40 }, (_, i) => i).filter((i) => i % 2 === odd).reduce((sum, i) => sum + base + i, 0);
    const [ab, ba] = [sent(1, 300), sent(0, 100)];
    expect((await standing(a)).checking).toBe(100000 - ab + ba);
    expect((await standing(b)).checking).toBe(100000 - ba + ab);
    expect((await TransferUsage.find().lean()).map((u) => [u.sentCents, u.count]).sort()).toEqual([[ba, 20], [ab, 20]].sort());
  }, TIMEOUT);

  it("from checking and savings at once, together over the daily limit: the limit holds", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000, savings: 2_000_000 });
    const [riley, casey] = [await createPayer("Riley", "Example"), await createPayer("Casey", "Other")];
    await payLongAgo(jordan, riley, 50000);
    await payLongAgo(jordan, casey, 50000);
    const confirmations = [(await find(jordan, riley.email)).found.confirmation, (await find(jordan, casey.email)).found.confirmation];
    // $4,000.00 left today: two of these fit, from different accounts to different people.
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, i) => pay(jordan, confirmations[i % 2], 200000, { from: (i % 2 ? jordan.savings : jordan.checking).publicId })),
    );
    expect(tally(answers)).toEqual({ 201: 2, over_daily_limit: 6 });
    expect((await TransferUsage.findOne({ memberId: jordan.id }).lean())!).toMatchObject({ sentCents: 500000, count: 4 });
  }, TIMEOUT);

  it("many transfers at once to one new recipient: never more than $500.00 in all (D47)", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000, savings: 2_000_000 });
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const from = (i: number) => ({ from: (i % 2 ? jordan.savings : jordan.checking).publicId });
    // Nobody is first yet, then somebody is: the limit is the same one.
    const firsts = await Promise.all(Array.from({ length: 8 }, (_, i) => pay(jordan, found.confirmation, 20000, from(i))));
    expect(tally(firsts)).toEqual({ 201: 2, over_new_recipient_limit: 6 });
    const rest = await Promise.all(Array.from({ length: 8 }, (_, i) => pay(jordan, found.confirmation, 6000, from(i))));
    expect(tally(rest)).toEqual({ 201: 1, over_new_recipient_limit: 7 });
    const records = await P2pRecipient.find().lean();
    expect(records.map(({ firstDayCents }) => firstDayCents)).toEqual([46000]);
    expect(await Transfer.exists({ _id: records[0].firstTransferId })).not.toBeNull();
    expect((await standing(riley)).checking).toBe(100000 + 46000);
  }, TIMEOUT);

  it("one cent and $2,500.00 at once to someone new: never both", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000, savings: 2_000_000 });
    for (let round = 0; round < 6; round++) {
      await freshRateLimits();
      const next = await createPayer("Casey", `Round ${"ABCDEF"[round]}`);
      const { confirmation } = (await find(jordan, next.email)).found;
      const [small, large] = await Promise.all([pay(jordan, confirmation, 1), pay(jordan, confirmation, 250000, { from: jordan.savings.publicId })]);
      expect([small.status, large.refused?.reason]).toEqual([201, "over_new_recipient_limit"]);
    }
  }, TIMEOUT);

  it("payments at once that need the same savings: never below zero in either account", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 1000, savings: 10000 });
    const riley = await createPayer("Riley", "Example");
    await protect(jordan);
    const { found } = await find(jordan, riley.email);
    const answers = await Promise.all(Array.from({ length: 6 }, () => pay(jordan, found.confirmation, 5000)));
    // 11,000 in all: two of 5,000.
    expect(tally(answers)).toEqual({ 201: 2, insufficient_funds: 4 });
    const now = await standing(jordan);
    expect(now.checking + now.savings).toBe(1000);
    expect(Math.min(now.checking, now.savings)).toBeGreaterThanOrEqual(0);
  }, TIMEOUT);

  it("a hold placed while a transfer runs: the money goes to one of them only", async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < 8; round++) {
      const jordan = await createPayer("Jordan", "Sample", { checking: 10000 });
      // Either side gets a head start in turn.
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const [sent, held] = await Promise.all([
        wait(round % 2 ? 4 * round : 0).then(() => sendOwn(jordan, 10000)),
        wait(round % 2 ? 0 : 4 * round).then(() => hold(jordan.checking.id, 10000)).then(() => true, () => false),
      ]);
      expect(sent.status === 201).toBe(!held);
      expect(await account(jordan.checking.id)).toMatchObject(held ? { balanceCents: 10000, holdsCents: 10000 } : { balanceCents: 0, holdsCents: 0 });
      outcomes.add(held ? "hold" : "transfer");
    }
    expect(outcomes.size).toBeGreaterThan(0);
  }, TIMEOUT);
});

describe("a failure after each write (D33, D39)", () => {
  // Counts every write command the transaction sends and, when told to,
  // lets one go through and then fails, as if the server stopped there.
  const WRITES = ["insertOne", "insertMany", "updateOne", "findOneAndUpdate", "findOneAndReplace", "bulkWrite"] as const;
  async function withWrites<T>(failAfter: number, work: () => Promise<T>) {
    const proto = mongoose.mongo.Collection.prototype as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    const seen: string[] = [];
    const spies = WRITES.map((name) => {
      const real = proto[name];
      return vi.spyOn(proto, name).mockImplementation(async function (this: { collectionName: string }, ...args: unknown[]) {
        const inTransaction = args.some((arg) => (arg as { session?: { inTransaction(): boolean } } | undefined)?.session?.inTransaction());
        const result = await real.apply(this, args);
        if (inTransaction) {
          seen.push(this.collectionName);
          if (seen.length === failAfter) throw new Error("power cut");
        }
        return result;
      });
    });
    try {
      return { result: await work(), seen };
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  }

  it("leaves nothing behind wherever it stops, and the same key then works", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 1_000, savings: 1_000_000 });
    await protect(jordan);
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const key = randomUUID();
    const send = () => pay(jordan, found.confirmation, 2_000, { key, note: "Hi" });
    const before = await everything();

    let writes = 0;
    for (let failAfter = 1; ; failAfter++) {
      await freshRateLimits();
      const { result, seen } = await withWrites(failAfter, send);
      if (result.status === 201) {
        writes = seen.length;
        expect(seen.length).toBe(failAfter - 1);
        // Each part of the transfer was one of the places it stopped.
        expect(new Set(seen)).toEqual(new Set(["accounts", "journals", "ledger_entries", "audit_logs", "transfer_usage", "p2p_recipients", "transfers", "idempotency_keys"]));
        break;
      }
      expect(result.status, `after write ${failAfter}`).toBe(500);
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
      expect((await ledgerVerifier.run()).problems).toEqual([]);
    }
    expect(writes).toBeGreaterThan(12);
    expect(await Transfer.countDocuments()).toBe(1);
    expect(await standing(jordan)).toMatchObject({ checking: 0, savings: 999_000 });
    expect((await standing(riley)).checking).toBe(102_000);
    expect((await send()).status).toBe(201); // and once more: a repeat
    expect(await Transfer.countDocuments()).toBe(1);
    expect(await auditService.verifyChain()).toBeNull();
  }, TIMEOUT);
});
