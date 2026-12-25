import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import config from "@/lib/server/config";
import { Journal } from "@/lib/server/ledger/entity";
import IdempotencyKey from "@/lib/server/idempotency/entity";
import { RecipientConfirmation, Transfer } from "@/lib/server/transfer/entity";
import { moneyState } from "../../support/ledger";
import { createPayer, find, pay, payMember, refusals, sendOwn, setBalance } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

const state = async () => ({ ...(await moneyState()), audits: 0, transfers: await Transfer.countDocuments() });
const answer = ({ status, body }: { status: number; body: unknown }) => JSON.stringify([status, body]);

afterEach(() => vi.useRealTimers());

describe("the Idempotency-Key header (LED-007, D39)", () => {
  it.each([null, "", " ", "1", "not-a-uuid", "123e4567e89b12d3a456426614174000", "123e4567-e89b-12d3-a456-42661417400g", `${randomUUID()}, ${randomUUID()}`, "00000000-0000-0000-0000-000000000000"])("%j is refused and nothing moves", async (key) => {
    const who = await createPayer();
    const before = await state();
    const { status, body } = await sendOwn(who, 100, { key });
    expect([status, body.description]).toEqual([400, "This request needs an Idempotency-Key header with a UUID. Nothing moved."]);
    expect(await state()).toEqual(before);
    expect(await refusals()).toEqual(["invalid_idempotency_key"]);
  });

  it("the same key and content answers the first answer again, and nothing moves", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    for (const send of [(key: string) => sendOwn(jordan, 100, { key }), (key: string) => pay(jordan, found.confirmation, 200, { key, note: "Hi" })]) {
      const key = randomUUID();
      const first = await send(key);
      expect(first.status).toBe(201);
      const after = await state();
      // Also in capitals, and after everything it depended on has changed.
      await setBalance(jordan.checking.id, 0);
      const empty = await state();
      expect(empty).not.toEqual(after);
      expect(answer(await send(key))).toBe(answer(first));
      expect(answer(await send(key.toUpperCase()))).toBe(answer(first));
      expect(await state()).toEqual(empty);
      await setBalance(jordan.checking.id, 1000);
    }
  });

  it("an expired confirmation doesn't stop a repeat", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const key = randomUUID();
    const first = await pay(jordan, found.confirmation, 200, { key });
    await RecipientConfirmation.collection.deleteMany({});
    expect(answer(await pay(jordan, found.confirmation, 200, { key }))).toBe(answer(first));
    expect((await pay(jordan, found.confirmation, 200)).status).toBe(409);
  });

  it("the same key for anything else is a 422, and nothing moves", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const key = randomUUID();
    await pay(jordan, found.confirmation, 200, { key, note: "Hi" });
    const before = await state();
    for (const send of [
      () => pay(jordan, found.confirmation, 201, { key, note: "Hi" }),
      () => pay(jordan, found.confirmation, 200, { key, note: "Hi!" }),
      () => pay(jordan, found.confirmation, 200, { key }),
      () => pay(jordan, found.confirmation, 200, { key, note: "Hi", from: jordan.savings.publicId }),
      () => sendOwn(jordan, 200, { key }),
    ]) {
      const { status, body, refused } = await send();
      expect([status, body.description, refused.reason]).toEqual([422, "This request was already used for a different transfer. Nothing moved.", "idempotency_mismatch"]);
    }
    expect(await state()).toEqual(before);
  });

  it("two members can use the same key", async () => {
    const [a, b] = [await createPayer(), await createPayer()];
    const key = randomUUID();
    const [first, second] = [await sendOwn(a, 100, { key }), await sendOwn(b, 100, { key })];
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(first.transfer!.reference).not.toBe(second.transfer!.reference);
  });

  it("a refusal stores nothing: the same key works once the reason is gone", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 100 });
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const key = randomUUID();
    expect((await pay(jordan, found.confirmation, 200, { key })).refused.reason).toBe("insufficient_funds");
    expect((await pay(jordan, found.confirmation, 50001, { key })).refused.reason).toBe("over_new_recipient_limit");
    expect([await IdempotencyKey.countDocuments(), await Transfer.countDocuments()]).toEqual([0, 0]);
    await setBalance(jordan.checking.id, 200);
    expect((await pay(jordan, found.confirmation, 200, { key })).status).toBe(201);
  });

  it("after the 48 hours a repeat answers with the same transfer, another content with 422, and nothing moves", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 100 });
    const riley = await createPayer("Riley", "Example");
    const { protect } = await import("../../support/transfers");
    await protect(jordan);
    const { found } = await find(jordan, riley.email);
    const keys = [randomUUID(), randomUUID()];
    const sends = [(key: string, cents = 300) => pay(jordan, found.confirmation, cents, { key, note: "Hi" }), (key: string, cents = 500) => sendOwn(jordan, cents, { key, from: jordan.savings.publicId, to: jordan.checking.publicId })];
    const firsts = [await sends[0](keys[0]), await sends[1](keys[1])];
    const [record] = await IdempotencyKey.find().lean();
    expect(record.expiresAt.getTime() - record.createdAt.getTime()).toBe(48 * 60 * 60 * 1000);
    expect(config.idempotency.keepMs).toBe(48 * 60 * 60 * 1000);
    // What the TTL index does then.
    await IdempotencyKey.collection.deleteMany({});
    const before = await state();
    for (const [i, send] of sends.entries()) {
      expect(answer(await send(keys[i]))).toBe(answer(firsts[i]));
      expect((await send(keys[i], 7)).status).toBe(422);
    }
    expect(await state()).toEqual(before);
    expect(await Journal.countDocuments({ idempotencyKey: `transfer:${jordan.id}:${keys[0]}:overdraft` })).toBe(1);
  });

  it("what is stored holds no database id, email or number of the recipient", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    await payMember(jordan, riley, 100);
    const text = JSON.stringify((await IdempotencyKey.findOne().lean())!.responseBody);
    for (const secret of [riley.id, riley.email, riley.number, riley.checking.id, riley.checking.accountNumber!]) expect(text).not.toContain(secret);
  });
});
