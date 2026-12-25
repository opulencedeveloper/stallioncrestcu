import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import ts from "typescript";
import { beforeEach, describe, expect, it } from "vitest";
import { CheckDeposit } from "@/lib/server/check-deposit/entity";
import { Dispute } from "@/lib/server/dispute/entity";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import config from "@/lib/server/config";
import Hold from "@/lib/server/hold/entity";
import { HoldStatus } from "@/lib/server/hold/enum";
import { clock } from "@/lib/server/clock/service";
import { Schedule } from "@/lib/server/schedule/entity";
import { Transfer } from "@/lib/server/transfer/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { openCertificate } from "../../support/certificates";
import { makeCheck } from "../../support/checks";
import { link, OUT, submit } from "../../support/external";
import { call, CookieJar, type CallOptions } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { ABROAD_WORKS } from "../../support/international";
import { addPayee } from "../../support/payees";
import { createSchedule } from "../../support/schedules";
import { createSignedInStaff, exhaust } from "../../support/security";
import { submitDispute } from "../../support/reversals";
import { createPayer, find, freshRateLimits, payMember, type Payer } from "../../support/transfers";

// SEC-006, LED-007: finds every route that can move money by following the
// calls in the code, and holds each one to the same list of checks.

const API = path.resolve("src/app/api");
const SERVER = path.resolve("src/lib/server");

// Reach ledgerService.post for the opening deposits only (D34): fixed
// amounts with fixed keys, nothing the caller chooses.
const OPENING_DEPOSITS_ONLY = ["v1/auth/mfa", "v1/auth/sign-in", "v1/auth/verify-email"];

// Runs what is due and takes nothing from the caller but its secret (D49):
// no key, the state of each transfer is what keeps a step from running
// twice. Its own checks are in tests/api/jobs.
const JOBS_ONLY = ["internal/jobs/due"];

// Staff money routes: held to their own checks in tests/api/check-deposits
// (staff session, CheckDepositsReview, CSRF, Idempotency-Key per staff) and,
// from Phase 6A, tests/api/staff/holds.test.ts (HoldsManage, the same guards),
// and from Phase 6B tests/api/staff/reversals.test.ts and
// tests/api/disputes/disputes.test.ts (ReversalsRequest, ReversalsApprove,
// DisputesResolve, the same guards). The reversal requests route also lists
// them (GET): the list moves nothing.
const STAFF_MONEY = [
  "v1/staff/check-deposits/[id]/approve",
  "v1/staff/members/[publicId]/holds",
  "v1/staff/members/[publicId]/holds/[holdId]/release",
  "v1/staff/reversals",
  "v1/staff/reversals/[id]/approve",
  "v1/staff/disputes/[id]/provisional-credit",
  "v1/staff/disputes/[id]/resolve",
  // Phase 7C: cash at the counter, held to its own checks in
  // tests/api/staff/cash.test.ts (CashPost, CashApprove, the same guards).
  "v1/staff/cash",
  "v1/staff/cash/[id]/approve",
  // Owner, 2026-12-25: past activity, held to its own checks in
  // tests/api/staff/past-activity.test.ts (PastActivityPost, the same guards).
  "v1/staff/members/[publicId]/past-activity",
];

// One valid request per money route. A new money route fails until it is
// added here, and then has to pass every check below.
interface MoneyRoute {
  body: (who: Payer, to: Payer) => Promise<Record<string, unknown>>;
  // For an address with a part that varies.
  params?: (who: Payer) => Promise<Record<string, string>>;
  works?: number;
  // Its rate limits, per address and per member.
  buckets?: [RateLimitBucket, keyof typeof config.security.rateLimits];
}
const MONEY_ROUTES: Record<string, MoneyRoute> = {
  "v1/transfers/internal": { body: async (who) => ({ fromAccountId: who.checking.publicId, toAccountId: who.savings.publicId, amountCents: 100 }) },
  "v1/transfers/member": { body: async (who, to) => ({ fromAccountId: who.checking.publicId, confirmation: (await find(who, to.email)).found.confirmation, amountCents: 100 }) },
  "v1/transfers/external": { body: async (who) => ({ kind: OUT, accountId: who.checking.publicId, linkedAccountId: (await link(who)).linked.id, amountCents: 100 }) },
  "v1/transfers/billpay": { body: async (who) => ({ accountId: who.checking.publicId, payeeId: (await addPayee(who)).payee.id, amountCents: 100 }) },
  // Owner, 2026-12-25.
  "v1/transfers/international": {
    body: async (who) => ({ accountId: who.checking.publicId, country: "GB", bankName: "Harbour Bank", swift: "HRBRGB2L", recipientName: "Alex Morgan", iban: ABROAD_WORKS, amountCents: 100 }),
  },
  "v1/transfers/[reference]/cancel": {
    body: async () => ({}),
    params: async (who) => ({ reference: (await submit(who, OUT, (await link(who)).linked.id, 100)).transfer.reference }),
    works: 200,
  },
  "v1/certificates": { body: async (who) => ({ fromAccountId: who.savings.publicId, amountCents: 500_00, maturity: { action: "renew" }, termsAccepted: true }) },
  "v1/certificates/[id]/close": {
    body: async (who) => ({ toAccountId: who.savings.publicId }),
    params: async (who) => ({ id: (await openCertificate(who, 500_00, { action: "renew" })).certificate!.id }),
    works: 200,
  },
};

// Move no money themselves, so the scan can't find them, but are held to the
// same checks by name (D54): the job makes their transfers.
const tomorrow = () => calendarDate.addDays(calendarDate.of(clock.now()), 1);
const weekly = (who: Payer) => ({
  kind: "internal",
  fromAccountId: who.checking.publicId,
  toAccountId: who.savings.publicId,
  amountCents: 100,
  frequency: "weekly",
  startDate: tomorrow(),
  end: { type: "never" },
});
const aSchedule = async (who: Payer) => ({ id: (await createSchedule(who, weekly(who))).schedule.id });
const SCHEDULES: MoneyRoute["buckets"] = [RateLimitBucket.ScheduleChanges, "scheduleChangesAccount"];
const SCHEDULE_ROUTES: Record<string, MoneyRoute> = {
  "v1/schedules": { body: async (who) => weekly(who), buckets: SCHEDULES },
  "v1/schedules/[id]/change": { body: async () => ({ amountCents: 200 }), params: aSchedule, works: 200, buckets: SCHEDULES },
  "v1/schedules/[id]/skip": { body: async () => ({}), params: aSchedule, works: 200, buckets: SCHEDULES },
  "v1/schedules/[id]/cancel": { body: async () => ({}), params: aSchedule, works: 200, buckets: SCHEDULES },
};

function files(dir: string, pattern: RegExp): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full, pattern) : pattern.test(entry.name) ? [full] : [];
  });
}

// Every "object.method" a piece of code mentions (a call, or a method passed
// on as a value), plus its own "this.method" and plain function names.
function mentions(node: ts.Node, self: string) {
  const found = new Set<string>();
  const visit = (child: ts.Node) => {
    if (ts.isPropertyAccessExpression(child)) {
      if (child.expression.kind === ts.SyntaxKind.ThisKeyword) found.add(`${self}.${child.name.text}`);
      else if (ts.isIdentifier(child.expression)) found.add(`${child.expression.text}.${child.name.text}`);
    }
    if (ts.isIdentifier(child)) found.add(child.text);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

// Methods of every class whose instance is exported (`export const
// transferService = new TransferService()`), and every top-level function.
function callGraph(sources: string[]) {
  const graph = new Map<string, Set<string>>();
  for (const source of sources) {
    const file = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, true);
    const instances = new Map<string, string>();
    ts.forEachChild(file, (node) => {
      if (!ts.isVariableStatement(node)) return;
      for (const { name, initializer } of node.declarationList.declarations) {
        if (initializer && ts.isNewExpression(initializer)) instances.set(initializer.expression.getText(), name.getText());
      }
    });
    ts.forEachChild(file, (node) => {
      if (ts.isClassDeclaration(node) && node.name) {
        const instance = instances.get(node.name.text) ?? node.name.text;
        for (const member of node.members) if (member.name) graph.set(`${instance}.${member.name.getText()}`, mentions(member, instance));
      } else if (ts.isFunctionDeclaration(node) && node.name) graph.set(node.name.text, mentions(node, ""));
    });
  }
  return graph;
}

// Also what only places or ends a hold: it changes what can be spent.
const MOVES_MONEY = ["ledgerService.post", "ledgerService.reverse", "ledgerService.write", "holdService.place", "holdService.release", "holdService.consume"];
const graph = callGraph(files(SERVER, /\.ts$/).map((file) => fs.readFileSync(file, "utf8")));

function reachesMoney(source: string, calls = graph) {
  const seen = new Set<string>();
  const queue = [...mentions(ts.createSourceFile("route.ts", source, ts.ScriptTarget.Latest, true), "")];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...(calls.get(name) ?? []));
  }
  return MOVES_MONEY.some((name) => seen.has(name));
}

const routes = files(API, /^route\.ts$/).map((file) => ({ name: path.relative(API, path.dirname(file)), source: fs.readFileSync(file, "utf8") }));

describe("every route that can move money", () => {
  it("the scan follows calls through services, private methods and functions", () => {
    const calls = callGraph([
      "class A { run() { return this.hidden(); } private hidden() { return b.go(); } safe() { return 1; } } export const a = new A();",
      "class B { go = () => helper(); } export const b = new B();",
      "export function helper() { return ledgerService.post(); }",
    ]);
    expect([reachesMoney("a.run()", calls), reachesMoney("list.map(b.go)", calls), reachesMoney("a.safe()", calls)]).toEqual([true, true, false]);
  });

  it("the scan finds what only places, releases or uses up a hold", () => {
    for (const method of ["place", "release", "consume"]) {
      const calls = callGraph([`class A { run() { return holdService.${method}(); } } export const a = new A();`]);
      expect(reachesMoney("a.run()", calls), method).toBe(true);
    }
    const cancel = [...(graph.get("externalTransferService.cancel") ?? [])];
    expect(cancel).toContain("holdService.release");
    expect(cancel).not.toContain("ledgerService.post");
  });

  it("is one of the known ones", () => {
    const found = routes.filter(({ source }) => reachesMoney(source)).map(({ name }) => name).sort();
    expect(found).toEqual([...OPENING_DEPOSITS_ONLY, ...JOBS_ONLY, ...STAFF_MONEY, ...Object.keys(MONEY_ROUTES)].sort());
  });

  it("no GET among them", () => {
    for (const { name, source } of routes) if (name in MONEY_ROUTES) expect(source.match(/export const \w+/g), name).toEqual(["export const POST"]);
  });
});

// Submitting a check deposit moves no money yet, but counts towards the
// day's limit: the same checks, by name (D63).
const DEPOSIT_ROUTES: Record<string, MoneyRoute> = {
  "v1/check-deposits": {
    body: async (who) => ({
      accountId: who.checking.publicId,
      amountCents: 100,
      checkId: (await makeCheck(who)).check!.id,
    }),
  },
};

// A dispute moves no money when submitted or withdrawn, but takes the entry
// and a slot: the same checks, by name (D76).
const disputable = async (who: Payer, to: Payer) => {
  await payMember(who, to, 100);
  const journal = (await Journal.findOne({ type: JournalType.P2pTransfer }).sort({ _id: -1 }).lean())!;
  return { accountId: who.checking.publicId, reference: journal.reference, reason: "not_authorized", amountCents: 100, description: "Not me" };
};
const DISPUTE_ROUTES: Record<string, MoneyRoute> = {
  "v1/disputes": { body: disputable, buckets: [RateLimitBucket.DisputeChanges, "disputeChangesAccount"] },
  "v1/disputes/[id]/withdraw": {
    body: async () => ({}),
    params: async (who) => ({ id: (await submitDispute(who, await disputable(who, await createPayer("Casey", "Example")))).data.dispute.id }),
    works: 200,
    buckets: [RateLimitBucket.DisputeChanges, "disputeChangesAccount"],
  },
};

const ALL_ROUTES = { ...MONEY_ROUTES, ...SCHEDULE_ROUTES, ...DEPOSIT_ROUTES, ...DISPUTE_ROUTES };

describe.each(Object.keys(ALL_ROUTES))("POST %s has every check (SEC-006, LED-007)", (name) => {
  let who: Payer;
  let body: Record<string, unknown>;
  let params: Record<string, string> | undefined;
  const { works = 201, buckets: [byClient, byMember] = [RateLimitBucket.Transfers, "transfersAccount"] } = ALL_ROUTES[name];
  let before: string;
  let handler: (req: NextRequest, context: never) => Promise<Response>;
  const state = async () =>
    JSON.stringify([
      { ...(await moneyState()), audits: 0 },
      await Transfer.countDocuments(),
      await Hold.countDocuments({ status: HoldStatus.Active }),
      await Schedule.find({}, { history: 0 }).sort({ _id: 1 }).lean(),
      await CheckDeposit.countDocuments(),
      await Dispute.find({}, { status: 1, slot: 1, counts: 1 }).sort({ _id: 1 }).lean(),
    ]);
  const send = (options: Partial<CallOptions> = {}, key: string | null = randomUUID()) =>
    call(handler, `/api/${name}`, { method: "POST", body, params, jar: who.jar, ip: who.ip, ...options, headers: { ...(key && { "idempotency-key": key }), ...options.headers } });

  beforeEach(async () => {
    ({ POST: handler } = (await import(/* @vite-ignore */ path.join(API, name, "route.ts"))) as { POST: typeof handler });
    who = await createPayer("Jordan", "Sample");
    body = await ALL_ROUTES[name].body(who, await createPayer("Riley", "Example"));
    params = await ALL_ROUTES[name].params?.(who);
    before = await state();
  });

  it("works when everything is right", async () => {
    expect((await send()).status).toBe(works);
    expect(await state()).not.toBe(before);
  });

  it("401 signed out, with a staff token, and with a session that was ended", async () => {
    expect((await send({ jar: undefined })).status).toBe(401);
    const staff = await createSignedInStaff();
    expect((await send({ jar: staff.jar })).status).toBe(401);
    const crossed = new CookieJar();
    crossed.set("sc_at", staff.jar.get("sc_staff_at")!);
    expect((await send({ jar: crossed })).status).toBe(401);
    const { POST: signOut } = await import("@/app/api/v1/auth/sign-out/route");
    const access = who.jar.get("sc_at")!;
    await call(signOut, "/api/v1/auth/sign-out", { method: "POST", jar: who.jar });
    who.jar.set("sc_at", access);
    expect((await send()).status).toBe(401);
    expect(await state()).toBe(before);
  });

  it("403 without the right CSRF token, or from another site", async () => {
    for (const csrf of ["missing", "wrong"] as const) expect((await send({ csrf })).status, csrf).toBe(403);
    expect((await send({ origin: "https://evil.example" })).status).toBe(403);
    expect((await send({ headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect(await state()).toBe(before);
  });

  it("400 without an Idempotency-Key, or with one that isn't a UUID", async () => {
    for (const key of [null, "1", "x".repeat(36)]) {
      const answer = await send({}, key);
      expect([answer.status, answer.body.description]).toEqual([400, expect.stringContaining("Idempotency-Key")]);
    }
    expect(await state()).toBe(before);
  });

  it("400 for an unknown, missing or wrongly typed field, and for no JSON", async () => {
    for (const extra of ["extra", "balanceCents", "memberId", "recipientMemberId", "overdraftCents", "fee"]) {
      const answer = await send({ body: { ...body, [extra]: 1 } });
      expect([answer.status, answer.body.description]).toEqual([400, `"${extra}" is not allowed`]);
    }
    for (const field of Object.keys(body)) {
      // A schedule has more fields than the per-member limit has requests.
      await freshRateLimits();
      for (const value of [undefined, null, { $ne: "" }, ["a"]]) expect((await send({ body: { ...body, [field]: value } })).status, field).toBe(400);
    }
    // A request without fields may leave its body out.
    for (const rawBody of [...(Object.keys(body).length ? [""] : []), "{", "[]", "5"]) expect((await send({ body: undefined, rawBody })).status).toBe(400);
    expect(await state()).toBe(before);
  });

  it("429 per address, for everyone behind it", async () => {
    await exhaust(byClient, "192.0.2.50");
    const answer = await send({ ip: "192.0.2.50" });
    expect([answer.status, answer.res.headers.get("retry-after")]).toEqual([429, expect.stringMatching(/^\d+$/)]);
    expect((await send({ ip: "192.0.2.51" })).status).toBe(works);
  });

  it("429 per member, from any address", async () => {
    await freshRateLimits();
    const { limit } = config.security.rateLimits[byMember];
    const statuses = [];
    for (let i = 0; i < limit + 1; i++) statuses.push((await send({ ip: `192.0.2.${i + 1}`, body: { extra: 1 } })).status);
    expect(statuses).toEqual([...Array(limit).fill(400), 429]);
    expect((await send({ ip: "192.0.2.200" })).status).toBe(429);
    expect(await state()).toBe(before);
  });
});
