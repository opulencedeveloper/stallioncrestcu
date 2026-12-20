import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GET as getAccount } from "@/app/api/v1/accounts/[id]/route";
import Account from "@/lib/server/account/entity";
import { AccountKind, AccountStatus } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditOutcome } from "@/lib/server/audit/enum";
import Hold from "@/lib/server/hold/entity";
import { HoldReason, HoldStatus } from "@/lib/server/hold/enum";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { StaffRole } from "@/lib/server/staff/enum";
import { openCertificate } from "../../support/certificates";
import { goTo, link, OUT, submit } from "../../support/external";
import { call, CookieJar } from "../../support/http";
import { account } from "../../support/ledger";
import { createSignedInStaff, exhaust } from "../../support/security";
import { overview, placeHold, publicIdOf, releaseHold } from "../../support/staff-members";
import { createPayer } from "../../support/transfers";

const TIMEOUT = 120_000;
const refusals = async () => (await AuditLog.find({ action: AuditAction.HoldRefused }).sort({ seq: 1 }).lean()).map(({ reason, outcome }) => [reason, outcome]);

async function setUp() {
  await goTo("2027-03-08", 10);
  const member = await createPayer("Jordan", "Rivera", { checking: 100000, savings: 50000 });
  const other = await createPayer("Riley", "Example", { checking: 100000, savings: 50000 });
  const teller = await createSignedInStaff(StaffRole.Teller);
  return { member, other, teller, memberId: await publicIdOf(member.id), otherId: await publicIdOf(other.id) };
}

describe("staff holds: who may, and the guards (STAFF-004, D69)", () => {
  it("teller and compliance admin place and release; support is refused and audited; no token, a member's token, CSRF and origin are refused", async () => {
    const { member, memberId, teller } = await setUp();
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const support = await createSignedInStaff(StaffRole.Support);
    const body = { accountId: member.checking.publicId, amountCents: 1000, reason: "account_review" };
    for (const staff of [teller, admin]) {
      const placed = await placeHold(staff, memberId, body);
      expect(placed.status).toBe(201);
      expect((await releaseHold(staff, memberId, placed.data!.hold.id!, { reason: "resolved" })).status).toBe(200);
    }
    expect((await placeHold(support, memberId, body)).status).toBe(403);
    expect((await releaseHold(support, memberId, "x".repeat(16))).status).toBe(403);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPermissionDenied })).toBe(2);
    for (const jar of [member.jar, new CookieJar()]) {
      expect((await placeHold({ jar }, memberId, body)).status).toBe(401);
      expect((await releaseHold({ jar }, memberId, "x".repeat(16))).status).toBe(401);
    }
    expect((await placeHold(teller, memberId, body, { csrf: "missing" })).status).toBe(403);
    expect((await placeHold(teller, memberId, body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await releaseHold(teller, memberId, "x".repeat(16), undefined, { csrf: "wrong" })).status).toBe(403);
    expect((await account(member.checking.id)).holdsCents).toBe(0);
  }, TIMEOUT);

  it("refuses unknown fields, bad amounts, reasons, notes and dates, a missing key and a reused key, each audited", async () => {
    const { member, memberId, teller } = await setUp();
    const base = { accountId: member.checking.publicId, amountCents: 1000, reason: "account_review" };
    const cases: [unknown, string][] = [
      [{ ...base, balanceCents: 0 }, "invalid_request"],
      [{ ...base, amountCents: "1000" }, "invalid_request"],
      [{ ...base, amountCents: 0 }, "invalid_request"],
      [{ ...base, amountCents: 10.5 }, "invalid_request"],
      [{ ...base, reason: "because" }, "invalid_request"],
      [{ ...base, reason: "other" }, "invalid_request"],
      [{ ...base, note: "x".repeat(501) }, "invalid_request"],
      [{ ...base, until: "10/03/2027" }, "invalid_request"],
    ];
    for (const [body] of cases) expect((await placeHold(teller, memberId, body)).status).toBe(400);
    // The date: from tomorrow to 90 days ahead, a real one.
    for (const until of ["2027-03-08", "2027-06-07", "2027-02-30"]) {
      const answer = await placeHold(teller, memberId, { ...base, until });
      expect([answer.status, answer.reason, answer.body.data]).toMatchObject([400, "invalid_request", { field: "until" }]);
    }
    expect((await placeHold(teller, memberId, { ...base, until: "2027-06-06" })).status).toBe(201);
    expect((await placeHold(teller, memberId, { ...base, until: "2027-03-09", reason: "other", note: "Asked by the branch" })).status).toBe(201);
    expect((await placeHold(teller, memberId, base, { key: null })).status).toBe(400);
    const key = crypto.randomUUID();
    expect((await placeHold(teller, memberId, base, { key })).status).toBe(201);
    const reused = await placeHold(teller, memberId, { ...base, amountCents: 2000 }, { key });
    expect([reused.status, reused.reason]).toEqual([422, "key_mismatch"]);
    expect(await refusals()).toEqual([
      ...cases.map(() => ["invalid_request", AuditOutcome.Failure]),
      ["invalid_request", AuditOutcome.Failure],
      ["invalid_request", AuditOutcome.Failure],
      ["invalid_request", AuditOutcome.Failure],
      ["invalid_key", AuditOutcome.Failure],
      ["key_mismatch", AuditOutcome.Failure],
    ]);
    expect((await account(member.checking.id)).holdsCents).toBe(3000);
  }, TIMEOUT);

  it("the same key gives the first answer and places one hold", async () => {
    const { member, memberId, teller } = await setUp();
    const key = crypto.randomUUID();
    const body = { accountId: member.checking.publicId, amountCents: 1000, reason: "deposit_review" };
    const first = await placeHold(teller, memberId, body, { key });
    const second = await placeHold(teller, memberId, body, { key });
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body).toEqual(first.body);
    expect(await Hold.countDocuments({})).toBe(1);
    const release = crypto.randomUUID();
    const once = await releaseHold(teller, memberId, first.data!.hold.id!, { reason: "resolved" }, { key: release });
    expect((await releaseHold(teller, memberId, first.data!.hold.id!, { reason: "resolved" }, { key: release })).body).toEqual(once.body);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldReleased })).toBe(1);
  }, TIMEOUT);

  it("only on the member's own open checking or savings: another member's account, a certificate, a closed account and an internal one are refused", async () => {
    const { member, memberId, other, otherId, teller } = await setUp();
    const certificate = await openCertificate(member, 500_00);
    expect(certificate.status).toBe(201);
    const body = (accountId: unknown) => ({ accountId, amountCents: 100, reason: "account_review" });
    const another = await placeHold(teller, memberId, body(other.checking.publicId));
    expect(another.status).toBe(404);
    const cd = await placeHold(teller, memberId, body(certificate.certificate!.id));
    expect([cd.status, cd.reason]).toEqual([422, "account_not_holdable"]);
    await Account.updateOne({ _id: member.savings.id }, { $set: { status: AccountStatus.Closed } });
    const closed = await placeHold(teller, memberId, body(member.savings.publicId));
    expect([closed.status, closed.reason]).toEqual([422, "account_not_holdable"]);
    await Account.updateOne({ _id: member.savings.id }, { $set: { status: AccountStatus.Open } });
    const internal = await Account.findOne({ kind: AccountKind.Internal }).lean();
    expect((await placeHold(teller, memberId, body(internal!.publicId ?? "none"))).status).toBe(404);
    // A made-up member, and someone else's account through their own id.
    expect((await placeHold(teller, "made-up-member-id", body(member.checking.publicId))).status).toBe(404);
    expect((await placeHold(teller, otherId, body(other.checking.publicId))).status).toBe(201);
    expect((await refusals()).map(([reason]) => reason)).toEqual(["account_not_holdable", "account_not_holdable", "account_not_holdable", "account_not_holdable", "invalid_request"]);
  }, TIMEOUT);

  it("over the available balance is refused naming what is available; the member's own transfers see the hold", async () => {
    const { member, memberId, teller } = await setUp();
    const over = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 100001, reason: "suspected_fraud" });
    expect([over.status, over.reason, over.body.description, over.body.data]).toMatchObject([422, "insufficient_funds", "Only $1,000.00 is available to hold. Nothing changed.", { availableCents: 100000 }]);
    expect((await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 100000, reason: "suspected_fraud" })).status).toBe(201);
    expect((await account(member.checking.id)).holdsCents).toBe(100000);
  }, TIMEOUT);

  it("a transfer's hold can't be released by staff: no control, and the API refuses hold_not_releasable", async () => {
    const { member, memberId, teller } = await setUp();
    const { linked } = await link(member);
    const sent = await submit(member, OUT, linked.id, 10000);
    expect(sent.status).toBe(201);
    const hold = (await Hold.findOne({ reason: HoldReason.AchPending }).lean())!;
    const view = (await overview(teller, memberId)).data!;
    const shown = view.accounts.find(({ id }) => id === member.checking.publicId)!.holds.find(({ kind }) => kind === HoldReason.AchPending)!;
    expect(shown).toMatchObject({ releasable: false, amountCents: 10000, fromOtherBank: false, collectsOn: null });
    const refused = await releaseHold(teller, memberId, hold.publicId!);
    expect([refused.status, refused.reason]).toEqual([409, "hold_not_releasable"]);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldRefused, reason: "hold_not_releasable" })).toBe(1);
    expect((await Hold.findById(hold._id).lean())!.status).toBe(HoldStatus.Active);
  }, TIMEOUT);

  it("the member sees the amount, Held by Stallion Crest's reason and until when, never the note", async () => {
    const { member, memberId, teller } = await setUp();
    await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 30000, reason: "legal_order", note: "Order 12 from the court clerk", until: "2027-03-10" });
    const { body } = await call(getAccount, `/api/v1/accounts/${member.checking.publicId}`, { jar: member.jar, ip: member.ip, params: { id: member.checking.publicId! } });
    expect(body.data).toMatchObject({ holdsCents: 30000, availableCents: 70000, staffHolds: [{ amountCents: 30000, reason: "legal_order", releaseOn: "2027-03-10" }] });
    expect(JSON.stringify(body)).not.toContain("court clerk");
    expect(JSON.stringify(body)).not.toContain("Casey");
  }, TIMEOUT);

  it("over the rate limit: refused and not audited (D45)", async () => {
    const { member, memberId, teller } = await setUp();
    // byAccount keys by the hash of the staff id.
    await exhaust(RateLimitBucket.StaffHoldsAccount, createHash("sha256").update(teller.id).digest("hex"));
    const answer = await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 100, reason: "account_review" });
    expect(answer.status).toBe(429);
    expect(await AuditLog.countDocuments({ action: AuditAction.HoldRefused })).toBe(0);
    expect(await Hold.countDocuments({})).toBe(0);
  }, TIMEOUT);
});
