import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { GET as readDetails, POST as addDetails } from "@/app/api/v1/members/me/details/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import Account from "@/lib/server/account/entity";
import { Journal } from "@/lib/server/ledger/entity";
import Member from "@/lib/server/member/entity";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { failingSsn, nextSsn } from "../../support/ssn";

const PATH = "/api/v1/members/me/details";
const REFUSED = "We can't accept these details online.";
const DETAILS = { ssn: 1, citizenship: 1, employmentStatus: 1, occupation: 1, eligibility: 1, electronicConsentAt: 1 } as const;

const identity = (overrides: Record<string, unknown> = {}) => ({
  ssn: nextSsn(),
  citizenship: "permanent_resident",
  employmentStatus: "student",
  eligibility: "association",
  acceptTerms: true,
  acceptElectronicDocuments: true,
  ...overrides,
});
// A member from before Phase 7B.
async function olderMember() {
  const member = await createVerifiedMember();
  await Member.updateOne({ email: member.input.email }, { $unset: DETAILS });
  return member;
}
const send = (jar: CookieJar, body: unknown, options: object = {}) => call(addDetails, PATH, { method: "POST", body, jar, ...options });
const needs = async (jar: CookieJar) => ((await call(me, "/api/v1/members/me", { jar })).body.data as { needsDetails: boolean }).needsDetails;

describe("the member's own details (MEM-012, D99)", () => {
  it("shows their own, with the last 4 of the number only", async () => {
    const { jar, input } = await createVerifiedMember(new CookieJar(), { address: { line1: "12 Elm Street", line2: "Apt 4", city: "Springfield", state: "IL", zip: "62701" } });
    const { status, body } = await call(readDetails, PATH, { jar });
    expect(status).toBe(200);
    expect(body.data).toEqual({
      details: {
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phone: "212-555-0142",
        address: { line1: "12 Elm Street", line2: "Apt 4", city: "Springfield", state: "IL", zip: "62701" },
        identity: { ssnLast4: input.ssn.slice(-4), citizenship: "us_citizen", employmentStatus: "employed", occupation: "Librarian", eligibility: "community" },
      },
    });
    expect(await needs(jar)).toBe(false);
  });

  it("needs a session, and takes no query", async () => {
    expect((await call(readDetails, PATH, { jar: new CookieJar() })).status).toBe(401);
    const { jar } = await createVerifiedMember();
    expect((await call(readDetails, `${PATH}?memberId=x`, { jar })).status).toBe(400);
  });
});

describe("finishing the details later (MEM-012, D98)", () => {
  it("takes them once, audits it, and touches no money", async () => {
    const { jar, input } = await olderMember();
    expect(await needs(jar)).toBe(true);
    expect(((await call(readDetails, PATH, { jar })).body.data as { details: { identity: unknown } }).details.identity).toBeNull();
    const money = async () => JSON.stringify([await Account.find().lean(), await Journal.countDocuments()]);
    const before = await money();
    const body = identity();
    const done = await send(jar, body);
    expect(done.status).toBe(201);
    expect((done.body.data as { details: { identity: unknown } }).details.identity).toEqual({ ssnLast4: body.ssn.slice(-4), citizenship: "permanent_resident", employmentStatus: "student", occupation: null, eligibility: "association" });
    expect(await needs(jar)).toBe(false);
    expect(await money()).toBe(before);
    const again = await send(jar, identity());
    expect([again.status, again.body.description]).toEqual([409, "Your details are already complete."]);
    expect((await Member.findOne({ email: input.email }).lean())!.ssn!.last4).toBe(body.ssn.slice(-4));
    const records = await AuditLog.find({ action: mongoose.trusted({ $in: [AuditAction.MemberDetailsAdded, AuditAction.MemberDetailsRefused] }) }).sort({ seq: 1 }).lean();
    expect(records.map(({ outcome, reason, details }) => [outcome, reason, details])).toEqual([["success", null, null], ["failure", "present", null]]);
  });

  it("refuses a failed check and a number in use with the same answer, and keeps nothing", async () => {
    const other = await createVerifiedMember();
    const { jar, input } = await olderMember();
    const answers = [
      await send(jar, identity({ ssn: other.input.ssn })),
      await send(jar, identity({ ssn: failingSsn() })),
      await send(jar, identity({ citizenship: "neither" })),
    ];
    for (const { status, body } of answers) expect([status, body.description, body.data]).toEqual([422, REFUSED, null]);
    expect((await Member.findOne({ email: input.email }).lean())!.ssn).toBeUndefined();
    expect((await AuditLog.find({ action: AuditAction.MemberDetailsRefused }).sort({ seq: 1 }).lean()).map(({ reason }) => reason)).toEqual(["number_in_use", "identity_check", "identity_check"]);
    expect((await send(jar, identity())).status).toBe(201);
  });

  it("two members at once with one number: one gets it", async () => {
    const [one, two] = [await olderMember(), await olderMember()];
    const ssn = nextSsn();
    const answers = await Promise.all([one, two].map(({ jar }) => send(jar, identity({ ssn }))));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 422]);
  });

  it("holds the same field rules, refuses unknown fields and never repeats the number", async () => {
    const { jar } = await olderMember();
    for (const [overrides, field] of [
      [{ ssn: "078-05-1121" }, "ssn"],
      [{ employmentStatus: "employed" }, "occupation"],
      [{ acceptElectronicDocuments: false }, "acceptElectronicDocuments"],
      [{ balance: 5 }, "balance"],
      [{ email: "new@example.com" }, "email"],
    ] as const) {
      const { status, body } = await send(jar, identity(overrides));
      expect([status, (body.data as { field: string }[]).map((each) => each.field)]).toEqual([400, [field]]);
      expect(JSON.stringify(body)).not.toMatch(/078-?05-?1121/);
    }
  });

  it("needs a session, a CSRF token and our own origin, and stops at 10 tries an hour", async () => {
    expect((await send(new CookieJar(), identity())).status).toBe(401);
    const { jar } = await olderMember();
    expect((await send(jar, identity(), { csrf: "missing" })).status).toBe(403);
    expect((await send(jar, identity(), { csrf: "wrong" })).status).toBe(403);
    expect((await send(jar, identity(), { origin: "https://evil.example" })).status).toBe(403);
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await send(jar, identity({ ssn: failingSsn() }))).status);
    expect(statuses).toEqual([...Array(10).fill(422), 429]);
  });
});
