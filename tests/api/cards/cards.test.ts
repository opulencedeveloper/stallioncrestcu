import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as cardList } from "@/app/api/v1/cards/route";
import { GET as cardGet } from "@/app/api/v1/cards/[id]/route";
import { POST as freezeRoute } from "@/app/api/v1/cards/[id]/freeze/route";
import { POST as unfreezeRoute } from "@/app/api/v1/cards/[id]/unfreeze/route";
import { POST as reportLostRoute } from "@/app/api/v1/cards/[id]/report-lost/route";
import { POST as pinRoute } from "@/app/api/v1/cards/[id]/pin/route";
import mongoose from "mongoose";
import { CONFIRM_FAILURE_MESSAGE } from "@/lib/server/auth/constant";
import { AuditAction } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import Card from "@/lib/server/card/entity";
import config from "@/lib/server/config";
import SignInLock from "@/lib/server/lockout/entity";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { call, CookieJar, type CallOptions } from "../../support/http";
import { createMfaMember, createSignedInStaff, exhaust, totpCode, forgetLastCode } from "../../support/security";
import { createPayer, freshRateLimits, type Payer } from "../../support/transfers";

const PASSWORD = "correct horse battery staple";
type Handler = Parameters<typeof call>[0];
interface CardDto { id: string; last4: string; maskedNumber: string; expMonth: number; expYear: number; status: string; hasPin: boolean; accountId: string; lostOn: string | null }
interface Who { jar: CookieJar; ip?: string }

const as = (who: Who, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const listOf = async (who: Who) => (await call(cardList, "/api/v1/cards", as(who))).body.data as { current: CardDto | null; lost: CardDto[]; needsCode: boolean };
const write = (handler: Handler, action: string) => (who: Who, id: string, extra: Partial<CallOptions> = {}) =>
  call(handler, `/api/v1/cards/${id}/${action}`, as(who, { method: "POST", params: { id }, ...extra }));
const freeze = write(freezeRoute, "freeze");
const unfreeze = write(unfreezeRoute, "unfreeze");
const reportLost = write(reportLostRoute, "report-lost");
const setPin = (who: Who, id: string, body: Record<string, unknown>, extra: Partial<CallOptions> = {}) => write(pinRoute, "pin")(who, id, { body, ...extra });
const pinBody = (pin: string, extra: Record<string, unknown> = {}) => ({ password: PASSWORD, pin, pinAgain: pin, ...extra });

let who: Payer;
let card: CardDto;

afterEach(() => vi.restoreAllMocks());

beforeEach(async () => {
  who = await createPayer("Jordan", "Sample");
  card = (await listOf(who)).current!;
});

describe("the debit card (D56, CARD-001)", () => {
  it("is issued with checking: masked, our own, no number beyond the last 4, no CVV, no network", async () => {
    const { current, lost, needsCode } = await listOf(who);
    expect([lost, needsCode]).toEqual([[], false]);
    expect(Object.keys(current!).sort()).toEqual(["accountId", "accountMaskedNumber", "expMonth", "expYear", "hasPin", "id", "last4", "lostOn", "maskedNumber", "nameOnCard", "status"]);
    expect(current).toMatchObject({ status: "active", hasPin: false, lostOn: null, accountId: who.checking.publicId, maskedNumber: `•••• ${current!.last4}`, nameOnCard: "JORDAN SAMPLE" });
    expect(current!.last4).toMatch(/^\d{4}$/);
    const year = new Date().getUTCFullYear();
    expect(current!.expYear - year).toBeGreaterThanOrEqual(config.cards.yearsValid - 1);
    const text = JSON.stringify(await listOf(who));
    // No run of 13 to 19 digits, no CVV, no network, anywhere in the answer.
    expect(text).not.toMatch(/\d{13,19}/);
    expect(text).not.toMatch(/cvv|cvc|visa|mastercard|amex|discover|pinHash|argon/i);
    const stored = (await Card.findOne({ publicId: card.id }).lean())!;
    expect(Object.keys(stored)).not.toContain("number");
    expect(await AuditLog.countDocuments({ action: AuditAction.CardIssued })).toBe(1);
  });

  it("answers not found for another member's card and an unknown one, by id and in every action", async () => {
    const other = await createPayer("Riley", "Example");
    const foreign = (await listOf(other)).current!;
    expect((await call(cardGet, `/api/v1/cards/${foreign.id}`, as(who, { params: { id: foreign.id } }))).status).toBe(404);
    expect((await call(cardGet, `/api/v1/cards/${card.id}`, as(who, { params: { id: card.id } }))).status).toBe(200);
    for (const id of [foreign.id, "nope", "0".repeat(16)]) {
      for (const action of [freeze, unfreeze, reportLost]) expect((await action(who, id)).status, id).toBe(404);
      expect((await setPin(who, id, pinBody("2580"))).status).toBe(404);
    }
    expect((await listOf(other)).current).toMatchObject({ status: "active", hasPin: false });
  });
});

describe("freeze and unfreeze (CARD-002)", () => {
  it("one press each, safe twice, audited and told", async () => {
    const first = await freeze(who, card.id);
    expect([first.status, first.body.description, (first.body.data as { changed: boolean }).changed]).toEqual([200, "Your card is frozen.", true]);
    expect((await freeze(who, card.id)).body).toMatchObject({ description: "Your card was already frozen.", data: { changed: false } });
    expect((await listOf(who)).current!.status).toBe("frozen");
    expect((await unfreeze(who, card.id)).body).toMatchObject({ description: "Your card is active again.", data: { changed: true } });
    expect((await unfreeze(who, card.id)).body.data).toMatchObject({ changed: false });
    expect((await AuditLog.find({ action: mongoose.trusted({ $in: [AuditAction.CardFrozen, AuditAction.CardUnfrozen] }) }).sort({ seq: 1 }).lean()).map((r) => r.action)).toEqual([AuditAction.CardFrozen, AuditAction.CardUnfrozen]);
    const told = await Notification.find({ kind: mongoose.trusted({ $in: [NotificationKind.CardFrozen, NotificationKind.CardUnfrozen] }) }).sort({ _id: 1 }).lean();
    expect(told.map(({ kind, link, email }) => [kind, link, email])).toEqual([
      [NotificationKind.CardFrozen, { type: "card", id: card.id }, undefined],
      [NotificationKind.CardUnfrozen, { type: "card", id: card.id }, undefined],
    ]);
  });

  it("twenty presses at once make one change", async () => {
    const answers = await Promise.all(Array.from({ length: 20 }, (_, n) => freeze(who, card.id, { ip: `192.0.2.${n + 1}` })));
    expect(answers.map(({ status }) => status)).toEqual(Array(20).fill(200));
    expect(answers.filter(({ body }) => (body.data as { changed: boolean }).changed)).toHaveLength(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.CardFrozen })).toBe(1);
  });
});

describe("report lost (CARD-004)", () => {
  it("for good, with one replacement at once: new last 4, active, no PIN; told by email too", async () => {
    await setPin(who, card.id, pinBody("2580"));
    const answer = await reportLost(who, card.id);
    expect([answer.status, answer.body.description]).toEqual([200, "Your card is reported lost. Your new card is ready."]);
    const { current, lost } = await listOf(who);
    expect(lost.map(({ id, status }) => [id, status])).toEqual([[card.id, "lost"]]);
    expect(current).toMatchObject({ status: "active", hasPin: false, accountId: who.checking.publicId });
    expect(current!.last4).not.toBe(card.last4);
    expect(current!.id).not.toBe(card.id);
    for (const action of [freeze, unfreeze]) expect((await action(who, card.id)).status).toBe(409);
    expect((await setPin(who, card.id, pinBody("1357"))).status).toBe(409);
    expect((await reportLost(who, card.id)).body).toMatchObject({ description: "This card was already reported lost. Your new card is ready.", data: { changed: false } });
    const told = (await Notification.findOne({ kind: NotificationKind.CardLost }).lean())!;
    expect(told.email).toBeDefined();
    expect(told.body).toContain(card.last4);
  });

  it("twenty at once make exactly one replacement", async () => {
    const answers = await Promise.all(Array.from({ length: 20 }, (_, n) => reportLost(who, card.id, { ip: `192.0.2.${n + 1}` })));
    expect(answers.every(({ status }) => status === 200)).toBe(true);
    expect(answers.filter(({ body }) => (body.data as { changed: boolean }).changed)).toHaveLength(1);
    expect(await Card.countDocuments({ accountId: who.checking._id })).toBe(2);
    expect(await Card.countDocuments({ accountId: who.checking._id, current: true })).toBe(1);
  });

  it("against a freeze at the same moment: one consistent state", async () => {
    await Promise.all([freeze(who, card.id), reportLost(who, card.id)]);
    const { current, lost } = await listOf(who);
    expect(lost.map(({ status }) => status)).toEqual(["lost"]);
    expect(current!.status).toBe("active");
  });

  it("at most 3 a day per member", async () => {
    for (let n = 0; n < 3; n++) expect((await reportLost(who, (await listOf(who)).current!.id)).status).toBe(200);
    const refused = await reportLost(who, (await listOf(who)).current!.id);
    expect([refused.status, refused.body.data]).toEqual([429, { reason: "too_many_reports" }]);
    expect((await listOf(who)).lost).toHaveLength(3);
  });
});

describe("the PIN (CARD-003)", () => {
  it("set, then changed; hashed with argon2; the answer, audit, notification and logs never hold it", async () => {
    const logged: string[] = [];
    for (const level of ["info", "warn", "error", "debug", "log"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")));
    const set = await setPin(who, card.id, pinBody("2580"));
    expect([set.status, set.body.description]).toEqual([200, "Your PIN is set."]);
    const changed = await setPin(who, card.id, pinBody("1357"));
    expect([changed.status, changed.body.description]).toEqual([200, "Your PIN is changed."]);
    expect((await listOf(who)).current!.hasPin).toBe(true);
    const stored = (await Card.findOne({ publicId: card.id }).select("+pinHash").lean())!;
    expect(stored.pinHash).toMatch(/^\$argon2id\$/);
    const everything = [
      JSON.stringify([set.body, changed.body, await listOf(who)]),
      JSON.stringify(await AuditLog.find().lean()),
      JSON.stringify(await Notification.find().lean()),
      logged.join("\n"),
    ].join("\n");
    for (const pin of ["2580", "1357"]) expect(everything).not.toContain(pin);
    expect((await AuditLog.find({ action: mongoose.trusted({ $in: [AuditAction.CardPinSet, AuditAction.CardPinChanged] }) }).sort({ seq: 1 }).lean()).map((r) => r.action)).toEqual([AuditAction.CardPinSet, AuditAction.CardPinChanged]);
    expect((await Notification.find({ kind: mongoose.trusted({ $in: [NotificationKind.CardPinSet, NotificationKind.CardPinChanged] }) }).lean()).every(({ email }) => email)).toBe(true);
  });

  it("refuses every weak PIN under its field, without counting a try toward the lock", async () => {
    const refusals: [string, string, string][] = [
      ["123", "123", "pin"],
      ["12a4", "12a4", "pin"],
      ["2580", "2581", "pinAgain"],
      ["7777", "7777", "pin"],
      ["1234", "1234", "pin"],
      ["9876", "9876", "pin"],
      ["8901", "8901", "pin"],
      ["2109", "2109", "pin"],
      [card.last4, card.last4, "pin"],
    ];
    for (const [pin, pinAgain, field] of refusals) {
      await freshRateLimits();
      const answer = await setPin(who, card.id, { password: PASSWORD, pin, pinAgain });
      expect([answer.status, (answer.body.data as { field: string }[])[0].field], pin).toEqual([400, field]);
      // Only the fixed words, which name 1234 and 9876 as examples.
      if (!["1234", "9876"].includes(pin)) expect(answer.body.description).not.toContain(pin);
    }
    expect(await SignInLock.countDocuments()).toBe(0);
    expect((await listOf(who)).current!.hasPin).toBe(false);
  });

  it("a wrong password counts toward the sign-in lock, with the one generic message, and is audited without the PIN", async () => {
    const answer = await setPin(who, card.id, pinBody("2580", { password: "not the password at all" }));
    expect([answer.status, answer.body.description]).toEqual([400, CONFIRM_FAILURE_MESSAGE]);
    const lock = (await SignInLock.findOne().lean()) as { tries?: unknown[] } | null;
    expect(lock?.tries).toHaveLength(1);
    const failure = (await AuditLog.findOne({ action: AuditAction.CardPinFailure }).lean())!;
    expect(failure.reason).toBe("not_confirmed");
    expect(JSON.stringify(failure)).not.toContain("2580");
    expect((await listOf(who)).current!.hasPin).toBe(false);
  });

  it("with two-step sign-in on, the code is needed too", async () => {
    const member = await createMfaMember();
    const own = (await listOf(member)).current!;
    expect((await listOf(member)).needsCode).toBe(true);
    const missing = await setPin(member, own.id, { password: member.input.password, pin: "2580", pinAgain: "2580" });
    expect([missing.status, missing.body.data]).toEqual([400, { reason: "code_required" }]);
    await forgetLastCode();
    const good = await setPin(member, own.id, { password: member.input.password, code: totpCode(member.key), pin: "2580", pinAgain: "2580" });
    expect(good.status).toBe(200);
  });

  it("two changes at once leave one of them, whole", async () => {
    const answers = await Promise.all([setPin(who, card.id, pinBody("2580")), setPin(who, card.id, pinBody("1357", {}), { ip: "192.0.2.9" })]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 200]);
    const stored = (await Card.findOne({ publicId: card.id }).select("+pinHash").lean())!;
    expect(stored.pinHash).toMatch(/^\$argon2id\$/);
    expect(await AuditLog.countDocuments({ action: mongoose.trusted({ $in: [AuditAction.CardPinSet, AuditAction.CardPinChanged] }) })).toBe(2);
  });

  it(`at most ${config.security.rateLimits.cardPinAccount.limit} tries an hour per member, from any address`, async () => {
    const { limit } = config.security.rateLimits.cardPinAccount;
    const statuses = [];
    for (let n = 0; n <= limit; n++) statuses.push((await setPin(who, card.id, pinBody("7777"), { ip: `192.0.2.${n + 1}` })).status);
    expect(statuses).toEqual([...Array(limit).fill(400), 429]);
  });
});

describe.each([
  ["freeze", (w: Who, extra: Partial<CallOptions>) => freeze(w, card.id, extra), RateLimitBucket.CardChanges, "cardChangesAccount"],
  ["unfreeze", (w: Who, extra: Partial<CallOptions>) => unfreeze(w, card.id, extra), RateLimitBucket.CardChanges, "cardChangesAccount"],
  ["report-lost", (w: Who, extra: Partial<CallOptions>) => reportLost(w, card.id, extra), RateLimitBucket.CardChanges, "cardChangesAccount"],
  ["pin", (w: Who, extra: Partial<CallOptions>) => setPin(w, card.id, pinBody("2580"), extra), RateLimitBucket.CardPin, "cardPinAccount"],
] as const)("POST cards/[id]/%s has every check", (_, send, byClient, byMember) => {
  // The cards only: signing staff in writes audit records of its own.
  const state = async () => JSON.stringify(await Card.find().select("+pinHash").sort({ _id: 1 }).lean());
  let before: string;
  beforeEach(async () => {
    before = await state();
  });
  it("401 signed out and with a staff token; 403 without CSRF or from another site", async () => {
    expect((await send({ jar: new CookieJar() }, {})).status).toBe(401);
    const staff = await createSignedInStaff();
    expect((await send({ jar: staff.jar }, {})).status).toBe(401);
    for (const csrf of ["missing", "wrong"] as const) expect((await send(who, { csrf })).status).toBe(403);
    expect((await send(who, { origin: "https://evil.example" })).status).toBe(403);
    expect(await state()).toBe(before);
  });

  it("400 for an unknown field", async () => {
    const answer = await send(who, { body: { extra: 1, ...(_ === "pin" ? pinBody("2580") : {}) } });
    expect([answer.status, answer.body.description]).toEqual([400, '"extra" is not allowed']);
    expect(await state()).toBe(before);
  });

  it("429 per address and per member", async () => {
    await exhaust(byClient, "192.0.2.50");
    expect((await send(who, { ip: "192.0.2.50" })).status).toBe(429);
    await freshRateLimits();
    const { limit } = config.security.rateLimits[byMember];
    for (let n = 0; n < limit; n++) await send(who, { ip: `192.0.2.${n + 1}`, body: { extra: 1 } });
    expect((await send(who, { ip: "192.0.2.201" })).status).toBe(429);
  });
});
