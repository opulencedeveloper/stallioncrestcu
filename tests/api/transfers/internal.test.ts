import { afterEach, describe, expect, it, vi } from "vitest";
import Account from "@/lib/server/account/entity";
import { AccountStatus } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Member from "@/lib/server/member/entity";
import { memberService } from "@/lib/server/member/service";
import { Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { entriesOf, funding, moneyState } from "../../support/ledger";
import { accountsSeenBy, createPayer, find, pay, refusals, rowsOf, sendOwn, setBalance, standing } from "../../support/transfers";
import { withTestLimits } from "../../support/limits";

withTestLimits();

afterEach(() => void vi.restoreAllMocks());

describe("between own accounts (MOV-001)", () => {
  it("E2 field by field: $250.00 from checking to savings", async () => {
    const who = await createPayer("Avery", "Sample", { checking: 500000, savings: 0 });
    const before = await standing(who);
    const { status, body, transfer } = await sendOwn(who, 25000);
    expect([status, body.message, body.description]).toEqual([201, "success", "The money was moved."]);
    const [journal] = await Journal.find({ type: JournalType.InternalTransfer }).lean();
    expect(transfer).toEqual({
      reference: journal.reference,
      kind: "internal",
      status: "posted",
      amountCents: 25000,
      overdraftCents: 0,
      effectiveDate: calendarDate.today(),
      from: { id: who.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      to: { id: who.savings.publicId, type: "savings", maskedNumber: expect.stringMatching(/^••••\d{4}$/) },
      recipientName: null,
      note: null,
    });
    const [out, into] = [(await entriesOf(who.checking.id)).at(-1)!, (await entriesOf(who.savings.id)).at(-1)!];
    expect(out).toMatchObject({ side: "debit", amountCents: 25000, accountVersion: before.versions[0] + 1, balanceAfterCents: 475000, description: `To savings ${transfer!.to!.maskedNumber}` });
    expect(into).toMatchObject({ side: "credit", amountCents: 25000, accountVersion: before.versions[1] + 1, balanceAfterCents: 25000, description: `From checking ${transfer!.from.maskedNumber}` });
    expect(await standing(who)).toEqual({ checking: 475000, savings: 25000, versions: [before.versions[0] + 1, before.versions[1] + 1] });
    expect(journal).toMatchObject({ memo: "Transfer between own accounts", entryCount: 2, initiator: { type: "member", id: who.id } });

    const stored = (await Transfer.findOne().lean())!;
    expect(stored).toMatchObject({ reference: journal.reference, kind: "internal", status: "posted", amountCents: 25000, overdraftCents: 0, effectiveDate: calendarDate.today() });
    expect([String(stored.memberId), String(stored.fromAccountId), String(stored.toAccountId), stored.journalIds.map(String)]).toEqual([who.id, who.checking.id, who.savings.id, [String(journal._id)]]);
    expect(String(journal.relatedId)).toBe(String(stored._id));
    const audit = (await AuditLog.findOne({ action: AuditAction.TransferPosted }).lean())!;
    expect(audit).toMatchObject({ outcome: "success", target: { type: "transfer", id: String(stored._id) }, details: { kind: "internal", reference: journal.reference, amountCents: 25000, overdraftCents: 0 } });
    // No daily limit, so nothing is counted.
    expect(await TransferUsage.countDocuments()).toBe(0);
  });

  it("savings back to checking, down to the last cent, and the new balances show at once", async () => {
    const who = await createPayer();
    expect((await sendOwn(who, 200000, { from: who.savings.publicId, to: who.checking.publicId })).status).toBe(201);
    const { accounts } = (await accountsSeenBy(who)).body.data as { accounts: { balanceCents: number; availableCents: number }[] };
    expect(accounts.map((a) => [a.balanceCents, a.availableCents])).toEqual([[300000, 300000], [0, 0]]);
    expect((await rowsOf(who, who.checking.publicId!))[0]).toMatchObject({ type: "internal_transfer", direction: "credit", amountCents: 200000, memo: expect.stringMatching(/^From savings ••••\d{4}$/) });
    expect((await rowsOf(who, who.savings.publicId!))[0]).toMatchObject({ type: "internal_transfer", direction: "debit", memo: expect.stringMatching(/^To checking ••••\d{4}$/) });
  });

  it("$25,000.00 goes through, one cent more doesn't, and there is no daily limit", async () => {
    const who = await createPayer("Avery", "Sample", { checking: 10_000_000 });
    const over = await sendOwn(who, 2_500_001);
    expect([over.status, over.body.description]).toEqual([422, "That amount is too large."]);
    expect(over.refused).toEqual({ reason: "over_transfer_limit", field: "amountCents", limitCents: 2_500_000 });
    for (let i = 0; i < 4; i++) expect((await sendOwn(who, 2_500_000)).status).toBe(201);
    expect((await standing(who)).checking).toBe(0);
  });

  it("refuses the same account on both sides", async () => {
    const who = await createPayer();
    const before = await moneyState();
    const { status, refused } = await sendOwn(who, 100, { to: who.checking.publicId });
    expect([status, refused]).toEqual([400, { reason: "same_account", field: "toAccountId" }]);
    expect({ ...(await moneyState()), audits: 0 }).toEqual({ ...before, audits: 0 });
  });

  it("another member's, an internal and an unknown account answer the same 404 on either side", async () => {
    const who = await createPayer();
    const other = await createPayer();
    const internal = await funding();
    const before = await moneyState();
    const bad = [other.checking.publicId!, other.savings.id, who.checking.id, String(internal._id), "a".repeat(20), "DEMO_FUNDING", "$ne"];
    const answers = [];
    for (const id of bad) {
      for (const side of [{ from: id }, { to: id }]) {
        const { status, body } = await sendOwn(who, 100, side);
        answers.push(JSON.stringify([status, body]));
      }
    }
    expect(new Set(answers)).toEqual(new Set([JSON.stringify([404, { message: "error", description: "We couldn't find that.", data: null }])]));
    expect({ ...(await moneyState()), audits: 0 }).toEqual({ ...before, audits: 0 });
    expect(await refusals()).toEqual(Array(bad.length * 2).fill("account_not_found"));
  });

  it.each([0, -1, -100, 1.5, 0.1, "100", "", null, undefined, true, [100], { $gt: 0 }, Number.MAX_SAFE_INTEGER + 1, 1e300])("refuses the amount %j", async (amountCents) => {
    const who = await createPayer();
    const before = await moneyState();
    const { status, body } = await sendOwn(who, amountCents);
    expect(status).toBe(400);
    expect((body.data as { field: string }[])[0].field).toBe("amountCents");
    expect({ ...(await moneyState()), audits: 0 }).toEqual({ ...before, audits: 0 });
    expect(await refusals()).toEqual(["invalid_request"]);
  });

  it.each([AccountStatus.Frozen, AccountStatus.Closed])("a %s account neither sends nor receives", async (accountStatus) => {
    const who = await createPayer();
    await Account.collection.updateOne({ _id: who.savings._id }, { $set: { status: accountStatus } });
    expect((await sendOwn(who, 100)).refused).toEqual({ reason: "account_not_open", field: "toAccountId" });
    const out = await sendOwn(who, 100, { from: who.savings.publicId, to: who.checking.publicId });
    expect([out.status, out.refused]).toEqual([422, { reason: "account_not_open", field: "fromAccountId" }]);
  });

  it("needs the available balance, and says how much that is", async () => {
    const who = await createPayer();
    await setBalance(who.checking.id, 5000);
    const { status, body, refused } = await sendOwn(who, 5001);
    expect([status, body.description]).toEqual([422, "You have $50.00 available in this account. Nothing moved."]);
    expect(refused).toEqual({ reason: "insufficient_funds", field: "amountCents", availableCents: 5000 });
    expect((await sendOwn(who, 5000)).status).toBe(201);
  });

  // Locked or closed after the route let the request in, before the money moves.
  it.each(["locked", "closed"])("a member who becomes %s meanwhile moves nothing, to their own account or to a member", async (memberStatus) => {
    const who = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { confirmation } = (await find(who, riley.email)).found;
    const before = await moneyState();
    // The transaction's own check (D72: it reads the member and says
    // member_locked for a lock); the route's came before.
    const reason = memberStatus === "locked" ? "member_locked" : "member_not_active";
    vi.spyOn(memberService, "findById").mockImplementation(async (id, session) => {
      if (session) await Member.collection.updateOne({ email: who.email }, { $set: { status: memberStatus } });
      return Member.findOne({ _id: id }) as ReturnType<typeof memberService.findById>;
    });
    for (const send of [() => sendOwn(who, 100), () => pay(who, confirmation, 100)]) {
      await Member.collection.updateOne({ email: who.email }, { $set: { status: "active" } });
      const { status, body, refused } = await send();
      expect([status, body.description, refused]).toEqual([403, "Your membership can't move money right now. Nothing moved.", { reason }]);
    }
    expect({ ...(await moneyState()), audits: 0 }).toEqual({ ...before, audits: 0 });
    expect(await refusals()).toEqual([reason, reason]);
  });
});
