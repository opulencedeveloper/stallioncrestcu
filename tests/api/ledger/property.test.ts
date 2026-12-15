import { describe, expect, it } from "vitest";
import { AccountStatus } from "@/lib/server/account/enum";
import Account from "@/lib/server/account/entity";
import { AuditActorType } from "@/lib/server/audit/enum";
import { HoldReason } from "@/lib/server/hold/enum";
import { holdService } from "@/lib/server/hold/service";
import { EntrySide, LedgerErrorCode } from "@/lib/server/ledger/enum";
import { LedgerError } from "@/lib/server/ledger/error";
import { ledgerService } from "@/lib/server/ledger/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { entriesOf, openAccounts, post, transferRequest, WITHOUT_TRANSFER } from "../../support/ledger";

// mulberry32: the same numbers every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("several hundred random postings with a fixed seed", () => {
  it("every balance equals its entries, and equals a ledger kept by hand", async () => {
    const next = random(20261215);
    const pick = (max: number) => Math.floor(next() * max);
    const byHand = new Map<string, { balance: number; held: number }>();
    for (let i = 0; i < 4; i++) {
      const { checking, savings } = await openAccounts();
      byHand.set(checking.id, { balance: 500000, held: 0 });
      byHand.set(savings.id, { balance: 1000000, held: 0 });
    }
    const ids = [...byHand.keys()];
    const system = { type: AuditActorType.System };
    const journals: string[] = [];
    const reversed = new Set<string>();
    const tally = { posted: 0, refused: 0, reversed: 0, held: 0 };

    for (let i = 0; i < 400; i++) {
      const kind = next();
      if (kind < 0.1) {
        const id = ids[pick(ids.length)];
        const amountCents = 1 + pick(50000);
        const hand = byHand.get(id)!;
        if (hand.balance - hand.held < amountCents) continue;
        const hold = await ledgerService.transaction((session) => holdService.place({ accountId: id, amountCents, reason: HoldReason.Staff, placedBy: system }, session));
        hand.held += amountCents;
        tally.held += 1;
        if (next() < 0.7) {
          await ledgerService.transaction((session) => holdService.release(hold.id, system, session));
          hand.held -= amountCents;
        }
        continue;
      }
      // One or two accounts pay one to three others.
      const shuffled = [...ids].sort(() => next() - 0.5);
      const payees = shuffled.slice(1, 2 + pick(3));
      const shares = payees.map(() => 1 + pick(kind > 0.9 ? 2_000_000 : 60000));
      const total = shares.reduce((a, b) => a + b, 0);
      let moves = [[shuffled[0], -total] as const, ...payees.map((id, n) => [id, shares[n]] as const)];
      const undo = kind > 0.85 && kind < 0.9 ? journals.find((id) => !reversed.has(id)) : undefined;
      let work: () => Promise<{ journal: { id: string } }>;
      if (undo) {
        const { LedgerEntry } = await import("@/lib/server/ledger/entity");
        const entries = await LedgerEntry.find({ journalId: undo }).lean();
        moves = entries.map((entry) => [String(entry.accountId), entry.side === EntrySide.Credit ? -entry.amountCents : entry.amountCents] as const);
        work = () => ledgerService.transaction((session) => ledgerService.reverse({ journalId: undo, idempotencyKey: `undo:${undo}:${i}`, initiator: system }, session));
      } else {
        const entries = moves.map(([accountId, cents]) => ({ accountId, side: cents < 0 ? EntrySide.Debit : EntrySide.Credit, amountCents: Math.abs(cents) }));
        work = () => post({ ...transferRequest(ids[0], ids[1], 1), entries });
      }
      const affordable = moves.every(([id, cents]) => cents > 0 || byHand.get(id)!.balance - byHand.get(id)!.held >= -cents);
      try {
        const { journal } = await work();
        expect(affordable, `posting ${i} should have been refused`).toBe(true);
        for (const [id, cents] of moves) byHand.get(id)!.balance += cents;
        if (undo) {
          reversed.add(undo);
          tally.reversed += 1;
        } else {
          journals.push(journal.id);
          tally.posted += 1;
        }
      } catch (error) {
        if (!(error instanceof LedgerError)) throw error;
        expect([error.code, affordable]).toEqual([LedgerErrorCode.InsufficientFunds, false]);
        tally.refused += 1;
      }
    }
    expect(tally.posted).toBeGreaterThan(250);
    expect(Math.min(tally.refused, tally.reversed, tally.held)).toBeGreaterThan(5);

    for (const [id, { balance, held }] of byHand) {
      const stored = (await Account.findById(id).lean())!;
      const entries = await entriesOf(id);
      expect(stored).toMatchObject({ balanceCents: balance, holdsCents: held, version: entries.length, status: AccountStatus.Open });
      expect(entries.reduce((sum, entry) => sum + (entry.side === EntrySide.Credit ? entry.amountCents : -entry.amountCents), 0)).toBe(balance);
      expect(entries.at(-1)!.balanceAfterCents).toBe(balance);
    }
    expect((await ledgerVerifier.run()).problems.filter((problem) => !WITHOUT_TRANSFER.test(problem))).toEqual([]);
  }, 180_000);
});
