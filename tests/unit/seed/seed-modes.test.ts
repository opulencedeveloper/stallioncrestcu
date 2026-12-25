import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { assertAfterPresentation } from "../../../scripts/production-reset";
import { isLocalAppUrl, resetRefusal, seedModeFrom, seedRefusal, type ResetPlace } from "../../../scripts/seed-guards";

// Phase 7D, task 6: which database each seed mode and the weekly reset may
// touch. The rules first, then the real scripts, which must refuse before
// they need a credential or a connection (none is given).
const PROD = "stallioncrestcu_prod";
const HOSTED = "https://Tavren Holt.example";

function script(file: string, args: string[], env: Record<string, string>) {
  return spawnSync("node", ["--conditions=react-server", "--import", "tsx", file, ...args], {
    env: { PATH: process.env.PATH, NODE_ENV: "test", MONGODB_URI: "mongodb://127.0.0.1:1/unused", ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
}

describe("the seed's modes (Phase 7D)", () => {
  it("takes nothing or --staff-only, and stops at anything else", () => {
    expect(seedModeFrom([])).toBe("full");
    expect(seedModeFrom(["--"])).toBe("full");
    expect(seedModeFrom(["--staff-only"])).toBe("staff-only");
    expect(seedModeFrom(["--", "--staff-only"])).toBe("staff-only");
    for (const args of [["--staff"], ["--staff-only", "--full"], ["prod"]]) expect(() => seedModeFrom(args), args.join(" ")).toThrow(/^Unknown option/);
  });

  it("the full seed refuses the practice databases, the production database and a hosted app", () => {
    expect(seedRefusal("full", "stallioncrestcu_dev", "http://localhost:3000")).toBeNull();
    expect(seedRefusal("full", "stallioncrestcu_dev", null)).toBeNull();
    expect(seedRefusal("full", "x_test", null)).toContain("test and walkthrough databases");
    expect(seedRefusal("full", "x_walkthrough", null)).toContain("test and walkthrough databases");
    expect(seedRefusal("full", PROD, "http://localhost:3000")).toContain("it is the production database");
    expect(seedRefusal("full", "anything_else", HOSTED)).toContain("hosted app");
  });

  it("the staff-only seed refuses the practice databases and the development database, nothing else", () => {
    expect(seedRefusal("staff-only", PROD, HOSTED)).toBeNull();
    expect(seedRefusal("staff-only", PROD, null)).toBeNull();
    for (const name of ["stallioncrestcu_dev", "x_test", "x_walkthrough"]) expect(seedRefusal("staff-only", name, null), name).not.toBeNull();
    expect(seedRefusal("staff-only", "stallioncrestcu_dev", null)).toContain("development database");
  });

  it("knows this computer's addresses from a host's", () => {
    for (const url of ["http://localhost:3000", "http://127.0.0.1:3100", "http://[::1]:3000", null]) expect(isLocalAppUrl(url), String(url)).toBe(true);
    for (const url of [HOSTED, "https://localhost.example.com", "not a url"]) expect(isLocalAppUrl(url), url).toBe(false);
  });

  it("the real script refuses the full seed on production and --staff-only on dev, before any connection", () => {
    const full = script("scripts/seed.ts", [], { MONGODB_DB_NAME: PROD });
    expect([full.status, full.stderr.trim()]).toEqual([1, `Seed failed: Refusing to seed "${PROD}" with members: it is the production database. Use npm run seed -- --staff-only`]);
    const hosted = script("scripts/seed.ts", [], { MONGODB_DB_NAME: "other_db", APP_URL: HOSTED });
    expect(hosted.stderr).toContain("hosted app");
    const dev = script("scripts/seed.ts", ["--staff-only"], { MONGODB_DB_NAME: "stallioncrestcu_dev" });
    expect([dev.status, dev.stderr]).toEqual([1, expect.stringContaining("development database")]);
    // Allowed on production: it stops at the first missing variable, by name.
    const missing = script("scripts/seed.ts", ["--staff-only"], { MONGODB_DB_NAME: PROD });
    expect(missing.stderr.trim()).toBe("Seed failed: Missing required environment variable: SEED_ADMIN_EMAIL");
  }, 60_000);
});

describe("the weekly reset's refusals (Phase 7D)", () => {
  const allowed: ResetPlace = { database: PROD, appUrl: HOSTED, platform: "linux", now: new Date("2027-01-03T08:00:00Z"), confirm: PROD };

  it("runs only on the production database, on the host, after the presentation, with --confirm", () => {
    expect(resetRefusal(allowed)).toBeNull();
    expect(resetRefusal({ ...allowed, database: "stallioncrestcu_dev" })).toContain("works only on the production database");
    expect(resetRefusal({ ...allowed, database: "stallioncrestcu_prod_copy" })).toContain("works only on the production database");
    expect(resetRefusal({ ...allowed, platform: "darwin" })).toContain("on this Mac");
    expect(resetRefusal({ ...allowed, appUrl: "http://localhost:3000" })).toContain("APP_URL is this computer");
    expect(resetRefusal({ ...allowed, appUrl: null })).toContain("APP_URL is this computer");
    expect(resetRefusal({ ...allowed, confirm: null })).toContain("--confirm");
    expect(resetRefusal({ ...allowed, confirm: "stallioncrestcu_dev" })).toContain("--confirm");
  });

  // Owner's rule (2026-12-22): nothing may empty member data on or before
  // 2026-12-28, by a date check in the code, whoever runs it.
  it("the moment is 00:00 in New York on 2026-12-29", () => {
    const ny = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    expect(ny.format(new Date(config.hosting.resetNotBefore))).toBe("2026-12-29, 00:00:00");
  });

  it("refuses at 23:59 ET on 2026-12-28 and would run at 00:00 ET on 2026-12-29, where the database and the computer allow it", () => {
    const at2359 = new Date("2026-12-29T04:59:00Z"); // 23:59 ET on 2026-12-28
    const at0000 = new Date("2026-12-29T05:00:00Z"); // 00:00 ET on 2026-12-29
    expect(resetRefusal({ ...allowed, now: at2359 })).toContain("presentation comes first");
    expect(resetRefusal({ ...allowed, now: at0000 })).toBeNull();
    // The other refusals still apply at 00:00.
    expect(resetRefusal({ ...allowed, now: at0000, database: "stallioncrestcu_dev" })).toContain("works only on the production database");
    expect(resetRefusal({ ...allowed, now: at0000, platform: "darwin" })).toContain("on this Mac");
    expect(resetRefusal({ ...allowed, now: at0000, appUrl: "http://localhost:3000" })).toContain("APP_URL is this computer");
    // The emptying step checks the date itself, however it is reached.
    expect(() => assertAfterPresentation(at2359)).toThrow(/presentation comes first/);
    expect(() => assertAfterPresentation(at0000)).not.toThrow();
  });

  it("never before 00:00 New York time on 2026-12-29: the presentation on 2026-12-28 comes first", () => {
    expect(resetRefusal({ ...allowed, now: new Date("2026-12-22T12:00:00Z") })).toContain("presentation comes first");
    // 23:59:59 ET on 2026-12-28 is 04:59:59 UTC on the 29th.
    expect(resetRefusal({ ...allowed, now: new Date("2026-12-29T04:59:59.999Z") })).toContain("presentation comes first");
    expect(resetRefusal({ ...allowed, now: new Date("2026-12-29T05:00:00.000Z") })).toBeNull();
  });

  it("the real script refuses on this Mac and on any other database, before any connection", () => {
    const other = script("scripts/reset-production.ts", ["--confirm", "stallioncrestcu_dev"], { MONGODB_DB_NAME: "stallioncrestcu_dev", APP_URL: HOSTED });
    expect([other.status, other.stderr.trim()]).toEqual([1, `Reset failed: Refusing to reset "stallioncrestcu_dev": the reset works only on the production database, ${PROD}`]);
    const here = script("scripts/reset-production.ts", ["--confirm", PROD], { MONGODB_DB_NAME: PROD, APP_URL: HOSTED });
    expect(here.status).toBe(1);
    expect(here.stderr).toContain(process.platform === "darwin" ? "on this Mac" : "presentation comes first");
  }, 60_000);
});
