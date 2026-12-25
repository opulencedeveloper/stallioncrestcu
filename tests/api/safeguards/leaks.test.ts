import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import LinkedAccount from "@/lib/server/linked-account/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { logger } from "@/lib/server/utils/logger";
import { CLOSED, detailsOf, link, linkedOf, submit, OUT, WORKS } from "../../support/external";
import { formsOf, LeakWatch } from "../../support/leaks";
import { createSignedInStaff } from "../../support/security";
import { numberedSsn } from "../../support/ssn";
import { overview, publicIdOf, search } from "../../support/staff-members";
import { createPayer } from "../../support/transfers";
import { withWrites } from "../../support/writes";

// SAFE-006: what was typed as a Social Security number or an account number
// elsewhere is nowhere to be found again: only the sealed value and the last
// 4. First it is shown that the search finds what is planted.

let watch: LeakWatch;
beforeEach(() => {
  watch = new LeakWatch();
  watch.start();
});
afterEach(() => watch.stop());


describe("the search for leaks", () => {
  it("finds a number planted in a collection, a log, an email and an answer, in every form, and a plain hash of it", async () => {
    const number = watch.typed("planted", numberedSsn(7001));
    const account = watch.typed("account", "990055556666");
    expect(await watch.find()).toEqual([]);
    const digits = number.replace(/-/g, "");
    const hash = formsOf(number).find(([form]) => form === "sha256 hex")![1];
    const db = mongoose.connection.db!;
    await db.collection("members").insertOne({ note: { deep: [`typed ${number}`] } });
    await db.collection("idempotencyrecords").insertOne({ requestHash: hash });
    await db.collection("email_outbox").insertOne({ text: `Your number ${digits} was refused` });
    await db.collection("audit_logs").insertOne({ details: { to: "9900 5555 6666" } });
    logger.warn("Refused", { ssn: digits });
    logger.error("Failed", new Error(`duplicate key ${account}`));
    watch.answers.push(JSON.stringify({ description: `We can't accept ${number}` }));
    expect(await watch.find()).toEqual([
      "answer: planted (with dashes)",
      "collection audit_logs: account (with spaces)",
      "collection email_outbox: planted (digits)",
      "collection idempotencyrecords: planted (sha256 hex)",
      "collection members: planted (with dashes)",
      "log: account (digits)",
      "log: planted (digits)",
    ]);
    await Promise.all(["members", "idempotencyrecords", "email_outbox", "audit_logs"].map((name) => db.collection(name).deleteMany({})));
  });
});

describe("numbers that were typed (SAFE-006)", () => {
  it("account numbers at other banks: linked, twice, wrong, renamed, sent to, a stop halfway", async () => {
    const who = await createPayer("Jordan", "Example");
    const good = [WORKS, CLOSED, ["brindlecove", "990077778888", "savings"]] as const;
    good.forEach(([bank, number]) => watch.typed(bank, number));
    const [{ linked }] = [await watch.answer(link(who, good[0])), await watch.answer(link(who, good[1])), await watch.answer(link(who, good[2]))];
    expect((await watch.answer(link(who, good[0]))).status).toBe(409);
    // 18 digits: an account number has 4 to 17 (owner, 2026-12-25).
    const wrong = watch.typed("wrong", "880012344021998877");
    expect((await watch.answer(link(who, ["larkmoor", wrong, "checking"]))).status).toBe(400);
    expect((await watch.answer(link(who, WORKS, { iban: wrong }))).status).toBe(400);
    expect((await watch.answer(link(who, WORKS, { routingNumber: watch.typed("routing number", "12100000") }))).status).toBe(400);
    const stopped = watch.typed("stopped", "990011112222");
    for (const failAfter of [1, 2]) expect((await withWrites(failAfter, () => watch.answer(link(who, ["larkmoor", stopped, "checking"])))).result.status).toBe(500);
    const { status, transfer } = await watch.answer(submit(who, OUT, linked.id, 1000));
    expect(status).toBe(201);
    watch.answers.push(JSON.stringify([await linkedOf(who), await detailsOf(who, transfer.reference)]));
    const { jar } = await createSignedInStaff(StaffRole.Support);
    await watch.answer(overview({ jar }, await publicIdOf(who.id)));
    await watch.answer(search({ jar }, { query: WORKS[1] }));

    expect(await LinkedAccount.countDocuments()).toBe(3);
    expect(await watch.find()).toEqual([]);
    // Nor any routing number: the bank is kept, not its number.
    const everything = JSON.stringify(await Promise.all((await mongoose.connection.db!.collections()).map((collection) => collection.find({}).toArray())));
    for (const number of ["960000003", "970000002", "930000007"]) expect(everything.includes(number)).toBe(false);
  }, 60_000);
});
