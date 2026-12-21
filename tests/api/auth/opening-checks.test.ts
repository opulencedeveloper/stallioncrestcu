import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import Account from "@/lib/server/account/entity";
import { AccountKind } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import Card from "@/lib/server/card/entity";
import { JobName, JobTrigger } from "@/lib/server/job/enum";
import { jobService } from "@/lib/server/job/service";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import Member from "@/lib/server/member/entity";
import { MemberStatus } from "@/lib/server/member/enum";
import Notification from "@/lib/server/notification/entity";
import RateLimit from "@/lib/server/rate-limit/entity";
import Session from "@/lib/server/session/entity";
import { call, CookieJar } from "../../support/http";
import { application, createVerifiedMember, latestCode } from "../../support/members";
import { failingSsn, nextSsn } from "../../support/ssn";
import { withWrites } from "../../support/writes";

const DECLINED = "We can't open your membership online with these details.";
const DAY = 86_400_000;

let network = 0;
// Each from its own address: the sign-up limit is not what this is about.
async function apply(overrides: Record<string, unknown> = {}) {
  network += 1;
  const ip = `198.18.${Math.floor(network / 250)}.${(network % 250) + 1}`;
  const jar = new CookieJar();
  const input = application(overrides);
  const { status } = await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar, ip });
  expect(status).toBe(201);
  const code = await latestCode(input.email);
  return { input, jar, code, verify: () => call(verifyEmail, "/api/v1/auth/verify-email", { method: "POST", body: { email: input.email, code }, jar, ip }) };
}
const opened = async () => [await Account.countDocuments({ kind: AccountKind.Member }), await Journal.countDocuments(), await LedgerEntry.countDocuments(), await Card.countDocuments(), await Session.countDocuments(), await Notification.countDocuments()];
const declines = () => AuditLog.find({ action: AuditAction.MembershipDeclined }).sort({ seq: 1 }).lean();

describe("opening a membership: the identity check (MEM-012, D96)", () => {
  it.each([
    ["a number that fails", { ssn: failingSsn() }],
    ["citizenship Neither", { citizenship: "neither" }],
  ])("%s: nothing opens, nothing typed is kept, and only the audit record says why", async (_name, overrides) => {
    const { input, verify } = await apply(overrides);
    const before = await opened();
    const answer = await verify();
    expect([answer.status, answer.body.message, answer.body.description, answer.body.data]).toEqual([422, "not_opened", DECLINED, null]);
    expect(answer.res.headers.getSetCookie()).toEqual([]);
    expect(await opened()).toEqual(before);
    expect(before).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await Member.countDocuments()).toBe(0);
    const [record] = await declines();
    expect([record.outcome, record.reason, record.actor.type]).toEqual(["failure", "identity_check", "anonymous"]);
    expect(JSON.stringify(record)).not.toContain(input.ssn.slice(-4) === "9001" ? "9001" : input.lastName);
    // The code is used up with it, and the email is free again.
    expect((await verify()).status).toBe(400);
    const again = await apply({ email: input.email });
    expect((await again.verify()).status).toBe(200);
  });

  it("a number that has a membership gets exactly the same answer", async () => {
    const { input } = await createVerifiedMember();
    const inUse = await apply({ ssn: input.ssn.replace(/-/g, "") });
    const failed = await apply({ ssn: failingSsn() });
    const [one, two] = [await inUse.verify(), await failed.verify()];
    expect([one.status, one.body]).toEqual([two.status, two.body]);
    expect([...one.res.headers.keys()].sort()).toEqual([...two.res.headers.keys()].sort());
    expect(await Member.countDocuments()).toBe(1);
    expect((await declines()).map(({ reason }) => reason)).toEqual(["number_in_use", "identity_check"]);
  });

  it("two applications may wait with one number; it is taken only when one opens", async () => {
    const ssn = nextSsn();
    const [first, second] = [await apply({ ssn }), await apply({ ssn })];
    expect((await second.verify()).status).toBe(200);
    expect((await first.verify()).status).toBe(422);
  });

  it("the specimen numbers may be held by any number of members, and store no hash", async () => {
    for (const ssn of ["123-45-6789", "123456789", "078-05-1120", "219-09-9999", "219-09-9999"]) await createVerifiedMember(new CookieJar(), { ssn });
    const members = await Member.find().select("+ssn.hash").lean();
    expect(members).toHaveLength(5);
    expect(members.every(({ ssn }) => ssn!.hash === undefined)).toBe(true);
  });

  it("an application from before this check has no number and is declined too", async () => {
    const { input, verify } = await apply();
    await Member.updateOne({ email: input.email }, { $unset: { ssn: 1, citizenship: 1 } });
    expect((await verify()).status).toBe(422);
    expect((await declines())[0].reason).toBe("details_missing");
  });

  it("parallel openings with one number give exactly one membership", async () => {
    for (let round = 0; round < 3; round += 1) {
      const ssn = nextSsn();
      const applications = [];
      for (let i = 0; i < 4; i += 1) applications.push(await apply({ ssn }));
      const answers = await Promise.all(applications.map(({ verify }) => verify()));
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 422, 422, 422]);
      expect(await Member.countDocuments({ "ssn.last4": ssn.slice(-4) })).toBe(1);
      expect(await Account.countDocuments({ kind: AccountKind.Member })).toBe(2 * (round + 1));
    }
  }, 90_000);

  it("the unique index alone would refuse a second membership with the number", async () => {
    const { input } = await createVerifiedMember();
    const other = await createVerifiedMember();
    const { ssn } = (await Member.findOne({ email: input.email }).select("+ssn.hash").lean())!;
    await expect(Member.updateOne({ email: other.input.email }, { $set: { "ssn.hash": ssn!.hash } })).rejects.toMatchObject({ code: 11000 });
  });

  it("a stop after any write leaves nothing half done, opened or declined", async () => {
    for (const overrides of [{}, { ssn: failingSsn() }]) {
      const { input, verify } = await apply(overrides);
      const state = async () => JSON.stringify([await opened(), await Member.countDocuments({ status: MemberStatus.PendingVerification, email: input.email }), await declines()]);
      const before = await state();
      let stops = 0;
      for (let failAfter = 1; ; failAfter += 1) {
        await Member.updateOne({ email: input.email }, { $set: { "emailVerification.attempts": 0 } });
        await RateLimit.deleteMany({});
        const { result, seen } = await withWrites(failAfter, async () => (await verify()).status);
        if (seen.length < failAfter) {
          expect(result).toBe(overrides.ssn ? 422 : 200);
          break;
        }
        stops += 1;
        expect(result).toBe(500);
        expect(await state()).toBe(before);
      }
      expect(stops).toBeGreaterThan(overrides.ssn ? 1 : 8);
    }
  }, 90_000);
});

describe("unfinished applications (MEM-012, D97)", () => {
  const run = () => jobService.run([JobName.UnfinishedApplications], JobTrigger.Script);

  it("deletes what was never verified 7 days after the last code, whole, and audits the id only", async () => {
    const [old, young, notSent, member] = [await apply(), await apply(), await apply(), await createVerifiedMember()];
    const raw = Member.collection;
    await raw.updateOne({ email: old.input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 7 * DAY - 1000) } });
    await raw.updateOne({ email: young.input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 7 * DAY + 60_000) } });
    // The code never left (its time is 0): the last change counts.
    await raw.updateOne({ email: notSent.input.email }, { $set: { "emailVerification.sentAt": new Date(0) } });
    await raw.updateOne({ email: member.input.email }, { $set: { createdAt: new Date(0), updatedAt: new Date(0) } });
    const id = String((await Member.findOne({ email: old.input.email }))!._id);
    expect((await run())[0]).toMatchObject({ done: 1, failed: 0 });
    expect((await Member.find().lean()).map(({ email }) => email).sort()).toEqual([young, notSent, member].map(({ input }) => input.email).sort());
    const [record] = await AuditLog.find({ action: AuditAction.ApplicationDeleted }).lean();
    expect([record.target!.id, record.actor.type, record.actor.id, record.details]).toEqual([id, "job", "unfinished-applications", null]);
    await raw.updateOne({ email: notSent.input.email }, { $set: { updatedAt: new Date(Date.now() - 8 * DAY) } });
    expect((await run())[0].done).toBe(1);
    expect((await run())[0].done).toBe(0);
  });

  it("never touches a member with accounts, even one whose record says it waits", async () => {
    const { input } = await createVerifiedMember();
    await Member.collection.updateOne({ email: input.email }, { $set: { status: "pending_verification", updatedAt: new Date(0) } });
    expect((await run())[0].done).toBe(0);
    expect(await Member.countDocuments()).toBe(1);
  });

  it("a code that arrives while the job runs: the member opens, or the application is gone, never half", async () => {
    for (let round = 0; round < 3; round += 1) {
      const { input, verify } = await apply();
      await Member.collection.updateOne({ email: input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 8 * DAY) } });
      const [answer] = await Promise.all([verify(), run()]);
      const member = await Member.findOne({ email: input.email }).lean();
      expect([answer.status, member?.status ?? "gone"]).toEqual(answer.status === 200 ? [200, "active"] : [400, "gone"]);
      expect(await Account.countDocuments({ memberId: member?._id ?? new mongoose.Types.ObjectId() })).toBe(member ? 2 : 0);
    }
  });
});
