import fs from "node:fs";
import path from "node:path";
import type Joi from "joi";
import { describe, expect, it, vi } from "vitest";
import { BaseValidator } from "@/lib/server/utils/validator";

// STAFF-009 (D80): no staff action can set, type or edit a balance. Every
// staff route's request schema, read from the validator it really calls,
// has no field named for a balance, holds, a version or closedThrough, and
// no amount field outside this list (architecture.md D80).
const AMOUNT_FIELDS_ALLOWED: Record<string, string[]> = {
  // A hold's amount (D69).
  "v1/staff/members/[publicId]/holds": ["amountCents"],
  // The amount the reviewer reads on the check, stored as
  // reviewedAmountCents (D66).
  "v1/staff/check-deposits/[id]/approve": ["amountCents"],
  // The staff history's amount range: a search filter on a read (D68).
  "v1/staff/members/[publicId]/accounts/[accountId]/transactions": ["minCents", "maxCents"],
  // The cash handed over or paid out at the counter (D108; owner, Phase 7C
  // prompt): an amount the staff member types twice, never a balance.
  "v1/staff/cash": ["amountCents"],
  // One entry of past activity a Manager adds (owner, 2026-12-25): the
  // entry's amount, never a balance.
  "v1/staff/members/[publicId]/past-activity": ["amountCents"],
};
const FORBIDDEN = /balance|holds|version|closedThrough/i;
const AMOUNT = /amount|cents/i;

const API = path.resolve("src/app/api");
const VALIDATORS = path.resolve("src/lib/server");

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? routeFiles(full) : entry.name === "route.ts" ? [full] : [];
  });
}

// Every key, nested ones as a.b, of a Joi object schema.
function keysOf(description: Joi.Description, prefix = ""): string[] {
  const keys = (description as { keys?: Record<string, Joi.Description> }).keys ?? {};
  return Object.entries(keys).flatMap(([key, child]) => [`${prefix}${key}`, ...keysOf(child, `${prefix}${key}.`)]);
}

// The schemas a route's validator calls really use: each call is made with
// an empty body and the schema handed to BaseValidator.validate is kept.
async function schemasOf(source: string) {
  const calls = [...source.matchAll(/(\w+Validator)\.(validate\w*)\(/g)].map(([, name, method]) => ({ name, method }));
  const imports = new Map([...source.matchAll(/import \{ (\w+Validator) \} from "@\/lib\/server\/([\w/-]+)"/g)].map(([, name, file]) => [name, file]));
  const schemas: { call: string; keys: string[] }[] = [];
  for (const { name, method } of calls) {
    const file = imports.get(name);
    if (!file) throw new Error(`${name} isn't imported from src/lib/server`);
    const instance = (await import(/* @vite-ignore */ path.join(VALIDATORS, `${file}.ts`)))[name] as Record<string, (data: unknown) => unknown>;
    const spy = vi.spyOn(BaseValidator.prototype as unknown as { validate: (schema: Joi.ObjectSchema) => unknown }, "validate");
    try {
      instance[method]({});
      for (const [schema] of spy.mock.calls) schemas.push({ call: `${name}.${method}`, keys: keysOf(schema.describe()) });
    } finally {
      spy.mockRestore();
    }
  }
  return schemas;
}

const routes = routeFiles(path.join(API, "v1/staff")).map((file) => ({ name: path.relative(API, path.dirname(file)), source: fs.readFileSync(file, "utf8") }));

describe("no staff request carries a balance (STAFF-009, D80)", () => {
  it("finds the staff routes and reads a schema for each that takes input", async () => {
    expect(routes.length).toBeGreaterThan(25);
    let read = 0;
    for (const { source } of routes) read += (await schemasOf(source)).length;
    expect(read).toBeGreaterThan(25);
  });

  it.each(routes.map(({ name, source }) => [name, source]))("%s", async (name, source) => {
    const allowed = AMOUNT_FIELDS_ALLOWED[name] ?? [];
    for (const { call, keys } of await schemasOf(source)) {
      const leaf = (key: string) => key.split(".").at(-1)!;
      expect(keys.filter((key) => FORBIDDEN.test(leaf(key))), call).toEqual([]);
      expect(keys.filter((key) => AMOUNT.test(leaf(key)) && !allowed.includes(key)), call).toEqual([]);
    }
  });

  it("the allowed list names only routes that exist, and each allowed field is really in its schema", async () => {
    for (const [name, fields] of Object.entries(AMOUNT_FIELDS_ALLOWED)) {
      const route = routes.find((each) => each.name === name);
      expect(route, name).toBeDefined();
      const keys = (await schemasOf(route!.source)).flatMap((schema) => schema.keys);
      for (const field of fields) expect(keys, name).toContain(field);
    }
  });

  it("the scan catches a schema with a balance field", async () => {
    const Joi = (await import("joi")).default;
    const planted = Joi.object({ reason: Joi.string(), balanceCents: Joi.number(), nested: Joi.object({ availableBalance: Joi.number() }) });
    const keys = keysOf(planted.describe());
    expect(keys.filter((key) => FORBIDDEN.test(key.split(".").at(-1)!))).toEqual(["balanceCents", "nested.availableBalance"]);
  });
});
