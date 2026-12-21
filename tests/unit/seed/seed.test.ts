import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import Card from "@/lib/server/card/entity";
import { LedgerEntry } from "@/lib/server/ledger/entity";
import Member from "@/lib/server/member/entity";
import Staff from "@/lib/server/staff/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { staffService } from "@/lib/server/staff/service";
import { PROFILES, seedMember } from "../../../scripts/seed-members";
import { SECOND_MANAGER_NAME, STAFF_NAMES, correctStaffName, planSecondManager, seedSecondManager } from "../../../scripts/seed-staff";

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
    const copy = (await Member.collection.findOne({ email: people[0].email }, { projection: { _id: 0, ssn: 0 } }))!;
    await Member.collection.insertOne({ ...copy, publicId: undefined, email: "other@example.com", demoId: "ABCD-EFGH", lastName: "Demo" });
    const before = await state();
    const audits = await AuditLog.countDocuments();

    expect(await seedMember(PROFILES[0], people[0])).toBe("already present, profile left unchanged");
    expect(await seedMember(PROFILES[1], people[1])).toBe("already present, last name corrected");
    const after = await state();
    expect(after).toEqual({ ...before, members: before.members.map((m) => (m.email === people[1].email ? { ...m, lastName: PROFILES[1].lastName } : m)) });
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
    const record = (await AuditLog.findOne({ action: AuditAction.SeedMemberLastNameCorrected }).lean())!;
    expect([record.actor.type, record.outcome, record.target!.type, record.details]).toEqual(["system", "success", "member", { field: "lastName" }]);

    expect(await seedMember(PROFILES[1], people[1])).toBe("already present, profile left unchanged");
    expect(await state()).toEqual(after);
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
  });

  // D98: only where they are missing, once, with no money touched.
  it("gives a member seeded before Phase 7B the application's details, once, with an audit record", async () => {
    for (const [i, person] of people.entries()) await seedMember(PROFILES[i], person);
    await Member.collection.updateOne({ email: people[0].email }, { $unset: { ssn: 1, citizenship: 1, employmentStatus: 1, occupation: 1, eligibility: 1, electronicConsentAt: 1 } });
    const before = await state();
    const audits = await AuditLog.countDocuments();
    expect(await seedMember(PROFILES[1], people[1])).toBe("already present, profile left unchanged");
    expect(await seedMember(PROFILES[0], people[0])).toBe("already present, profile left unchanged, details added");
    const after = await state();
    expect([after.accounts, after.entries, after.members[1]]).toEqual([before.accounts, before.entries, before.members[1]]);
    const member = (await Member.findOne({ email: people[0].email }).lean())!;
    expect([member.ssn!.last4, member.citizenship, member.employmentStatus, member.occupation, member.eligibility]).toEqual(["1041", "us_citizen", "employed", "Teacher", "community"]);
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
    expect((await AuditLog.findOne({ action: AuditAction.MemberDetailsAdded }).lean())!.actor.type).toBe("system");
    expect(await seedMember(PROFILES[0], people[0])).toBe("already present, profile left unchanged");
    expect(await state()).toEqual(after);
  });

  it("leaves any other last name alone", async () => {
    await seedMember(PROFILES[0], people[0]);
    await Member.collection.updateOne({ email: people[0].email }, { $set: { lastName: "Demonstration" } });
    const before = await state();
    expect(await seedMember(PROFILES[0], people[0])).toBe("already present, profile left unchanged");
    expect(await state()).toEqual(before);
  });
});

// Owner, 2026-12-21: nothing users see calls a person or a place a sample,
// an example or a placeholder. The seed's people got ordinary names; a
// member or staff member seeded before keeps everything else and gets the
// new name, street address and card name, once, each with an audit record.
describe("npm run seed: the names of people seeded before 2026-12-21", () => {
  const person = { email: "seeded-old@example.com", passwordHash: "not-a-real-hash" };
  const OLD = { lastName: "Sample", line1: "12 Sample Lane", card: "JORDAN SAMPLE" };
  const snapshot = async () => ({
    member: (await Member.collection.findOne({ email: person.email }, { projection: { lastName: 1, address: 1, firstName: 1 } }))!,
    cards: await Card.collection.find({}, { projection: { nameOnCard: 1, last4: 1, status: 1 } }).sort({ _id: 1 }).toArray(),
    accounts: await Account.collection.find().sort({ _id: 1 }).toArray(),
    entries: await LedgerEntry.collection.find().sort({ _id: 1 }).toArray(),
  });

  it("the profiles and staff names carry none of the banned words", () => {
    const words = /\b(sample|example|placeholder|mock|mockup|test|fake|dummy|fictional|invented|simulated|practice|pretend|made[- ]up)\b/i;
    for (const profile of PROFILES) expect(`${profile.firstName} ${profile.lastName} ${profile.address.line1}`).not.toMatch(words);
    for (const name of [...Object.values(STAFF_NAMES), SECOND_MANAGER_NAME]) expect(name).not.toMatch(words);
  });

  it("a member seeded with the old profile gets the new last name, street address and card name, once", async () => {
    expect(await seedMember(PROFILES[0], person)).toBe("created");
    const member = (await Member.collection.findOne({ email: person.email }))!;
    await Member.collection.updateOne({ _id: member._id }, { $set: { lastName: OLD.lastName, "address.line1": OLD.line1 } });
    await Card.collection.updateMany({ memberId: member._id }, { $set: { nameOnCard: OLD.card } });
    const before = await snapshot();
    const audits = await AuditLog.countDocuments();

    expect(await seedMember(PROFILES[0], person)).toBe("already present, name, street address and card name corrected");
    const after = await snapshot();
    expect(after.member).toEqual({ ...before.member, lastName: PROFILES[0].lastName, address: { ...before.member.address, line1: PROFILES[0].address.line1 } });
    expect(after.cards).toEqual(before.cards.map((card) => ({ ...card, nameOnCard: `${PROFILES[0].firstName} ${PROFILES[0].lastName}`.toUpperCase() })));
    expect([after.accounts, after.entries]).toEqual([before.accounts, before.entries]);
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
    const record = (await AuditLog.findOne({ action: AuditAction.SeedMemberProfileCorrected }).lean())!;
    expect([record.actor.type, record.outcome, record.target!.type, record.details]).toEqual(["system", "success", "member", { fields: ["lastName", "address.line1", "nameOnCard"] }]);

    expect(await seedMember(PROFILES[0], person)).toBe("already present, profile left unchanged");
    expect(await snapshot()).toEqual(after);
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
  });

  it("a member who changed any of them keeps theirs", async () => {
    await seedMember(PROFILES[0], person);
    await Member.collection.updateOne({ email: person.email }, { $set: { lastName: "Samples", "address.line1": "12 Sample Lane Apt 2" } });
    const before = await snapshot();
    expect(await seedMember(PROFILES[0], person)).toBe("already present, profile left unchanged");
    expect(await snapshot()).toEqual(before);
  });

  it("staff seeded with an old name get the new one, once; any other name stays", async () => {
    const make = (name: string, role: StaffRole) => staffService.create({ name, email: `${name.replace(/\W+/g, "-").toLowerCase()}@example.com`, role, passwordHash: "not-a-real-hash" });
    const old = await make("Taylor Mockup", StaffRole.Support);
    const renamed = await make("Taylor Rivers", StaffRole.Support);
    const audits = await AuditLog.countDocuments();

    expect(await correctStaffName(old.id, StaffRole.Support)).toBe(true);
    expect(await correctStaffName(old.id, StaffRole.Support)).toBe(false);
    expect(await correctStaffName(renamed.id, StaffRole.Support)).toBe(false);
    expect((await Staff.findById(old.id).lean())!.name).toBe(STAFF_NAMES[StaffRole.Support]);
    expect((await Staff.findById(renamed.id).lean())!.name).toBe("Taylor Rivers");
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
    const record = (await AuditLog.findOne({ action: AuditAction.SeedStaffNameCorrected }).lean())!;
    expect([record.actor.type, record.outcome, record.target!.type, record.details]).toEqual(["system", "success", "staff", { field: "name" }]);
  });
});

describe("npm run seed: a second Manager (Phase 7C, D111)", () => {
  const prefix = "SEED_ADMIN_2";
  const others = ["first@example.com", "Teller@example.com"];

  it("is skipped without both variables, naming them and no value", () => {
    expect(planSecondManager({ prefix, email: null, password: null }, others)).toEqual({ make: false, missing: ["SEED_ADMIN_2_EMAIL", "SEED_ADMIN_2_PASSWORD"] });
  });

  it("stops with only one of the two, naming the variables and never the value", () => {
    const secret = "a fake test password";
    expect(() => planSecondManager({ prefix, email: null, password: secret }, others)).toThrow("SEED_ADMIN_2_PASSWORD is set but SEED_ADMIN_2_EMAIL is not: set both to make a second Manager, or neither");
    expect(() => planSecondManager({ prefix, email: "second@example.com", password: null }, others)).toThrow("SEED_ADMIN_2_EMAIL is set but SEED_ADMIN_2_PASSWORD is not");
    for (const given of [{ email: null, password: secret }, { email: "second@example.com", password: null }]) {
      try {
        planSecondManager({ prefix, ...given }, others);
      } catch (error) {
        expect(String(error)).not.toContain(secret);
        expect(String(error)).not.toContain("second@example.com");
      }
    }
  });

  it("stops when the email is another seeded account's, in any case", () => {
    expect(() => planSecondManager({ prefix, email: "teller@EXAMPLE.com", password: "a fake test password" }, others)).toThrow(
      "SEED_ADMIN_2_EMAIL is the email of another seeded account: give the second Manager an email of their own",
    );
  });

  it("is made with both and an email of its own", () => {
    expect(planSecondManager({ prefix, email: "second@example.com", password: "a fake test password" }, others)).toEqual({ make: true, email: "second@example.com", password: "a fake test password" });
  });

  it("is read from SEED_ADMIN_2_EMAIL and SEED_ADMIN_2_PASSWORD, both optional", () => {
    const before = { ...process.env };
    delete process.env.SEED_ADMIN_2_EMAIL;
    delete process.env.SEED_ADMIN_2_PASSWORD;
    expect(config.seed.secondManager).toEqual({ prefix, email: null, password: null });
    Object.assign(process.env, { SEED_ADMIN_2_EMAIL: "second@example.com", SEED_ADMIN_2_PASSWORD: "a fake test password" });
    expect(config.seed.secondManager).toEqual({ prefix, email: "second@example.com", password: "a fake test password" });
    process.env = before;
  });

  it("has an ordinary name, not another staff member's", () => {
    expect(SECOND_MANAGER_NAME).toBe("Avery Lindqvist");
    expect(Object.values(STAFF_NAMES)).not.toContain(SECOND_MANAGER_NAME);
  });

  it("is made once, as a Manager with two-factor still to set up, a public id and an audit record; again changes nothing", async () => {
    const audits = await AuditLog.countDocuments();
    let hashed = 0;
    const hash = async () => (hashed++, "not-a-real-hash");
    expect(await seedSecondManager("second@example.com", hash)).toBe("created");
    const before = await Staff.collection.find().toArray();
    expect(await seedSecondManager("second@example.com", hash)).toBe("already present");
    expect(await Staff.collection.find().toArray()).toEqual(before);
    expect(hashed).toBe(1);
    const staff = (await Staff.collection.findOne({ email: "second@example.com" }))!;
    expect([staff.name, staff.role, staff.mfa.enabled, staff.mfa.secretSealed]).toEqual(["Avery Lindqvist", "compliance_admin", false, null]);
    expect(staff.publicId).toMatch(/^[a-z2-9]{16}$/);
    expect(await AuditLog.countDocuments()).toBe(audits + 1);
    const record = (await AuditLog.findOne({ action: AuditAction.SeedStaffCreated }).lean())!;
    expect([record.actor.type, record.outcome, String(record.target!.id), record.details]).toEqual(["system", "success", String(staff._id), { role: "compliance_admin" }]);
  });
});
