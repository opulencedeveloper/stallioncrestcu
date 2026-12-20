import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import { LedgerEntry } from "@/lib/server/ledger/entity";
import Member from "@/lib/server/member/entity";
import { PROFILES, seedMember } from "../../../scripts/seed-members";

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

describe("npm run seed: the last name of a member seeded long ago (owner, 2026-12-15)", () => {
  const people = [0, 1].map((i) => ({ email: `seeded${i}@example.com`, passwordHash: "not-a-real-hash" }));
  const state = async () => {
    const all = (model: Pick<typeof Account | typeof Member, "collection">) => model.collection.find().sort({ _id: 1 }).toArray();
    return { members: (await all(Member)) as unknown as { email: string; lastName: string }[], accounts: await all(Account), entries: await all(LedgerEntry) };
  };

  it("replaces only that field, only for the seeded member, with an audit record, once", async () => {
    for (const [i, person] of people.entries()) expect(await seedMember(PROFILES[i], person)).toBe("created");
    await Member.collection.updateOne({ email: people[1].email }, { $set: { lastName: "Demo" } });
    // Someone else with that name is not ours to change.
    const copy = (await Member.collection.findOne({ email: people[0].email }, { projection: { _id: 0 } }))!;
    await Member.collection.insertOne({ ...copy, publicId: undefined, email: "other@example.com", demoId: "ABCD-EFGH", lastName: "Demo" });
    const before = await state();
    const audits = await AuditLog.countDocuments();

    expect(await seedMember(PROFILES[0], people[0])).toBe("already present, profile left unchanged");
    expect(await seedMember(PROFILES[1], people[1])).toBe("already present, last name corrected");
    const after = await state();
    expect(after).toEqual({ ...before, members: before.members.map((m) => (m.email === people[1].email ? { ...m, lastName: "Example" } : m)) });
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
    const record = (await AuditLog.findOne({ action: AuditAction.SeedMemberLastNameCorrected }).lean())!;
    expect([record.actor.type, record.outcome, record.target!.type, record.details]).toEqual(["system", "success", "member", { field: "lastName" }]);

    expect(await seedMember(PROFILES[1], people[1])).toBe("already present, profile left unchanged");
    expect(await state()).toEqual(after);
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
  });

  it("leaves any other last name alone", async () => {
    await seedMember(PROFILES[0], people[0]);
    await Member.collection.updateOne({ email: people[0].email }, { $set: { lastName: "Demonstration" } });
    const before = await state();
    expect(await seedMember(PROFILES[0], people[0])).toBe("already present, profile left unchanged");
    expect(await state()).toEqual(before);
  });
});
