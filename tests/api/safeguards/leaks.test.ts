import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as resend } from "@/app/api/v1/auth/resend-code/route";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import { GET as readDetails, POST as addDetails } from "@/app/api/v1/members/me/details/route";
import AuditLog from "@/lib/server/audit/entity";
import EmailOutbox from "@/lib/server/email/entity";
import LinkedAccount from "@/lib/server/linked-account/entity";
import Member from "@/lib/server/member/entity";
import RateLimit from "@/lib/server/rate-limit/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { logger } from "@/lib/server/utils/logger";
import { CLOSED, detailsOf, link, linkedOf, submit, OUT, WORKS } from "../../support/external";
import { call, CookieJar, type CallOptions } from "../../support/http";
import { formsOf, LeakWatch } from "../../support/leaks";
import { application, latestCode } from "../../support/members";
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

let network = 0;
const address = () => `198.19.0.${(network += 1)}`;
const post = (route: Parameters<typeof call>[0], path: string, body: unknown, options: Partial<CallOptions> = {}) => watch.answer(call(route, path, { method: "POST", body, ...options }));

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
  it("Social Security numbers: applying, failing, a number in use, refused ones, details later, staff search, a stop halfway", async () => {
    const apply = async (ssn: string, overrides: Record<string, unknown> = {}) => {
      const [jar, ip] = [new CookieJar(), address()];
      const input = application({ ssn, ...overrides });
      const { status } = await post(signUp, "/api/v1/auth/sign-up", input, { jar, ip });
      return { status, input, jar, ip, verify: async () => post(verifyEmail, "/api/v1/auth/verify-email", { email: input.email, code: await latestCode(input.email) }, { jar, ip }) };
    };
    // Opened: with dashes, without, and a specimen number.
    const first = await apply(watch.typed("opened", numberedSsn(7101)));
    expect((await first.verify()).status).toBe(200);
    const second = await apply(watch.typed("opened, no dashes", numberedSsn(7102)).replace(/-/g, ""));
    expect((await second.verify()).status).toBe(200);
    expect((await (await apply(watch.typed("specimen", "219-09-9999"))).verify()).status).toBe(200);
    // Not opened, and never finished.
    expect((await (await apply(watch.typed("failing", "934-24-9001"))).verify()).status).toBe(422);
    expect((await (await apply(first.input.ssn)).verify()).status).toBe(422);
    const waiting = await apply(watch.typed("waiting", numberedSsn(7103)));
    await RateLimit.deleteMany({});
    await post(resend, "/api/v1/auth/resend-code", { email: waiting.input.email }, { ip: address() });
    // The same email again with another number.
    expect((await apply(watch.typed("existing email", numberedSsn(7104)), { email: first.input.email })).status).toBe(201);
    // Refused by the rule, in the field and in fields it doesn't belong to.
    for (const [name, number] of [["next to a specimen", "123-45-6788"], ["outside the range", "912-19-1234"], ["like a tax number", "912-70-1234"]] as const) {
      expect((await apply(watch.typed(name, number))).status).toBe(400);
      expect((await apply(number.replace(/-/g, ""))).status).toBe(400);
    }
    const elsewhere = watch.typed("in other fields", numberedSsn(7105));
    expect((await apply(numberedSsn(7106), { taxNumber: elsewhere })).status).toBe(400);
    expect((await apply(numberedSsn(7106), { phone: elsewhere })).status).toBe(400);
    // A stop after each write of an opening: the errors are logged.
    const stopped = await apply(watch.typed("stopped", numberedSsn(7107)));
    for (let failAfter = 1; failAfter <= 3; failAfter += 1) {
      await RateLimit.deleteMany({});
      await Member.updateOne({ email: stopped.input.email }, { $set: { "emailVerification.attempts": 0 } });
      expect((await withWrites(failAfter, stopped.verify)).result.status).toBe(500);
    }
    // Details later: refused, in use, taken.
    await Member.updateOne({ email: second.input.email }, { $unset: { ssn: 1, citizenship: 1, employmentStatus: 1, occupation: 1, eligibility: 1, electronicConsentAt: 1 } });
    const later = (ssn: string) => post(addDetails, "/api/v1/members/me/details", { ssn, citizenship: "us_citizen", employmentStatus: "retired", eligibility: "family", acceptTerms: true, acceptElectronicDocuments: true }, { jar: second.jar, ip: second.ip });
    expect((await later(watch.typed("refused later", "078-05-1121"))).status).toBe(400);
    expect((await later(first.input.ssn)).status).toBe(422);
    expect((await later(watch.typed("later", numberedSsn(7108)))).status).toBe(201);
    await watch.answer(call(readDetails, "/api/v1/members/me/details", { jar: second.jar, ip: second.ip }));
    // Typed where a password belongs.
    expect((await post(signIn, "/api/v1/auth/sign-in", { email: first.input.email, password: watch.typed("as a password", numberedSsn(7109)) }, { ip: address() })).status).toBe(401);
    // Staff: a search by the number, and the member's page.
    const { jar } = await createSignedInStaff(StaffRole.Support);
    for (const query of [first.input.ssn, first.input.ssn.replace(/-/g, ""), elsewhere]) {
      const answer = await watch.answer(search({ jar }, { query }));
      expect([answer.status, answer.data]).not.toEqual([200, expect.objectContaining({ members: [expect.anything()] })]);
    }
    const id = String((await Member.findOne({ email: first.input.email }).lean())!._id);
    const page = await watch.answer(overview({ jar }, await publicIdOf(id)));
    expect(JSON.stringify(page.body)).toContain(`"ssnLast4":"${first.input.ssn.slice(-4)}"`);

    expect(watch.logs.length).toBeGreaterThan(5);
    expect(watch.answers.length).toBeGreaterThan(25);
    expect(await EmailOutbox.countDocuments()).toBeGreaterThan(7);
    expect(await AuditLog.countDocuments()).toBeGreaterThan(10);
    expect(await watch.find()).toEqual([]);
    // What is kept instead: sealed, the last 4 and, except for a specimen
    // number, the keyed hash.
    const kept = (await Member.find().select("+ssn.sealed +ssn.hash").lean()).filter((member) => member.ssn);
    expect(kept.length).toBeGreaterThan(3);
    for (const { ssn } of kept) expect([ssn!.last4.length, typeof ssn!.sealed]).toEqual([4, "string"]);
  }, 90_000);

  it("account numbers at other banks: linked, twice, wrong, renamed, sent to, a stop halfway", async () => {
    const who = await createPayer("Jordan", "Example");
    const good = [WORKS, CLOSED, ["brindlecove", "990077778888", "savings"]] as const;
    good.forEach(([bank, number]) => watch.typed(bank, number));
    const [{ linked }] = [await watch.answer(link(who, good[0])), await watch.answer(link(who, good[1])), await watch.answer(link(who, good[2]))];
    expect((await watch.answer(link(who, good[0]))).status).toBe(409);
    const wrong = watch.typed("wrong", "880012344021");
    expect((await watch.answer(link(who, ["larkmoor", wrong, "checking"]))).status).toBe(400);
    expect((await watch.answer(link(who, WORKS, { iban: wrong }))).status).toBe(400);
    expect((await watch.answer(link(who, WORKS, { routingNumber: watch.typed("routing number", "121000002") }))).status).toBe(400);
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
