import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as actorsRoute } from "@/app/api/v1/staff/audit/actors/route";
import { GET as auditRoute } from "@/app/api/v1/staff/audit/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditActorType, AuditTargetType } from "@/lib/server/audit/enum";
import { ACTION_WORDS, ACTOR_WORDS, TARGET_WORDS } from "@/lib/server/audit/words";
import Staff from "@/lib/server/staff/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { call, CookieJar, type CallOptions } from "../../support/http";
import { ledgerCheck } from "../../support/ledger";
import { requestReversal } from "../../support/reversals";
import { createSignedInStaff, exhaust } from "../../support/security";
import { overview, placeHold, publicIdOf } from "../../support/staff-members";
import { createPayer, payMember } from "../../support/transfers";
import { goTo } from "../../support/external";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";

const TIMEOUT = 120_000;
type Who = { jar: CookieJar; ip?: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = any;
const audit = async (who: Who, query: Record<string, string> = {}, extra: Partial<CallOptions> = {}) => {
  const answer = await call(auditRoute, `/api/v1/staff/audit?${new URLSearchParams(query)}`, { jar: who.jar, ip: who.ip, ...extra });
  return { ...answer, data: answer.body?.data as Data };
};
const actors = async (who: Who) => {
  const answer = await call(actorsRoute, "/api/v1/staff/audit/actors", { jar: who.jar, ip: who.ip });
  return { ...answer, data: answer.body?.data as Data };
};
const staffPublicId = async (id: string) => (await Staff.findById(id, { publicId: 1 }).lean())!.publicId!;

// Every field an audit answer may have (D78): never a secret, a code, a
// token, a full account number or a note.
const ALLOWED = new Set([
  "records", "records.id", "records.at", "records.actor", "records.actor.kind", "records.actor.name", "records.actor.role",
  "records.action", "records.actionWords", "records.outcome", "records.target", "records.target.kind", "records.target.label", "records.intact",
  "records.detail", "records.detail.ip", "records.detail.userAgent", "records.detail.requestId", "records.detail.session", "records.detail.reason", "records.detail.changes",
  "nextCursor", "ownOnly", "actors", "actors.id", "actors.name", "actors.role",
  "actions", "actions.value", "actions.words",
]);
function fieldsOf(value: unknown, prefix = "", out = new Set<string>()) {
  if (Array.isArray(value)) value.forEach((item) => fieldsOf(item, prefix, out));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      out.add(`${prefix}${key}`);
      // The changes summary is checked by its own allowed list.
      if (`${prefix}${key}` !== "records.detail.changes") fieldsOf(item, `${prefix}${key}.`, out);
    }
  }
  return out;
}

// A teller, a support agent and a compliance_admin who have done things.
async function setUp() {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Sample", { checking: 100000 });
  const other = await createPayer("Riley", "Example", { checking: 50000 });
  const teller = await createSignedInStaff(StaffRole.Teller);
  const support = await createSignedInStaff(StaffRole.Support);
  const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
  await payMember(member, other, 30000);
  const { reference } = (await Journal.findOne({ type: JournalType.P2pTransfer }).lean())!;
  await requestReversal(teller, { reference, reason: "other", note: "Sent twice, member called" });
  await overview(support, await publicIdOf(member.id));
  await placeHold(teller, await publicIdOf(other.id), { accountId: other.checking.publicId, amountCents: 100, reason: "account_review", note: "Branch asked" });
  return { member, other, teller, support, admin };
}

describe("the audit log viewer (STAFF-008, D78)", () => {
  it("compliance_admin sees every record, newest first, each from the allowed fields only, nothing secret", async () => {
    const { member, admin } = await setUp();
    const page = await audit(admin);
    expect(page.status).toBe(200);
    const seqs = page.data.records.map((record: { id: number }) => record.id);
    expect(seqs).toEqual([...seqs].sort((a: number, b: number) => b - a));
    expect(page.data.ownOnly).toBe(false);
    expect([...fieldsOf(page.data)].filter((field) => !ALLOWED.has(field))).toEqual([]);
    const text = JSON.stringify(page.data);
    const secret = /Sent twice|Branch asked|@example\.com|passwordHash|recoveryCodes|SC\d{10}/;
    expect(text.match(secret)?.[0] ?? null).toBeNull();
    expect(text).not.toContain(member.checking.publicId);
    const reversal = page.data.records.find((record: { action: string }) => record.action === AuditAction.ReversalPosted);
    expect(reversal).toMatchObject({ actor: { kind: "staff", name: "Casey P.", role: "teller" }, actionWords: "Reversed a transaction", outcome: "success", target: { kind: "Transaction" }, intact: true });
    expect(reversal.detail).toMatchObject({ ip: expect.any(String), requestId: expect.any(String), session: expect.stringMatching(/^.{8}$/), reason: "other" });
    expect(Object.keys(reversal.detail.changes).sort()).toEqual(["amountCents", "reference", "request", "reversalJournalId", "type"]);
    for (const record of page.data.records) expect(record.intact, record.action).toBe(true);
    // The member's target reads as a masked label.
    const viewed = page.data.records.find((record: { action: string }) => record.action === AuditAction.StaffMemberViewed);
    expect(viewed.target).toEqual({ kind: "Member", label: expect.stringMatching(/^Jordan S\. · ••••-[A-Z0-9]{4}$/) });
  }, TIMEOUT);

  it("support sees only their own actions; any other actor is refused and audited; tellers have no audit log", async () => {
    const { teller, support, admin } = await setUp();
    const own = await audit(support);
    expect(own.data.ownOnly).toBe(true);
    expect(own.data.records.length).toBeGreaterThan(0);
    for (const record of own.data.records) expect(record.actor).toMatchObject({ kind: "staff", role: "support" });
    const refused = await audit(support, { actor: await staffPublicId(admin.id) });
    expect([refused.status, refused.data.reason]).toEqual([403, "actor_not_allowed"]);
    expect((await audit(support, { actor: await staffPublicId(support.id) })).status).toBe(200);
    expect((await audit(teller)).status).toBe(403);
    expect((await actors(teller)).status).toBe(403);
    expect((await AuditLog.find({ action: AuditAction.AuditViewed }).lean()).map(({ outcome, reason }) => [outcome, reason ?? null])).toEqual([
      ["success", null],
      ["failure", "actor_not_allowed"],
      ["success", null],
    ]);
    expect((await actors(support)).data.actors).toEqual([{ id: await staffPublicId(support.id), name: "Casey P.", role: "support" }]);
    expect((await actors(admin)).data.actors).toHaveLength(3);
    // The Action filter's choices: every action once, each in words, and
    // nothing outside the allowed fields.
    const choices = (await actors(support)).data;
    expect([...fieldsOf(choices)].filter((field) => !ALLOWED.has(field))).toEqual([]);
    expect(choices.actions.map((each: { value: string }) => each.value).sort()).toEqual(Object.values(AuditAction).sort());
    expect(choices.actions.every((each: { words: string }) => each.words.length > 0)).toBe(true);
  }, TIMEOUT);

  it("filters by action, outcome, date, actor and target member; pages of 50 by cursor; the view's record names the filter kinds only", async () => {
    const { member, other, teller, admin } = await setUp();
    const byAction = await audit(admin, { action: AuditAction.HoldPlaced });
    expect(byAction.data.records.map((record: { action: string }) => record.action)).toEqual([AuditAction.HoldPlaced]);
    const failures = await audit(admin, { outcome: "failure" });
    for (const record of failures.data.records) expect(record.outcome).toBe("failure");
    // Records are dated when they were written (New York dates).
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const [year, month, day] = today.split("-").map(Number);
    const tomorrow = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
    expect((await audit(admin, { from: today, to: today })).data.records.length).toBeGreaterThan(0);
    expect((await audit(admin, { from: tomorrow })).data.records.length).toBe(0);
    expect((await audit(admin, { from: tomorrow, to: today })).status).toBe(400);
    const byTeller = await audit(admin, { actor: await staffPublicId(teller.id) });
    // Only the teller's records (some older kinds were written without a role).
    expect(byTeller.data.records.map((record: { id: number }) => record.id)).toEqual(
      (await AuditLog.find({ "actor.type": AuditActorType.Staff, "actor.id": teller.id }).sort({ seq: -1 }).limit(50).lean()).map(({ seq }) => seq),
    );
    const aboutOther = await audit(admin, { member: other.number });
    const actions = aboutOther.data.records.map((record: { action: string }) => record.action);
    expect(actions).toContain(AuditAction.HoldPlaced);
    expect(actions).not.toContain(AuditAction.StaffMemberViewed);
    expect((await audit(admin, { member: member.number })).data.records.map((record: { action: string }) => record.action)).toContain(AuditAction.StaffMemberViewed);
    expect((await audit(admin, { member: "ZZZZ-ZZZZ" })).data.records).toEqual([]);
    const last = (await AuditLog.findOne({ action: AuditAction.AuditViewed }).sort({ seq: -1 }).lean())!;
    expect(last.details).toEqual({ filters: ["member"], results: 0, nextPage: false });
    expect(JSON.stringify(last)).not.toContain("ZZZZ");

    // More than a page: the cursor goes on where the page ended.
    for (let i = 0; i < 30; i++) await audit(admin);
    const first = await audit(admin);
    expect(first.data.records).toHaveLength(50);
    const next = await audit(admin, { cursor: String(first.data.nextCursor) });
    expect(next.data.records[0].id).toBe(first.data.nextCursor - 1);
    const bad: Record<string, string>[] = [{ cursor: "x" }, { action: "nope" }, { outcome: "maybe" }, { from: "08/03/2027" }, { from: "2027-02-30" }, { actor: "x" }, { member: "$ne" }, { extra: "1" }];
    for (const query of bad) {
      expect((await audit(admin, query)).status, JSON.stringify(query)).toBe(400);
    }
  }, TIMEOUT);

  it("a record changed in the database shows as not intact (read only; ledger:verify checks the whole chain)", async () => {
    const { admin } = await setUp();
    const target = (await AuditLog.findOne({ action: AuditAction.HoldPlaced }).lean())!;
    await AuditLog.collection.updateOne({ _id: target._id }, { $set: { reason: "changed" } });
    ledgerCheck.skipNext = true;
    const page = await audit(admin);
    const rows = new Map(page.data.records.map((record: { id: number; intact: boolean }) => [record.id, record.intact]));
    expect(rows.get(target.seq)).toBe(false);
    expect(rows.get(target.seq - 1)).toBe(true);
  }, TIMEOUT);

  it("not signed in, a member's token, the rate limit; no route of the viewer writes", async () => {
    const { member, admin } = await setUp();
    for (const jar of [member.jar, new CookieJar()]) expect((await audit({ jar })).status).toBe(401);
    await exhaust(RateLimitBucket.StaffAudit, "192.0.2.80");
    expect((await audit({ jar: admin.jar, ip: "192.0.2.80" })).status).toBe(429);
    for (const route of ["route.ts", "actors/route.ts"]) {
      const source = fs.readFileSync(path.resolve("src/app/api/v1/staff/audit", route), "utf8");
      expect(source.match(/export const \w+/g)).toEqual(["export const GET"]);
    }
    const service = fs.readFileSync(path.resolve("src/lib/server/audit-log/service.ts"), "utf8");
    expect(service).not.toMatch(/\.(updateOne|updateMany|deleteOne|deleteMany|findOneAndUpdate|findOneAndDelete|replaceOne|insertMany|create|save)\(/);
  }, TIMEOUT);
});

describe("every audit action, actor and target has words (D78)", () => {
  it("none is missing or empty", () => {
    for (const action of Object.values(AuditAction)) expect(ACTION_WORDS[action], action).toMatch(/^[A-Z].+[^.]$/);
    for (const type of Object.values(AuditActorType)) expect(ACTOR_WORDS[type], type).toMatch(/^[A-Z]/);
    for (const type of Object.values(AuditTargetType)) expect(TARGET_WORDS[type], type).toMatch(/^[A-Z]/);
    expect(new Set(Object.values(ACTION_WORDS)).size).toBe(Object.values(AuditAction).length);
  });
});
