import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// SAFE-008: no route, service or screen sets a balance.
const ROOT = process.cwd();
const FIELDS = /^(balanceCents|holdsCents|version|lastEffectiveDate)$/;
const WRITERS = ["src/lib/server/hold/service.ts", "src/lib/server/ledger/service.ts", "src/lib/server/member-erasure/service.ts"];

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sources(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

// Every place that could write one of the fields: inside the arguments of a
// model's write call, inside a $set, $inc or other update operator, through
// doc.set("field"), or by assigning to a property.
function writesIn(code: string, fields = FIELDS) {
  const file = ts.createSourceFile("x.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const WRITE_CALL = /^(create|insertMany|insertOne|updateOne|updateMany|update|findOneAndUpdate|findByIdAndUpdate|replaceOne|findOneAndReplace|bulkWrite|bulkSave|set|overwrite|inc|\$inc|assign)$/;
  const nameOf = (node: ts.Node) => (ts.isIdentifier(node) || ts.isStringLiteralLike(node) ? node.text.split(".").pop()! : "");
  const visit = (node: ts.Node, inWrite: boolean) => {
    let write = inWrite;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (WRITE_CALL.test(method)) {
        // The first argument of an update is its filter, not a write.
        const skip = /^(update|find|replace)/.test(method) && node.arguments.length > 1 ? 1 : 0;
        node.arguments.forEach((argument, index) => {
          if (method === "set" && index === 0 && fields.test(nameOf(argument))) found.push(nameOf(argument));
          visit(argument, index >= skip);
        });
        visit(node.expression, inWrite);
        return;
      }
    }
    if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
      const name = nameOf(node.name);
      if (/^\$(set|inc|mul|min|max|setOnInsert|unset)$/.test(name)) write = true;
      else if (write && fields.test(name)) found.push(name);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      const target = node.left;
      const name = ts.isPropertyAccessExpression(target) ? target.name.text : ts.isElementAccessExpression(target) ? nameOf(target.argumentExpression) : "";
      if (fields.test(name)) found.push(name);
    }
    ts.forEachChild(node, (child) => visit(child, write));
  };
  visit(file, false);
  return found;
}

describe("only the ledger and hold services write balances (SAFE-008)", () => {
  it("the scan sees every way of writing one", () => {
    for (const code of [
      "Account.updateOne({ _id }, { $set: { balanceCents: 5 } })",
      "Account.updateOne({ _id }, { balanceCents })",
      'Account.findOneAndUpdate({ _id }, { $inc: { "holdsCents": 5 } })',
      "Account.create([{ kind, balanceCents: 5 }], { session })",
      "account.balanceCents = 5",
      "account.version += 1",
      'account["holdsCents"] = 1',
      'account.set("balanceCents", 5)',
      "const update = { $set: { version: 2 } }",
      "Object.assign(account, { balanceCents: 1 })",
    ]) expect(writesIn(code), code).toHaveLength(1);
    for (const code of ["Account.findOne({ version: 2 })", "return { balanceCents: account.balanceCents }", "Account.updateOne({ _id, version: 1 }, { $set: { status } })"]) {
      expect(writesIn(code), code).toEqual([]);
    }
  });

  it("no other file in src does", () => {
    const files = sources(path.resolve("src"));
    expect(files.length).toBeGreaterThan(100);
    const writers = files.filter((file) => writesIn(fs.readFileSync(file, "utf8")).length).map((file) => path.relative(ROOT, file));
    // The check itself only adds up in memory, in objects of its own.
    expect(writers.filter((file) => !["src/lib/server/ledger/verifier.ts", "src/lib/server/ledger/month-verifier.ts"].includes(file))).toEqual(WRITERS);
    // Its Phase 5A part too (D55 to D59).
    for (const file of ["src/lib/server/ledger/verifier.ts", "src/lib/server/ledger/month-verifier.ts"]) {
      expect(fs.readFileSync(file, "utf8"), file).not.toMatch(/\.(create|insert\w*|update\w*|replace\w*|delete\w*|findOneAnd\w*|bulk\w*|save)\(/);
    }
  });

  it("only the server's own modules touch the accounts collection by its model", () => {
    const users = sources(path.resolve("src")).filter((file) => /from "(\.\.?\/)+(account\/)?entity"/.test(fs.readFileSync(file, "utf8")) && /\bAccount\b/.test(fs.readFileSync(file, "utf8")));
    expect(users.map((file) => path.relative(ROOT, file)).filter((file) => /import Account from/.test(fs.readFileSync(file, "utf8"))).sort()).toEqual([
      "src/lib/server/account/service.ts",
      "src/lib/server/hold/service.ts",
      "src/lib/server/ledger/service.ts",
      "src/lib/server/ledger/verifier.ts",
      // Deleting a member works the internal accounts out again without
      // their entries (owner, 2026-12-26).
      "src/lib/server/member-erasure/service.ts",
      "src/lib/server/utils/database-setup.ts",
    ]);
  });

  // D59 (owner, Phase 5A review): the day close is written only through the
  // account service, so the jobs that read a day's balance never hold the
  // Account model themselves.
  it("only the account service writes the day close (D59)", () => {
    expect(writesIn("Account.updateOne({ _id, closedThrough: null }, { $set: { closedThrough: date } }, { session })", /^closedThrough$/)).toEqual(["closedThrough"]);
    const writers = sources(path.resolve("src")).filter((file) => writesIn(fs.readFileSync(file, "utf8"), /^closedThrough$/).length).map((file) => path.relative(ROOT, file));
    expect(writers).toEqual(["src/lib/server/account/service.ts"]);
  });

  it("no account route changes money: every one is a GET, but for the overdraft protection switch", () => {
    const routes = sources(path.resolve("src/app/api/v1/accounts"));
    expect(routes).toHaveLength(8);
    for (const file of routes) {
      const method = file.endsWith("overdraft-protection/route.ts") ? "PUT" : "GET";
      expect(fs.readFileSync(file, "utf8").match(/export const \w+/g), file).toEqual([`export const ${method}`]);
    }
    for (const file of sources(path.resolve("src/app/api"))) expect(fs.readFileSync(file, "utf8"), file).not.toMatch(/ledgerService|holdService/);
  });
});

describe("no validator accepts a balance", () => {
  it("in any field of any schema, at any depth", async () => {
    const files = sources(path.resolve("src/lib/server")).filter((file) => file.endsWith("validator.ts") && !file.endsWith("utils/validator.ts"));
    expect(files.length).toBeGreaterThan(5);
    const keys: string[] = [];
    const collect = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      const nested = (node as { keys?: Record<string, unknown> }).keys;
      if (nested && !Array.isArray(nested)) keys.push(...Object.keys(nested));
      Object.values(node).forEach(collect);
    };
    for (const file of files) {
      const loaded = (await import(/* @vite-ignore */ file)) as Record<string, object>;
      for (const validator of Object.values(loaded)) {
        for (const schema of Object.values(validator)) {
          if (schema && typeof schema === "object" && "describe" in schema) collect((schema as { describe(): unknown }).describe());
        }
      }
    }
    expect(keys).toContain("minCents");
    expect(keys).toContain("password");
    expect(keys.filter((key) => /balance|holds|available|version|ledger/i.test(key))).toEqual([]);
  });
});
