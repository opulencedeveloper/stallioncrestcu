import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import ts from "typescript";
import { beforeEach, describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { Transfer } from "@/lib/server/transfer/entity";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { call, CookieJar, type CallOptions } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer, find, freshRateLimits, type Payer } from "../../support/transfers";

// SEC-006, LED-007: finds every route that can move money by following the
// calls in the code, and holds each one to the same list of checks.

const API = path.resolve("src/app/api");
const SERVER = path.resolve("src/lib/server");

// Reach ledgerService.post for the opening deposits only (D34): fixed
// amounts with fixed keys, nothing the caller chooses.
const OPENING_DEPOSITS_ONLY = ["v1/auth/mfa", "v1/auth/sign-in", "v1/auth/verify-email"];

// One valid request per money route. A new money route fails until it is
// added here, and then has to pass every check below.
const MONEY_ROUTES: Record<string, (who: Payer, to: Payer) => Promise<Record<string, unknown>>> = {
  "v1/transfers/internal": async (who) => ({ fromAccountId: who.checking.publicId, toAccountId: who.savings.publicId, amountCents: 100 }),
  "v1/transfers/member": async (who, to) => ({ fromAccountId: who.checking.publicId, confirmation: (await find(who, to.email)).found.confirmation, amountCents: 100 }),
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

const MOVES_MONEY = ["ledgerService.post", "ledgerService.reverse", "ledgerService.write"];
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

  it("is one of the known ones", () => {
    const found = routes.filter(({ source }) => reachesMoney(source)).map(({ name }) => name).sort();
    expect(found).toEqual([...OPENING_DEPOSITS_ONLY, ...Object.keys(MONEY_ROUTES)].sort());
  });

  it("no GET among them", () => {
    for (const { name, source } of routes) if (name in MONEY_ROUTES) expect(source.match(/export const \w+/g), name).toEqual(["export const POST"]);
  });
});

describe.each(Object.keys(MONEY_ROUTES))("POST %s has every check (SEC-006, LED-007)", (name) => {
  let who: Payer;
  let body: Record<string, unknown>;
  let before: string;
  let handler: (req: NextRequest, context: never) => Promise<Response>;
  const state = async () => JSON.stringify([{ ...(await moneyState()), audits: 0 }, await Transfer.countDocuments()]);
  const send = (options: Partial<CallOptions> = {}, key: string | null = randomUUID()) =>
    call(handler, `/api/${name}`, { method: "POST", body, jar: who.jar, ip: who.ip, ...options, headers: { ...(key && { "idempotency-key": key }), ...options.headers } });

  beforeEach(async () => {
    ({ POST: handler } = (await import(/* @vite-ignore */ path.join(API, name, "route.ts"))) as { POST: typeof handler });
    who = await createPayer("Jordan", "Sample");
    body = await MONEY_ROUTES[name](who, await createPayer("Riley", "Example"));
    before = await state();
  });

  it("works when everything is right", async () => {
    expect((await send()).status).toBe(201);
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
      for (const value of [undefined, null, { $ne: "" }, ["a"]]) expect((await send({ body: { ...body, [field]: value } })).status, field).toBe(400);
    }
    for (const rawBody of ["", "{", "[]", "5"]) expect((await send({ body: undefined, rawBody })).status).toBe(400);
    expect(await state()).toBe(before);
  });

  it("429 per address, for everyone behind it", async () => {
    await exhaust(RateLimitBucket.Transfers, "192.0.2.50");
    const answer = await send({ ip: "192.0.2.50" });
    expect([answer.status, answer.res.headers.get("retry-after")]).toEqual([429, expect.stringMatching(/^\d+$/)]);
    expect((await send({ ip: "192.0.2.51" })).status).toBe(201);
  });

  it("429 per member, from any address", async () => {
    await freshRateLimits();
    const { limit } = config.security.rateLimits.transfersAccount;
    const statuses = [];
    for (let i = 0; i < limit + 1; i++) statuses.push((await send({ ip: `192.0.2.${i + 1}`, body: {} })).status);
    expect(statuses).toEqual([...Array(limit).fill(400), 429]);
    expect((await send({ ip: "192.0.2.200" })).status).toBe(429);
    expect(await state()).toBe(before);
  });
});
