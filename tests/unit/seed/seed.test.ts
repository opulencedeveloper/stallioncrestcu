import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";

// Runs the real script. It must stop before it needs a credential or a
// connection, so none is given.
function seed(database: string) {
  return spawnSync("node", ["--conditions=react-server", "--import", "tsx", "scripts/seed.ts"], {
    env: { PATH: process.env.PATH, NODE_ENV: "test", MONGODB_DB_NAME: database, MONGODB_URI: "mongodb://127.0.0.1:1/unused" } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
}

describe("npm run seed (STAFF-001)", () => {
  it.each(["stallion_test", "stallion_walkthrough"])("refuses %s", (database) => {
    const { status, stderr } = seed(database);
    expect(status).toBe(1);
    expect(stderr).toContain(`Refusing to seed "${database}"`);
  }, 30_000);

  it("stops at a missing variable and prints its name, not a value", () => {
    const { status, stderr } = seed("stallion_dev_unused");
    expect(status).toBe(1);
    expect(stderr.trim()).toBe("Seed failed: Missing required environment variable: SEED_MEMBER_1_EMAIL");
  }, 30_000);

  it("has one account per staff role", () => {
    const names = ["SEED_ADMIN", "SEED_TELLER", "SEED_SUPPORT"];
    const before = { ...process.env };
    names.forEach((name) => Object.assign(process.env, { [`${name}_EMAIL`]: `${name}@example.com`.toLowerCase(), [`${name}_PASSWORD`]: "a fake test password" }));
    expect(config.seed.staff.map((s) => [s.prefix, s.role])).toEqual([["SEED_ADMIN", "compliance_admin"], ["SEED_TELLER", "teller"], ["SEED_SUPPORT", "support"]]);
    process.env = before;
  });
});
