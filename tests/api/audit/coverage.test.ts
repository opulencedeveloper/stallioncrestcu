import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import type { IAuditLog } from "@/lib/server/audit/interface";
import { JobName } from "@/lib/server/job/enum";
import { actionLikeWords, expectedOf, observe, Probe, readCoverageTable, routeMethods, scan, secretsNow, STAFF_NOTE, type Row } from "../../support/audit-coverage";
import { typedNumbers } from "../../support/ssn";
import { authCases, type Case } from "./cases/auth";
import { jobCases } from "./cases/jobs";
import { memberCases } from "./cases/member";
import { staffCases } from "./cases/staff";
import { withTestLimits } from "../../support/limits";

// Some cases are refused for going over a limit, so the old ones apply.
withTestLimits();

// AUD-001 (architecture.md §9.1, D79): every route by method and every job
// is in the table, every action the table names is written by code, and
// for every row the requests a test makes write exactly the actions the
// row names, each with who, what, when, from where and the session.

const CASES: Record<string, Case> = { ...authCases, ...memberCases, ...staffCases, ...jobCases };
const TIMEOUT = 180_000;
const OBSERVE = process.env.AUDIT_OBSERVE === "1";

const rows = readCoverageTable();
const written: IAuditLog[] = [];
const leaks: string[] = [];
let notesSeen = 0;
let scanned = 0;

describe("the audit coverage table (§9.1)", () => {
  it("lists every route file's methods, and nothing else", () => {
    const table = rows.filter((row) => row.kind === "route").map((row) => row.key).sort();
    expect(table).toEqual(routeMethods());
  });

  it("lists every job, and nothing else", () => {
    expect(rows.filter((row) => row.kind === "job").map((row) => row.key.slice(4)).sort()).toEqual([...Object.values(JobName)].sort());
  });

  it("names only actions that exist and that some code writes", () => {
    const values = new Set<string>(Object.values(AuditAction));
    expect(actionLikeWords().filter((word) => !values.has(word))).toEqual([]);
    const keyOf = new Map(Object.entries(AuditAction).map(([key, value]) => [value, key]));
    const code = sourceText();
    const named = new Set(rows.flatMap((row) => [...row.success, ...row.refusal]));
    expect([...named].filter((action) => !new RegExp(`AuditAction\\.${keyOf.get(action)}\\b`).test(code))).toEqual([]);
  });

  // The other way round: every action the application's code can write is
  // in some row, so a route or job that writes one the table leaves out
  // fails here. The seed's actions live in scripts/ and are not a route or
  // a job; notification.linked is written only by the seed's backfill.
  it("names every action the application's code writes", () => {
    const named = new Set<string>(rows.flatMap((row) => [...row.success, ...row.refusal]));
    // audit.record_erased is never written: it is what a deleted member's
    // records become (owner, 2026-12-26).
    const onlyTheSeed = new Set<string>([AuditAction.NotificationLinked, AuditAction.RecordErased]);
    const used = [...sourceText("src").matchAll(/AuditAction\.([A-Za-z]+)\b/g)].map((match) => AuditAction[match[1] as keyof typeof AuditAction]).filter(Boolean);
    expect([...new Set(used)].filter((action) => !named.has(action) && !onlyTheSeed.has(action)).sort()).toEqual([]);
  });

  it("has a case for every row", () => {
    expect(rows.map((row) => row.key).filter((key) => !CASES[key])).toEqual([]);
  });
});

describe("every row writes what the table says (§9.1)", () => {
  afterEach(() => undefined);
  const keys = OBSERVE ? Object.keys(CASES) : rows.map((row) => row.key);
  it.each(keys)("%s", async (key) => {
    const run = CASES[key];
    if (!run) throw new Error(`no case for ${key}`);
    const probe = new Probe();
    await run(probe);
    const { seen, problems, records } = await observe(probe);
    written.push(...records);
    // The scan reads this case's secrets now: the next case clears the database.
    const secrets = await secretsNow();
    const everything = await AuditLog.find({}).lean<IAuditLog[]>();
    scanned += everything.length;
    leaks.push(...everything.flatMap((record) => scan(record, secrets)));
    leaks.push(...secrets.memberVisible.filter((text) => text.includes(STAFF_NOTE)).map(() => `${key}: the staff note is in something a member sees`));
    notesSeen += secrets.staffNotes;
    if (OBSERVE) {
      console.log(`OBSERVED ${key}\n  ${[...seen].sort().join("\n  ") || "(nothing)"}${problems.length ? `\n  PROBLEMS:\n    ${problems.join("\n    ")}` : ""}`);
      return;
    }
    const row = rows.find((candidate) => candidate.key === key) as Row;
    expect(problems).toEqual([]);
    expect([...seen].sort()).toEqual([...expectedOf(row)].sort());
  }, TIMEOUT);
});

describe("the scan of every audit record those requests wrote (AUD-001)", () => {
  it("finds no password, code, token, PIN, identity number, full account number, full email or staff note", () => {
    expect(written.length).toBeGreaterThan(200);
    expect(scanned).toBeGreaterThan(written.length);
    // The cases did write staff notes, so their absence means something.
    expect(notesSeen).toBeGreaterThan(0);
    // Numbers were typed, in both forms, so their absence means something.
    expect([...typedNumbers].filter((number) => /^9\d{2}-\d{2}-\d{4}$/.test(number)).length).toBeGreaterThan(20);
    expect(leaks).toEqual([]);
  });

  it("catches each planted mistake", async () => {
    const secrets = { values: new Set(["SC0000012345", "482913", "jordan.sample@example.com", STAFF_NOTE, "2580", "912-24-1234", "912241234"]), memberVisible: [], staffNotes: 0 };
    const base = { action: "transfer.posted", seq: 1, details: {} } as unknown as IAuditLog;
    const planted = (details: Record<string, unknown>) => scan({ ...base, details } as IAuditLog, secrets);
    expect(planted({ reason: "none" })).toEqual([]);
    expect(planted({ to: "SC0000012345" })).not.toEqual([]);
    expect(planted({ note: `Said ${STAFF_NOTE}` })).not.toEqual([]);
    expect(planted({ message: "code 482913 sent" })).not.toEqual([]);
    expect(planted({ to: "someone.else@example.com" })).not.toEqual([]);
    expect(planted({ to: "s***@example.com" })).toEqual([]);
    expect(planted({ refreshToken: "x" })).not.toEqual([]);
    expect(planted({ message: "number 912-24-1234 refused" })).not.toEqual([]);
    expect(planted({ message: "number 912241234 refused" })).not.toEqual([]);
    expect(planted({ last4: "1234" })).toEqual([]);
    expect(planted({ ssn: "x" })).not.toEqual([]);
    expect(planted({ routingNumber: "x" })).not.toEqual([]);
    expect(planted({ value: "Q".repeat(43) })).not.toEqual([]);
    expect(planted({ pin: "2580" })).not.toEqual([]);
    // A card's last 4 is random and shown to members by design (D56): one
    // that happens to equal a PIN typed in the cases is not a leak (it failed
    // a full run on 2026-12-21); the PIN anywhere else still is.
    expect(planted({ last4: "2580" })).toEqual([]);
    expect(planted({ message: "PIN 2580 set" })).not.toEqual([]);
    // A record id or a request id is not taken for a secret; a token in a request id is.
    expect(planted({ journal: "6b27d6600ef6a0deed482913" })).toEqual([]);
    expect(scan({ ...base, requestId: "cov-2393dd3f-f73e-485d-88b5-d480313204fe" } as IAuditLog, secrets)).toEqual([]);
    expect(scan({ ...base, requestId: "Q".repeat(43) } as IAuditLog, secrets)).not.toEqual([]);
  });
});

// The code that writes audit records: everything under src and scripts but
// the enum and its words.
function sourceText(only?: "src") {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name) && !/audit[\\/](enum|words)\.ts$/.test(full)) out.push(fs.readFileSync(full, "utf8"));
    }
  };
  walk(path.join(process.cwd(), "src"));
  if (!only) walk(path.join(process.cwd(), "scripts"));
  return out.join("\n");
}
