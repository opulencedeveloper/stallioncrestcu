import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Account from "@/lib/server/account/entity";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import Hold from "@/lib/server/hold/entity";
import { LedgerEntry } from "@/lib/server/ledger/entity";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Member from "@/lib/server/member/entity";
import { Schedule } from "@/lib/server/schedule/entity";
import Session from "@/lib/server/session/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { Transfer } from "@/lib/server/transfer/entity";
import { postCash, withdrawal } from "../../support/cash";
import { submitDeposit } from "../../support/checks";
import { goTo, link, OUT, runJobs, submit } from "../../support/external";
import { CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { addPastActivity } from "../../support/past-activity";
import { addPayee, payBill } from "../../support/payees";
import { createSchedule, ownMonthly } from "../../support/schedules";
import { createSignedInStaff, signInWith } from "../../support/security";
import { deleteMember, lockMember, overview, placeHold, publicIdOf, search } from "../../support/staff-members";
import { accountsSeenBy, createPayer, find, payMember } from "../../support/transfers";

const TIMEOUT = 180_000;
const BODY = { reason: "member_request" };
const balanceOf = async (id: string) => (await Account.findById(id).lean())!.balanceCents;
const clean = async () => expect((await ledgerVerifier.run()).problems).toEqual([]);

// Every document of every collection that holds one of the words.
async function tracesOf(words: string[]) {
  const found: string[] = [];
  for (const collection of await mongoose.connection.db!.collections()) {
    for await (const document of collection.find({})) {
      const text = JSON.stringify(document);
      const word = words.find((each) => text.includes(each));
      if (word) found.push(`${collection.collectionName}: ${word} in ${text.slice(0, 300)}`);
    }
  }
  return found;
}

// Owner, 2026-12-26: as if they had never joined.
describe("a Manager deletes a member", () => {
  it("leaves no trace of them in any collection, with money and work under way; others' money and the ledger still add up", async () => {
    await goTo("2027-03-08", 10);
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const member = await createPayer("Zebulon", "Quillfeather", { checking: 500_000, savings: 200_000 });
    const other = await createPayer("Riley", "Example", { checking: 300_000 });
    const memberId = await publicIdOf(member.id);

    // Money both ways with another member, who also has a schedule to them.
    expect((await payMember(member, other, 4000)).status).toBe(201);
    expect((await payMember(other, member, 2500)).status).toBe(201);
    // Out to another bank, a bill, a check, a schedule, a hold, cash.
    const { linked } = await link(member);
    expect((await submit(member, OUT, linked.id, 5000)).status).toBe(201);
    const { payee } = await addPayee(member);
    expect((await payBill(member, payee.id, 3000)).status).toBe(201);
    expect((await submitDeposit(member, 6000)).status).toBe(201);
    expect((await createSchedule(member, ownMonthly(member, "2027-03-10"))).status).toBe(201);
    expect((await placeHold(teller, memberId, { accountId: member.checking.publicId, amountCents: 1000, reason: "account_review" })).status).toBe(201);
    expect((await postCash(teller, withdrawal(memberId, member.checking.publicId!, 2000))).status).toBe(201);
    await goTo("2027-04-02", 10);
    await runJobs();
    expect((await addPastActivity(manager, memberId, { accountId: member.savings.publicId, direction: "credit", amountCents: 700, date: "2027-04-02", description: "Late entry" })).status).toBe(201);
    await clean();

    const accounts = await Account.find({ memberId: member.id }).select("+accountNumber").lean();
    const words = [
      member.id, memberId, member.number, member.email, "Zebulon", "Quillfeather",
      ...accounts.flatMap((account) => [String(account._id), account.publicId!, account.accountNumber!]),
      ...(await Transfer.find({ $or: [{ memberId: member.id }, { recipientMemberId: member.id }] }).lean()).flatMap(({ _id, reference }) => [String(_id), reference]),
      ...(await Schedule.find({ memberId: member.id }).lean()).map(({ _id }) => String(_id)),
      ...(await Session.find({ subjectId: member.id }).lean()).map(({ _id }) => String(_id)),
      ...(await Hold.find({ accountId: accounts.map(({ _id }) => _id)[0] }).lean()).map(({ _id }) => String(_id)),
    ];
    expect((await tracesOf(words)).length).toBeGreaterThan(30);
    const before = [await balanceOf(other.checking.id), await balanceOf(other.savings.id), await LedgerEntry.countDocuments({ accountId: other.checking.id })];

    const key = randomUUID();
    const done = await deleteMember(manager, memberId, BODY, { key });
    expect([done.status, done.data]).toEqual([200, { changed: true }]);

    expect(await tracesOf(words)).toEqual([]);
    expect([await balanceOf(other.checking.id), await balanceOf(other.savings.id), await LedgerEntry.countDocuments({ accountId: other.checking.id })]).toEqual(before);
    await clean();
    expect(await auditService.verifyChain()).toBeNull();
    // Who deleted a member and why, never whom.
    expect(await AuditLog.findOne({ action: AuditAction.StaffMemberDeleted }).lean()).toMatchObject({ actor: { type: "staff", id: manager.id }, target: null, reason: "member_request", details: null });

    // Signed out, unknown to everyone.
    expect((await accountsSeenBy(member)).status).toBe(401);
    expect((await overview(manager, memberId)).status).toBe(404);
    expect((await search(manager, { q: member.number })).data!.members).toEqual([]);
    expect((await find(other, member.email)).status).toBe(404);
    // The same request again gets the first answer.
    expect((await deleteMember(manager, memberId, BODY, { key })).body).toEqual(done.body);

    // The other member goes on as before, also after more days of jobs.
    const third = await createPayer("Casey", "Example");
    expect((await payMember(other, third, 1000)).status).toBe(201);
    await goTo("2027-05-03", 10);
    await runJobs();
    await clean();
  }, TIMEOUT);

  it("frees the email and the Social Security number: the same person signs up again, twice", async () => {
    await goTo("2027-03-08", 10);
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const { input } = await createVerifiedMember(new CookieJar(), { firstName: "Morgan", lastName: "Fictional" });
    const seen = new Set<string>();
    for (let round = 0; round < 2; round++) {
      const { _id, publicId } = (await Member.findOne({ email: input.email }).lean())!;
      seen.add(String(_id));
      expect((await deleteMember(manager, publicId!, BODY)).status).toBe(200);
      expect(await Member.countDocuments({ email: input.email })).toBe(0);
      await createVerifiedMember(new CookieJar(), input);
      expect(seen.has(String((await Member.findOne({ email: input.email }).lean())!._id))).toBe(false);
      expect((await signInWith(input.email as string, input.password as string)).status).toBe(200);
    }
  }, TIMEOUT);

  it("only a Manager may; a reason and a key are needed; a locked member can be deleted", async () => {
    await goTo("2027-03-08", 10);
    const member = await createPayer("Jordan", "Rivera");
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const memberId = await publicIdOf(member.id);
    for (const role of [StaffRole.Teller, StaffRole.Support]) expect((await deleteMember(await createSignedInStaff(role), memberId, BODY)).status).toBe(403);
    expect((await deleteMember(manager, memberId, {})).status).toBe(400);
    expect((await deleteMember(manager, memberId, { ...BODY, extra: 1 })).status).toBe(400);
    expect((await deleteMember(manager, memberId, BODY, { key: null })).status).toBe(400);
    expect((await deleteMember(manager, memberId, BODY, { csrf: "missing" })).status).toBe(403);
    expect((await deleteMember(manager, "madeupmemberid00", BODY)).status).toBe(404);
    expect(await Member.countDocuments({ _id: member.id })).toBe(1);
    await lockMember(manager, memberId, { reason: "account_review" });
    expect((await deleteMember(manager, memberId, BODY)).status).toBe(200);
    expect(await Member.countDocuments({ _id: member.id })).toBe(0);
  }, TIMEOUT);

  it("against a payment to them at the same moment: it is refused or goes with them, and everything adds up", async () => {
    await goTo("2027-03-08", 10);
    const manager = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const sender = await createPayer("Riley", "Example");
    for (let round = 0; round < 5; round++) {
      const member = await createPayer("Jordan", "Rivera");
      const before = await balanceOf(sender.checking.id);
      const [paid, deleted] = await Promise.all([payMember(sender, member, 1000), deleteMember(manager, await publicIdOf(member.id), BODY)]);
      expect(deleted.status).toBe(200);
      expect(await balanceOf(sender.checking.id)).toBe(before - (paid.status === 201 ? 1000 : 0));
      expect(await tracesOf([member.id, member.number])).toEqual([]);
      await clean();
    }
  }, TIMEOUT);
});
