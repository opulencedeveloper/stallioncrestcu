import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clock } from "@/lib/server/clock/service";
import Hold from "@/lib/server/hold/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { JobName } from "@/lib/server/job/enum";
import { JobLock, JobRun } from "@/lib/server/job/entity";
import { Journal } from "@/lib/server/ledger/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import LinkedAccount from "@/lib/server/linked-account/entity";
import Notification from "@/lib/server/notification/entity";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { externalTransferSteps } from "@/lib/server/external-transfer/steps";
import { at, cancel, clearing, CLOSED, goTo, IN, link, money, NO_MONEY, OUT, plainMonday, runJobs, runThrough, stored, submit } from "../../support/external";
import { moneyState } from "../../support/ledger";
import { emailsTo } from "../../support/members";
import { createPayer, find, freshRateLimits, pay, payLongAgo, setBalance, type Payer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

const TIMEOUT = 180_000;
let who: Payer;
let linked: string;
let monday: string;

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample", { checking: 100_00 });
  linked = (await link(who)).linked.id;
  monday = plainMonday();
  await goTo(monday);
});

const tally = (answers: { status: number; refused: { reason?: string } }[]) => {
  const counts: Record<string, number> = {};
  for (const { status, refused } of answers) counts[refused?.reason ?? status] = (counts[refused?.reason ?? status] ?? 0) + 1;
  return counts;
};

describe("at the same time (LED-008)", () => {
  it.each([OUT, IN])("the same key 20 times, %s: one transfer, and 20 answers that agree", async (kind) => {
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 20 }, () => submit(who, kind, linked, 50_00, { key })));
    expect(answers.map(({ status }) => status)).toEqual(Array(20).fill(201));
    expect(new Set(answers.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect([await Transfer.countDocuments(), await Hold.countDocuments()]).toEqual([1, kind === OUT ? 1 : 0]);
  }, TIMEOUT);

  it("20 different keys with money for one: exactly one hold", async () => {
    const answers = await Promise.all(Array.from({ length: 20 }, () => submit(who, OUT, linked, 100_00)));
    expect(tally(answers)).toEqual({ 201: 1, insufficient_funds: 19 });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 100_00, availableCents: 0 });
  }, TIMEOUT);

  it("sending out while a transfer to a member takes the same money: one of them", async () => {
    const riley = await createPayer("Riley", "Example");
    await setBalance(who.checking.id, 200_00);
    await payLongAgo(who, riley, 100_00);
    const { confirmation } = (await find(who, riley.email)).found;
    const seen = new Set<string>();
    for (let round = 0; round < 6; round++) {
      await freshRateLimits();
      const [out, paid] = await Promise.all([submit(who, OUT, linked, 100_00), pay(who, confirmation, 100_00)]);
      expect([out.status, paid.status].sort()).toEqual([201, 422]);
      seen.add(out.status === 201 ? "out" : "member");
      if (out.status === 201) await cancel(who, out.transfer.reference);
      else await setBalance(who.checking.id, 100_00);
      expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 0, availableCents: 100_00 });
    }
    expect(seen.size).toBeGreaterThan(0);
  }, TIMEOUT);

  it("cancelling at the moment of the cut-off job: exactly one of them wins", async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < 8; round++) {
      const { transfer } = await submit(who, round % 2 ? OUT : IN, linked, 10_00);
      const cutoff = at(monday, 16).getTime();
      // The member's request reads 3:59:59.999 PM and the job 4:00 PM.
      const inCancel = vi.spyOn(clock, "now").mockImplementation(() => new Date(new Error().stack!.includes("steps.ts") ? cutoff : cutoff - 1));
      const id = String((await stored(transfer.reference))._id);
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const [cancelled, moved] = await Promise.all([
        wait(round >= 4 ? 10 : 0).then(() => cancel(who, transfer.reference)),
        wait(round < 4 ? 10 : 0).then(() => externalTransferSteps.run(JobName.AchCutoff, id)),
      ]);
      inCancel.mockRestore();
      expect(cancelled.status === 200, `round ${round}`).toBe(!moved);
      const { status, journalIds } = await stored(transfer.reference);
      expect([status, journalIds.length]).toEqual(moved ? ["processing", 1] : ["cancelled", 0]);
      outcomes.add(status);
    }
    expect([...outcomes].sort()).toEqual(["cancelled", "processing"]);
  }, TIMEOUT);

  it("a job three times at once, with and without the lock: every transfer moves once", async () => {
    await setBalance(who.checking.id, 1_000_00);
    for (let i = 0; i < 6; i++) await submit(who, i % 2 ? OUT : IN, linked, 10_00);
    await goTo(monday, 16);
    const results = await Promise.all([runJobs([JobName.AchCutoff]), runJobs([JobName.AchCutoff]), runJobs([JobName.AchCutoff])]);
    expect(results.flat().map(({ status }) => status).sort()).toEqual(["done", "skipped", "skipped"]);
    expect(await Journal.countDocuments({ type: /^ach/ })).toBe(6);

    // The lock ran out under a slow run: the same transfers from all sides.
    await goTo(monday, 16, 30);
    await runThrough((await Transfer.findOne().lean())!.reference, "cutoff");
    const ids = (await Transfer.find().lean()).map(({ _id }) => String(_id));
    await goTo((await Transfer.findOne().lean())!.settlesOn!);
    const moved = await Promise.all([...ids, ...ids, ...ids].map((id) => externalTransferSteps.run(JobName.AchSettlement, id)));
    expect(moved.filter(Boolean)).toHaveLength(6);
    expect(await Journal.countDocuments({ type: /^ach/ })).toBe(12);
    expect(await clearing()).toEqual({ ach: 0, outside: 0 });
  }, TIMEOUT);

  it("a return while the rest of the account is spent: never below zero", async () => {
    const riley = await createPayer("Riley", "Example");
    await setBalance(who.checking.id, 200_00);
    await payLongAgo(who, riley, 100_00);
    const bad = (await link(who, NO_MONEY)).linked.id;
    const { transfer } = await submit(who, IN, bad, 100_00);
    await runThrough(transfer.reference, "settled");
    await goTo((await stored(transfer.reference)).returnsOn!);
    const { confirmation } = (await find(who, riley.email)).found;
    const [jobs, ...answers] = await Promise.all([runJobs([JobName.AchReturns]), ...Array.from({ length: 5 }, () => pay(who, confirmation, 60_00))]);
    expect(jobs[0]).toMatchObject({ done: 1, failed: 0 });
    expect(tally(answers)).toEqual({ 201: 1, insufficient_funds: 4 });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 40_00, holdsCents: 0, availableCents: 40_00 });
  }, TIMEOUT);

  it("two runs at once write one alert and send one email", async () => {
    const bad = (await link(who, CLOSED)).linked.id;
    const { transfer } = await submit(who, OUT, bad, 10_00);
    await runThrough(transfer.reference, "settled");
    await goTo((await stored(transfer.reference)).returnsOn!);
    await Promise.all([runJobs(), runJobs(), runJobs()]);
    expect(await Notification.countDocuments({ kind: /returned/ })).toBe(1);
    expect((await emailsTo(who.email)).filter(({ subject }) => /returned/.test(subject ?? ""))).toHaveLength(1);
  }, TIMEOUT);
});

describe("a failure after each write of each step (D33, D49)", () => {
  const everything = async () => ({
    ...(await moneyState()),
    transfers: (await Transfer.find().sort({ _id: 1 }).lean()).map((transfer) => JSON.stringify(transfer)),
    others: await Promise.all([TransferUsage, IdempotencyKey, Notification].map((model) => (model as typeof TransferUsage).countDocuments())),
    links: (await LinkedAccount.find().lean()).map(({ uses }) => uses),
  });

  // Stops after the first write, the second, and so on, until it goes
  // through. After each stop nothing may be left behind.
  async function stopEverywhere(work: () => Promise<boolean>) {
    const before = await everything();
    for (let failAfter = 1; ; failAfter++) {
      await freshRateLimits();
      const { result, seen } = await withWrites(failAfter, work);
      if (result) return { collections: new Set(seen), writes: seen.length };
      expect(await everything(), `after write ${failAfter}: ${seen.at(-1)}`).toEqual(before);
      expect((await ledgerVerifier.run()).problems).toEqual([]);
    }
  }
  const job = (name: JobName) => async () => {
    // As if the lock of the run that stopped had expired.
    await JobLock.deleteMany({});
    const [{ done, failed }] = await runJobs([name]);
    expect(done + failed).toBe(1);
    return failed === 0;
  };

  it.each([[OUT, CLOSED], [IN, NO_MONEY]] as const)("%s: submit, cut-off, settlement and return", async (kind, sample) => {
    const bad = (await link(who, sample)).linked.id;
    const key = randomUUID();
    const submitted = await stopEverywhere(async () => (await submit(who, kind, bad, 50_00, { key })).status === 201);
    expect(submitted.collections).toEqual(new Set(["linked_accounts", "transfer_usage", "transfers", "audit_logs", "idempotency_keys", ...(kind === OUT ? ["accounts", "holds"] : [])]));
    const { reference, settlesOn, returnsOn } = (await Transfer.findOne().lean())!;

    await goTo(monday, 16);
    const cutoff = await stopEverywhere(job(JobName.AchCutoff));
    expect(cutoff.collections).toEqual(new Set(["holds", "accounts", "journals", "ledger_entries", "audit_logs", "transfers"]));
    expect((await stored(reference)).status).toBe("processing");

    await goTo(settlesOn!);
    // Phase 5A (D55): the "posted" notification commits with the money.
    expect((await stopEverywhere(job(JobName.AchSettlement))).collections).toEqual(new Set(["accounts", "journals", "ledger_entries", "audit_logs", "transfers", "notifications"]));
    await goTo(returnsOn!);
    const returned = await stopEverywhere(job(JobName.AchReturns));
    expect(returned.collections.has("notifications")).toBe(true);
    expect(await stored(reference)).toMatchObject({ status: "returned", journalIds: { length: 3 } });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 100_00, holdsCents: 0, availableCents: 100_00 });
    expect(await Transfer.countDocuments()).toBe(1);
    expect(await JobRun.countDocuments({ status: "partly_failed" as never })).toBe(cutoff.writes + returned.writes + (await JobRun.countDocuments({ job: JobName.AchSettlement, status: "partly_failed" as never })));
  }, TIMEOUT);

  it("cancelling, failing at the cut-off, and the end of a hold", async () => {
    const one = await submit(who, OUT, linked, 50_00);
    const key = randomUUID();
    await stopEverywhere(async () => (await cancel(who, one.transfer.reference, { key })).status === 200);
    const incoming = await submit(who, IN, linked, 50_00);
    await runThrough(incoming.transfer.reference, "returned");
    await goTo((await stored(incoming.transfer.reference)).availableOn!);
    await stopEverywhere(job(JobName.HoldRelease));
    expect(await money(who.checking.id)).toEqual({ balanceCents: 150_00, holdsCents: 0, availableCents: 150_00 });
  }, TIMEOUT);
});
