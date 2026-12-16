import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { AuditActorType } from "@/lib/server/audit/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { LedgerErrorCode } from "@/lib/server/ledger/enum";
import { LedgerError } from "@/lib/server/ledger/error";
import { ledgerService } from "@/lib/server/ledger/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { accountService } from "@/lib/server/account/service";
import { TransferUsage } from "@/lib/server/transfer/entity";
import { TransferRefusal } from "@/lib/server/transfer/enum";
import { TransferRefused } from "@/lib/server/transfer/error";
import type { ITransferDto } from "@/lib/server/transfer/interface";
import { transferService } from "@/lib/server/transfer/service";
import { account } from "../../support/ledger";
import { ageRecipient, createPayer, hold, release, type Payer } from "../../support/transfers";

// mulberry32: the same numbers every run.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Side = "checking" | "savings";
interface Hand { balance: number; held: number }

// The rules once more, written a second time without any of the app's code:
// what should happen to each request, and what is left afterwards.
describe("several hundred random transfers, refusals, holds and reversals (fixed seed)", () => {
  it("every answer and every balance is what a ledger kept by hand says", async () => {
    const next = random(20261216);
    const pick = (max: number) => Math.floor(next() * max);
    const people: (Payer & { hand: Record<Side, Hand>; isProtected: boolean; sentToday: number; paid: Map<string, number>; confirmed: Map<string, string> })[] = [];
    for (let i = 0; i < 4; i++) {
      const payer = await createPayer(["Jordan", "Riley", "Casey", "Morgan"][i], "Sample", { checking: 20_000, savings: 400_000 });
      if (i < 2) await accountService.setOverdraftProtection(payer.id, payer.checking.publicId!, true, "test");
      people.push({ ...payer, hand: { checking: { balance: 20_000, held: 0 }, savings: { balance: 400_000, held: 0 } }, isProtected: i < 2, sentToday: 0, paid: new Map(), confirmed: new Map() });
    }
    const confirmedId = async (from: (typeof people)[number], to: (typeof people)[number]) => {
      if (!from.confirmed.has(to.id)) from.confirmed.set(to.id, ((await transferService.findRecipient(from.id, to.email)) as { confirmation: string }).confirmation);
      return from.confirmed.get(to.id)!;
    };
    const free = ({ balance, held }: Hand) => balance - held;
    const answer = (transfer: ITransferDto) => ({ status: 201, body: transfer });
    const { p2p, internal } = config.transfers;
    const done: { reference: string; moves: [Hand, number][] }[] = [];
    const tally: Record<string, number> = {};
    const count = (what: string) => (tally[what] = (tally[what] ?? 0) + 1);

    for (let i = 0; i < 600; i++) {
      const who = people[pick(4)];
      const side: Side = next() < 0.75 ? "checking" : "savings";
      const kind = next();
      if (kind < 0.08) {
        const cents = 1 + pick(60_000);
        const allowed = free(who.hand[side]) >= cents;
        const held = await hold(who[side].id, cents).catch((error: unknown) => (error instanceof LedgerError ? null : Promise.reject(error)));
        expect(held !== null).toBe(allowed);
        if (!held) continue;
        count("held");
        if (next() < 0.6) await release(held.id);
        else who.hand[side].held += cents;
        continue;
      }
      if (kind < 0.12) {
        who.isProtected = !who.isProtected;
        await accountService.setOverdraftProtection(who.id, who.checking.publicId!, who.isProtected, "test");
        continue;
      }
      if (kind < 0.15 && who.paid.size) {
        // More than a day since their first transfer to one of the others.
        const known = [...who.paid.keys()];
        const id = known[pick(known.length)];
        await ageRecipient(who, people.find((person) => person.id === id)!, 25 * 3600_000);
        who.paid.set(id, -Infinity);
        count("a day later");
        continue;
      }
      if (kind < 0.21 && done.length) {
        const [{ reference, moves }] = done.splice(pick(done.length), 1);
        const allowed = moves.every(([hand, cents]) => cents < 0 || free(hand) >= cents);
        const journal = (await Journal.findOne({ reference }).lean())!;
        const system = { type: AuditActorType.System };
        const undone = await ledgerService
          .transaction((session) => ledgerService.reverse({ journalId: String(journal._id), idempotencyKey: `undo:${reference}`, initiator: system }, session))
          .then(() => true, (error: unknown) => (error instanceof LedgerError && error.code === LedgerErrorCode.InsufficientFunds ? false : Promise.reject(error)));
        expect(undone).toBe(allowed);
        if (undone) for (const [hand, cents] of moves) hand.balance -= cents;
        count(undone ? "reversed" : "reversal refused");
        continue;
      }

      const amountCents = 1 + pick([5_000, 5_000, 20_000, 20_000, 60_000, 60_000, 60_000, 260_000, 900_000, 3_000_000][pick(10)]);
      const isOwn = next() < 0.4;
      const context = { memberId: who.id, sessionId: "test", key: crypto.randomUUID() };
      const from = who.hand[side];
      let expected: string = "done";
      let cover = 0;
      let work: () => Promise<{ body: unknown }>;
      let target: Hand;
      let onDone = () => undefined as void;
      if (isOwn) {
        const other: Side = side === "checking" ? "savings" : "checking";
        target = who.hand[other];
        if (amountCents > internal.perTransferCents) expected = TransferRefusal.OverTransferLimit;
        else if (amountCents > free(from)) expected = TransferRefusal.InsufficientFunds;
        work = () => transferService.sendInternal({ fromAccountId: who[side].publicId!, toAccountId: who[other].publicId!, amountCents }, context, answer);
      } else {
        const others = people.filter((person) => person !== who);
        const recipient = others[pick(3)];
        target = recipient.hand.checking;
        const short = amountCents - free(from);
        if (amountCents > p2p.perTransferCents) expected = TransferRefusal.OverTransferLimit;
        else if ((who.paid.get(recipient.id) ?? 0) + amountCents > p2p.newRecipientCents) expected = TransferRefusal.OverNewRecipientLimit;
        else if (who.sentToday + amountCents > p2p.perDayCents) expected = TransferRefusal.OverDailyLimit;
        else if (short > 0) {
          if (side === "checking" && who.isProtected && free(who.hand.savings) >= short) cover = short;
          else expected = TransferRefusal.InsufficientFunds;
        }
        onDone = () => {
          who.paid.set(recipient.id, (who.paid.get(recipient.id) ?? 0) + amountCents);
          who.sentToday += amountCents;
        };
        const confirmation = await confirmedId(who, recipient);
        work = () => transferService.sendToMember({ fromAccountId: who[side].publicId!, confirmation, amountCents, note: `Number ${i}` }, context, answer);
      }
      let outcome = "done";
      let transfer: ITransferDto | null = null;
      try {
        transfer = (await work()).body as ITransferDto;
      } catch (error) {
        if (!(error instanceof TransferRefused)) throw error;
        outcome = error.reason;
      }
      expect(outcome, `request ${i}`).toBe(expected);
      count(cover ? "covered from savings" : outcome);
      if (!transfer) continue;
      expect(transfer.overdraftCents).toBe(cover);
      who.hand.savings.balance -= cover;
      who.hand.checking.balance += cover;
      from.balance -= amountCents;
      target.balance += amountCents;
      onDone();
      done.push({ reference: transfer.reference, moves: [[from, -amountCents], [target, amountCents]] });
      if (next() < 0.1) expect((await work()).body).toEqual(transfer); // a repeat moves nothing
    }

    // Enough of everything for this to mean something.
    expect(tally.done).toBeGreaterThan(150);
    for (const what of ["held", "a day later", "reversed", "covered from savings", ...[TransferRefusal.OverTransferLimit, TransferRefusal.OverNewRecipientLimit, TransferRefusal.OverDailyLimit, TransferRefusal.InsufficientFunds]]) {
      expect(tally[what] ?? 0, `${what} in ${JSON.stringify(tally)}`).toBeGreaterThan(3);
    }
    for (const { hand, sentToday, id, ...who } of people) {
      for (const side of ["checking", "savings"] as const) {
        expect(await account(who[side].id)).toMatchObject({ balanceCents: hand[side].balance, holdsCents: hand[side].held });
        expect(free(hand[side])).toBeGreaterThanOrEqual(0);
      }
      expect((await TransferUsage.findOne({ memberId: id }).lean())?.sentCents ?? 0).toBe(sentToday);
    }
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, 240_000);
});
