import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { vi } from "vitest";

// Searches everything the server keeps and says for numbers that were typed
// (SAFE-006): every collection of the test database (the email outbox with
// its texts among them), every captured log line and every API answer. A
// plain hash of a number counts as the number: there are few enough 9-digit
// values to try them all.

const METHODS = ["log", "info", "warn", "error", "debug"] as const;

// "912-24-1234", "912241234" and "912 24 1234"; "990012344021" and
// "9900 1234 4021"; and the digests anyone could work out from them.
export function formsOf(typed: string): [form: string, text: string][] {
  const digits = typed.replace(/\D/g, "");
  const groups = digits.length === 9 ? [digits.slice(0, 3), digits.slice(3, 5), digits.slice(5)] : (digits.match(/.{1,4}/g) ?? []);
  const written: [string, string][] = [["digits", digits], ["with dashes", groups.join("-")], ["with spaces", groups.join(" ")], ["base64", Buffer.from(digits).toString("base64").replace(/=+$/, "")]];
  const hashed = [digits, groups.join("-")].flatMap((text) =>
    ["md5", "sha1", "sha256", "sha512"].flatMap((name) => (["hex", "base64", "base64url"] as const).map((encoding): [string, string] => [`${name} ${encoding}`, createHash(name).update(text).digest(encoding).replace(/=+$/, "")])),
  );
  return [...written, ...hashed];
}

export class LeakWatch {
  readonly answers: string[] = [];
  readonly logs: string[] = [];
  private readonly numbers = new Map<string, string>();
  private spies: { mockRestore(): void }[] = [];

  start() {
    this.spies = METHODS.map((name) =>
      vi.spyOn(console, name).mockImplementation((...args: unknown[]) => {
        this.logs.push(args.map((arg) => (arg instanceof Error ? `${arg.message}\n${arg.stack}` : typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "));
      }),
    );
  }

  stop() {
    this.spies.forEach((spy) => spy.mockRestore());
  }

  // Says which number it was without repeating it.
  typed(name: string, number: string) {
    this.numbers.set(name, number);
    return number;
  }

  async answer<T extends { res: Response; body: unknown }>(pending: Promise<T>) {
    const answer = await pending;
    this.answers.push(JSON.stringify([answer.body, [...answer.res.headers]]));
    return answer;
  }

  // Where each number is still found, as "collection members: number (form)".
  async find() {
    const places: [string, string][] = [...this.logs.map((text): [string, string] => ["log", text]), ...this.answers.map((text): [string, string] => ["answer", text])];
    for (const collection of await mongoose.connection.db!.collections()) {
      for (const record of await collection.find({}).toArray()) places.push([`collection ${collection.collectionName}`, JSON.stringify(record)]);
    }
    const found = new Set<string>();
    for (const [name, number] of this.numbers) {
      const forms = formsOf(number);
      for (const [place, text] of places) for (const [form, value] of forms) if (text.includes(value)) found.add(`${place}: ${name} (${form})`);
    }
    return [...found].sort();
  }
}
