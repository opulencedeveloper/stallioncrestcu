import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as exportCsv } from "@/app/api/v1/accounts/[id]/transactions/export/route";
import { GET as accountRoute } from "@/app/api/v1/accounts/[id]/route";
import Account from "@/lib/server/account/entity";
import AuditLog from "@/lib/server/audit/entity";
import config from "@/lib/server/config";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import Member from "@/lib/server/member/entity";
import { P2pRecipient, RecipientConfirmation, Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { formatMoment } from "@/utils/date";
import { call } from "../../support/http";
import { entriesOf, moneyState } from "../../support/ledger";
import { createMfaMember, signInWith } from "../../support/security";
import { ageRecipient, createPayer, find, freshRateLimits, pay, payLongAgo, payMember, refusals, rowsOf, sendOwn, setBalance, standing } from "../../support/transfers";

const NOT_FOUND = [404, { message: "error", description: "We couldn't find a member who can receive money with that email or Member number.", data: null }];
const DAY_MS = 24 * 3600_000;
const OVER = { reason: "confirmation_invalid", field: "recipient" };
const withoutAudits = async () => ({ ...(await moneyState()), audits: 0, transfers: await Transfer.countDocuments() });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("finding who to pay (MOV-002, D42)", () => {
  it("by email or Member number, however it is typed, gives the masked name only", async () => {
    const who = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    for (const text of [riley.email, ` ${riley.email.toUpperCase()} `, riley.number, riley.number.toLowerCase(), riley.number.replace("-", ""), ` ${riley.number} `]) {
      const { status, body, found } = await find(who, text);
      expect(status, text).toBe(200);
      expect(found).toEqual({ name: "Riley E.", confirmation: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), newRecipient: { leftCents: 50000, endsAt: null }, leftTodayCents: 500000 });
      for (const secret of [riley.email, riley.number, riley.id, "Example", "••••"]) expect(JSON.stringify(body)).not.toContain(secret);
    }
  });

  it("finds an older Member number, stored with its prefix, by the number as shown", async () => {
    const who = await createPayer();
    const riley = await createPayer("Riley", "Example");
    await Member.collection.updateOne({ email: riley.email }, { $set: { demoId: `${config.demo.oldDemoIdPrefix}${riley.number}` } });
    expect((await find(who, riley.number)).found.name).toBe("Riley E.");
    expect((await find(who, `${config.demo.oldDemoIdPrefix}${riley.number}`)).status).toBe(404);
  });

  it("everyone who can't be paid gets exactly the same answer, after the same work", async () => {
    const who = await createPayer();
    const people = await Promise.all(["pending_verification", "locked", "closed"].map(async (memberStatus) => {
      const person = await createPayer();
      await Member.collection.updateOne({ email: person.email }, { $set: { status: memberStatus } });
      return person;
    }));
    const frozen = await createPayer();
    await Account.collection.updateOne({ _id: frozen.checking._id }, { $set: { status: "frozen" } });
    const noAccounts = await createPayer();
    await Account.collection.deleteMany({ memberId: noAccounts.checking.memberId });
    await LedgerEntry.collection.deleteMany({ accountId: { $in: [noAccounts.checking._id, noAccounts.savings._id] } });

    const all = [...people, frozen, noAccounts];
    const texts = ["nobody@example.com", "AAAA-2222", "not a number", "1234", "AAAA-222", "0O1I-0O1I", "$ne", "{}", ".*", "DEMO-", ...all.flatMap((p) => [p.email, p.number])];
    const reads = vi.spyOn(Member, "find");
    const accounts = vi.spyOn(Account, "findOne");
    const writes = vi.spyOn(RecipientConfirmation, "create");
    for (const text of texts) {
      await freshRateLimits();
      const { status, body } = await find(who, text);
      expect([status, body], text).toEqual(NOT_FOUND);
    }
    expect([reads.mock.calls.length, accounts.mock.calls.length, writes.mock.calls.length]).toEqual([texts.length, texts.length, texts.length]);
    // None of those confirmations names anybody.
    expect(await RecipientConfirmation.countDocuments({ recipientMemberId: null })).toBe(texts.length);
    const { ledgerCheck } = await import("../../support/ledger");
    ledgerCheck.skipNext = true; // accounts were taken away by hand
  });

  it("a member locked out of sign-in for 15 minutes can still be paid, and nothing shows it", async () => {
    const who = await createPayer();
    const riley = await createPayer("Riley", "Example");
    for (let i = 0; i < 5; i++) await signInWith(riley.email, "wrong password here", undefined, "203.0.113.9");
    expect((await find(who, riley.email)).status).toBe(200);
  });

  it("your own email or number says so", async () => {
    const who = await createPayer();
    for (const text of [who.email, who.number]) {
      const { status, body } = await find(who, text);
      expect([status, body.description]).toEqual([400, "That's you. To move money between your own accounts, choose “Between my accounts”."]);
    }
    expect(await RecipientConfirmation.countDocuments()).toBe(0);
  });

  it("refuses unknown fields, other types and nothing at all", async () => {
    const who = await createPayer();
    for (const recipient of ["", "  ", null, 5, { $ne: "" }, ["a"], "x".repeat(255)]) expect((await find(who, recipient)).status).toBe(400);
    expect((await find(who, "a", { body: { recipient: "a", extra: 1 } })).status).toBe(400);
    expect((await find(who, "a", { rawBody: "{" })).status).toBe(400);
    expect((await find(who, "a", { csrf: "missing" })).status).toBe(403);
    expect((await find(who, "a", { jar: undefined })).status).toBe(401);
  });

  it("is limited per member and per address, whatever the answers were", async () => {
    const who = await createPayer();
    const { recipientLookupAccount, recipientLookup } = config.security.rateLimits;
    const statuses = [];
    for (let i = 0; i < recipientLookupAccount.limit + 1; i++) statuses.push((await find(who, "nobody@example.com", { ip: `192.0.2.${i + 1}` })).status);
    expect(statuses).toEqual([...Array(recipientLookupAccount.limit).fill(404), 429]);
    const crowd = [await createPayer(), await createPayer(), await createPayer()];
    const fromOne = [];
    for (let i = 0; i < recipientLookup.limit + 1; i++) fromOne.push((await find(crowd[i % 3], "nobody@example.com", { ip: "192.0.2.200" })).status);
    expect(fromOne).toEqual([...Array(recipientLookup.limit).fill(404), 429]);
  }, 60_000);
});

describe("paying another member (MOV-002)", () => {
  it("E3 field by field: $40.00 to another member's checking", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const before = [await standing(jordan), await standing(riley)];
    const { status, transfer } = await payMember(jordan, riley, 4000, { note: "Lunch & tea" });
    expect(status).toBe(201);
    const journal = (await Journal.findOne({ type: JournalType.P2pTransfer }).lean())!;
    expect(transfer).toEqual({
      reference: journal.reference, kind: "p2p", status: "posted", amountCents: 4000, overdraftCents: 0, effectiveDate: calendarDate.today(),
      from: { id: jordan.checking.publicId, type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/) }, to: null, recipientName: "Riley E.", note: "Lunch & tea",
    });
    expect((await entriesOf(jordan.checking.id)).at(-1)).toMatchObject({ side: "debit", amountCents: 4000, accountVersion: before[0].versions[0] + 1, balanceAfterCents: 96000, description: "To Riley E. · Lunch & tea" });
    expect((await entriesOf(riley.checking.id)).at(-1)).toMatchObject({ side: "credit", amountCents: 4000, accountVersion: before[1].versions[0] + 1, balanceAfterCents: 104000, description: "From Jordan S. · Lunch & tea" });
    expect(journal.memo).toBe("Transfer to another member");
    const stored = (await Transfer.findOne().lean())!;
    expect(stored).toMatchObject({ kind: "p2p", recipientName: "Riley E.", note: "Lunch & tea", amountCents: 4000 });
    expect(String(stored.recipientMemberId)).toBe(riley.id);
    expect((await TransferUsage.find().lean()).map((u) => [String(u.memberId), u.kind, u.date, u.sentCents, u.count])).toEqual([[jordan.id, "p2p", calendarDate.today(), 4000, 1]]);
    expect((await P2pRecipient.find().lean()).map((r) => [String(r.memberId), String(r.recipientMemberId), String(r.firstTransferId)])).toEqual([[jordan.id, riley.id, String(stored._id)]]);
  });

  it("neither side sees the other's email, Member number, account, id or balance, anywhere", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 123457 });
    const riley = await createPayer("Riley", "Example", { checking: 765431 });
    const sent = await payMember(jordan, riley, 4000, { note: "For the tent" });
    const seenBy = async (who: typeof jordan) => {
      const texts = [];
      for (const account of [who.checking, who.savings]) {
        const id = account.publicId!;
        const options = { jar: who.jar, ip: who.ip, params: { id } };
        texts.push(JSON.stringify((await call(accountRoute, `/api/v1/accounts/${id}`, options)).body));
        texts.push(JSON.stringify(await rowsOf(who, id)));
        const { makeRequest } = await import("../../support/http");
        texts.push(await (await exportCsv(makeRequest(`/api/v1/accounts/${id}/transactions/export`, options), { params: Promise.resolve({ id }) } as never)).text());
      }
      return texts.join("\n");
    };
    const secretsOf = (who: typeof jordan, lastName: string) => [who.email, who.number, who.id, who.checking.id, who.savings.id, who.checking.publicId!, who.savings.publicId!, who.checking.accountNumber!, who.checking.accountNumber!.slice(-4) + '"', lastName];
    const sender = JSON.stringify(sent.body) + (await seenBy(jordan));
    const receiver = await seenBy(riley);
    expect(secretsOf(riley, "Example").filter((secret) => sender.includes(secret))).toEqual([]);
    expect(secretsOf(jordan, "Sample").filter((secret) => receiver.includes(secret))).toEqual([]);
    // Balances as cents and as dollars, before and after.
    for (const balance of ["765431", "769431", "7654.31", "7694.31"]) expect(sender).not.toContain(balance);
    for (const balance of ["123457", "119457", "1234.57", "1194.57"]) expect(receiver).not.toContain(balance);
    expect(receiver).toContain("From Jordan S. · For the tent");
    expect(receiver).not.toContain("Riley");
    expect(sender).toContain("To Riley E. · For the tent");
    expect(sender).not.toContain("From Jordan");
  });

  it("each side finds only its own text in a search, and the CSV has the same words", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    await payMember(jordan, riley, 4000, { note: "Tent" });
    const count = async (who: typeof jordan, search: string) => (await rowsOf(who, who.checking.publicId!, `?search=${encodeURIComponent(search)}`)).length;
    expect([await count(jordan, "riley"), await count(jordan, "jordan"), await count(jordan, "tent"), await count(jordan, "another member")]).toEqual([1, 0, 1, 0]);
    expect([await count(riley, "jordan"), await count(riley, "riley"), await count(riley, "tent"), await count(riley, "another member")]).toEqual([1, 0, 1, 0]);
    expect(await count(jordan, "Opening deposit")).toBe(1); // no description: the memo
    expect(await rowsOf(jordan, jordan.checking.publicId!, "?type=p2p_transfer")).toHaveLength(1);
    expect(await rowsOf(jordan, jordan.checking.publicId!, "?type=p2p_transfer&direction=credit")).toHaveLength(0);
  });

  it("what is paid is who was confirmed: changed, expired, made up, someone else's or nobody's is refused", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const casey = await createPayer("Casey", "Other");
    const { found } = await find(jordan, riley.email);
    const other = await find(casey, riley.email);
    await find(jordan, "nobody@example.com");
    const before = await withoutAudits();
    const bad = [`${found.confirmation}x`, found.confirmation.slice(0, -1), found.confirmation.toUpperCase(), other.found.confirmation, riley.id, riley.email, "x"];
    for (const confirmation of bad) {
      const answer = await pay(jordan, confirmation, 100);
      expect([answer.status, answer.refused], String(confirmation)).toEqual([409, OVER]);
    }
    for (const confirmation of ["", null, { $ne: "" }, 5, "x".repeat(129)]) expect((await pay(jordan, confirmation, 100)).status).toBe(400);
    const [nobody] = await RecipientConfirmation.find({ recipientMemberId: null }).lean();
    expect(nobody.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + config.transfers.confirmationMs + 1 });
    // The session is younger than that limit only in its own time.
    const late = await pay(jordan, found.confirmation, 100);
    vi.useRealTimers();
    expect([401, 409]).toContain(late.status);
    await RecipientConfirmation.collection.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    const expired = await pay(jordan, found.confirmation, 100);
    expect([expired.status, expired.refused]).toEqual([409, OVER]);
    expect(await withoutAudits()).toEqual(before);
  });

  it("a recipient who can't receive any more since then is refused, with the same answer", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { found } = await find(jordan, riley.email);
    const invalid = await pay(jordan, "made-up", 100);
    await Member.collection.updateOne({ email: riley.email }, { $set: { status: "locked" } });
    const locked = await pay(jordan, found.confirmation, 100);
    await Member.collection.updateOne({ email: riley.email }, { $set: { status: "active" } });
    await Account.collection.updateOne({ _id: riley.checking._id }, { $set: { status: "closed" } });
    const closed = await pay(jordan, found.confirmation, 100);
    for (const answer of [locked, closed]) expect([answer.status, answer.body]).toEqual([invalid.status, invalid.body]);
    expect(await refusals()).toEqual(["confirmation_invalid", "recipient_unavailable", "recipient_unavailable"]);
  });

  it("from savings too, but never from an account that isn't the sender's", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    expect((await payMember(jordan, riley, 100, { from: jordan.savings.publicId })).status).toBe(201);
    for (const from of [riley.checking.publicId, riley.savings.publicId, "a".repeat(20), jordan.checking.id]) {
      const { status, body } = await payMember(jordan, riley, 100, { from });
      expect([status, body.description]).toEqual([404, "We couldn't find that."]);
    }
    expect((await standing(riley)).checking).toBe(100100);
  });

  it.each([
    ["a line break", "a\nb"], ["a tab", "a\tb"], ["a null", "a\u0000b"], ["right-to-left override", "pay ‮001$"], ["an isolate", "a⁦b"],
    ["a direction mark", "a‏b"], ["an Arabic letter mark", "a؜b"], ["a zero-width space", "a​b"], ["a byte order mark", "a﻿b"],
    ["a line separator", "a b"], ["101 characters", "x".repeat(101)], ["an object", { $ne: "" }], ["a number", 5], ["half a pair", "a\uD800b"],
  ])("a note with %s is refused", async (_name, note) => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const { status, body } = await payMember(jordan, riley, 100, { note });
    expect(status).toBe(400);
    expect((body.data as { field: string }[])[0].field).toBe("note");
    expect(await Transfer.countDocuments()).toBe(0);
  });

  it("any other text is kept as it is, exactly 100 characters too", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    for (const note of ["<b>x</b> https://example.com", "Café 🏕️ 👨‍👩‍👧 שלום", "=1+1", "x".repeat(100)]) {
      expect((await payMember(jordan, riley, 100, { note })).transfer!.note).toBe(note);
      expect((await rowsOf(riley, riley.checking.publicId!))[0].memo).toBe(`From Jordan S. · ${note}`);
    }
  });

  it("nothing personal is in the audit log: no note, email, full number or Member number", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    const from = await AuditLog.countDocuments();
    await payMember(jordan, riley, 100, { note: "Very private words" });
    await payMember(jordan, riley, 99_999_99, { note: "Very private words" });
    const text = JSON.stringify(await AuditLog.find().sort({ seq: 1 }).skip(from).lean());
    for (const secret of ["private", jordan.email, riley.email, jordan.number, riley.number, "Riley"]) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/SC\d{10}/);
    expect(text).toContain("transfer.posted");
    expect(text).toContain("over_transfer_limit");
  });

  it("a member with two-factor on pays like anyone else", async () => {
    const riley = await createPayer("Riley", "Example");
    const { jar, input } = await createMfaMember();
    const { memberService } = await import("@/lib/server/member/service");
    const { accountsOf } = await import("../../support/ledger");
    const id = (await memberService.findByEmail(input.email))!.id as string;
    const payer = { jar, ip: "198.51.100.10", email: input.email, id, number: "", ...(await accountsOf(id)) };
    expect((await payMember(payer, riley, 100)).status).toBe(201);
  });
});

describe("limits (MOV-003, D40)", () => {
  it("$500.00 in all to someone new for 24 hours, then $2,500.00 each, to the cent", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000 });
    const riley = await createPayer("Riley", "Example");
    const RULE = "In the first 24 hours after your first transfer to someone, you can send them up to $500.00 in all.";
    expect((await find(jordan, riley.email)).found.newRecipient).toEqual({ leftCents: 50000, endsAt: null });
    const first = await payMember(jordan, riley, 50001);
    expect([first.status, first.body.description]).toEqual([422, `${RULE} You can send them $500.00 now.`]);
    expect(first.refused).toEqual({ reason: "over_new_recipient_limit", field: "amountCents", limitCents: 50000, leftTodayCents: 500000, leftCents: 50000, endsAt: null });

    // One cent first doesn't open the way for more (D47).
    expect((await payMember(jordan, riley, 1)).status).toBe(201);
    const endsAt = new Date((await P2pRecipient.findOne().lean())!.createdAt.getTime() + DAY_MS);
    const next = await payMember(jordan, riley, 50000);
    expect([next.status, next.body.description]).toEqual([422, `${RULE} You can send them $499.99 now. This limit ends on ${formatMoment(endsAt.toISOString())}.`]);
    expect(next.refused).toEqual({ reason: "over_new_recipient_limit", field: "amountCents", limitCents: 50000, leftTodayCents: 499999, leftCents: 49999, endsAt: endsAt.toISOString() });
    expect((await find(jordan, riley.email)).found.newRecipient).toEqual({ leftCents: 49999, endsAt: endsAt.toISOString() });
    expect((await payMember(jordan, riley, 49999)).status).toBe(201);
    expect((await payMember(jordan, riley, 1)).refused).toMatchObject({ reason: "over_new_recipient_limit", leftCents: 0 });

    // The last moment of the 24 hours, and the one after them.
    await ageRecipient(jordan, riley, DAY_MS - 60_000);
    expect((await payMember(jordan, riley, 1)).refused.reason).toBe("over_new_recipient_limit");
    await ageRecipient(jordan, riley, 60_000);
    expect((await find(jordan, riley.email)).found.newRecipient).toBeNull();
    const over = await payMember(jordan, riley, 250001);
    expect([over.status, over.body.description]).toEqual([422, "You can send up to $2,500.00 to another member at a time. You have $4,500.00 left to send today."]);
    expect((await payMember(jordan, riley, 250000)).status).toBe(201);
    // Only the first 24 hours are counted for this limit.
    expect((await P2pRecipient.findOne().lean())!.firstDayCents).toBe(50000);
    // To someone else, or back, it is a first one again.
    const casey = await createPayer("Casey", "Other");
    expect((await payMember(jordan, casey, 50001)).refused.reason).toBe("over_new_recipient_limit");
    expect((await payMember(riley, jordan, 50001)).refused.reason).toBe("over_new_recipient_limit");
  });

  it("names the smaller of the two amounts when the day's limit leaves less", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000 });
    const [riley, casey] = [await createPayer("Riley", "Example"), await createPayer("Casey", "Other")];
    await payLongAgo(jordan, riley);
    await payMember(jordan, riley, 250000);
    await payMember(jordan, riley, 220000);
    const over = await payMember(jordan, casey, 50001);
    expect(over.body.description).toContain("You can send them $299.99 now.");
    expect(over.refused).toMatchObject({ leftTodayCents: 29999, leftCents: 29999 });
  });

  it("someone first paid before this rule counts from the time of their first transfer", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000 });
    const riley = await createPayer("Riley", "Example");
    await payMember(jordan, riley, 30000);
    // A record as Phase 3 wrote it, without a total.
    await P2pRecipient.collection.updateMany({}, { $unset: { firstDayCents: "" } });
    expect((await payMember(jordan, riley, 20001)).refused).toMatchObject({ reason: "over_new_recipient_limit", leftCents: 20000 });
    expect((await find(jordan, riley.email)).found.newRecipient).toMatchObject({ leftCents: 20000 });
    expect((await payMember(jordan, riley, 5000)).status).toBe(201);
    expect((await P2pRecipient.findOne().lean())!.firstDayCents).toBe(35000);
    await P2pRecipient.collection.updateMany({}, { $unset: { firstDayCents: "" } });
    await ageRecipient(jordan, riley, DAY_MS);
    expect((await payMember(jordan, riley, 250000)).status).toBe(201);
  });

  it("$5,000.00 a day per member, to the cent, over both accounts and every recipient; own transfers don't count", async () => {
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000, savings: 2_000_000 });
    const [riley, casey] = [await createPayer("Riley", "Example"), await createPayer("Casey", "Other")];
    await payLongAgo(jordan, riley, 50000);
    for (const [to, cents, from] of [[casey, 50000, jordan.savings], [riley, 250000, jordan.savings]] as const) {
      expect((await payMember(jordan, to, cents, { from: from.publicId })).status).toBe(201);
    }
    expect((await sendOwn(jordan, 1_000_000)).status).toBe(201);
    await ageRecipient(jordan, casey, DAY_MS);
    expect((await find(jordan, casey.email)).found.leftTodayCents).toBe(150000);
    const over = await payMember(jordan, casey, 150001);
    expect([over.status, over.body.description]).toEqual([422, "You can send up to $5,000.00 a day to other members. You have $1,500.00 left to send today."]);
    expect(over.refused).toEqual({ reason: "over_daily_limit", field: "amountCents", limitCents: 500000, leftTodayCents: 150000 });
    expect((await payMember(jordan, casey, 150000)).status).toBe(201);
    expect((await payMember(jordan, casey, 1)).refused).toMatchObject({ reason: "over_daily_limit", leftTodayCents: 0 });
    // Receiving has no limit, and Riley has their own.
    expect((await payMember(riley, casey, 100)).status).toBe(201);
  });

  it.each([
    ["a usual night", "2027-05-10T23:59:59-04:00", "2027-05-11T00:00:00-04:00"],
    ["the night before the clocks go forward", "2027-03-13T23:59:59-05:00", "2027-03-14T00:00:00-05:00"],
    ["the night after the clocks went forward", "2027-03-14T23:59:59-04:00", "2027-03-15T00:00:00-04:00"],
    ["the night before the clocks go back", "2027-11-06T23:59:59-04:00", "2027-11-07T00:00:00-04:00"],
    ["the night after the clocks went back", "2027-11-07T23:59:59-05:00", "2027-11-08T00:00:00-05:00"],
  ])("the day starts again at midnight in New York: %s", async (_name, lastSecond, midnight) => {
    const at = (moment: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(moment) });
    // Everything before happens the same evening, within the session.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(lastSecond).getTime() - 5 * 60_000 });
    const jordan = await createPayer("Jordan", "Sample", { checking: 2_000_000 });
    const riley = await createPayer("Riley", "Example");
    await payLongAgo(jordan, riley, 50000);
    for (const cents of [250000, 200000]) expect((await payMember(jordan, riley, cents)).status).toBe(201);
    at(lastSecond);
    expect((await payMember(jordan, riley, 1)).refused.reason).toBe("over_daily_limit");
    at(midnight);
    expect((await find(jordan, riley.email)).found.leftTodayCents).toBe(500000);
    expect((await payMember(jordan, riley, 250000)).status).toBe(201);
    expect((await TransferUsage.find().sort({ date: 1 }).lean()).map((u) => [u.date, u.sentCents, u.count])).toEqual([[lastSecond.slice(0, 10), 500000, 3], [midnight.slice(0, 10), 250000, 1]]);
  });

  it("the limit day is the New York day, not the server's", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-05-11T03:30:00Z") }); // still the 10th in New York
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    await payMember(jordan, riley, 100);
    expect((await TransferUsage.findOne().lean())!.date).toBe("2027-05-10");
  });

  it("is checked before the money, so a limit message never depends on the balance", async () => {
    const jordan = await createPayer("Jordan", "Sample");
    const riley = await createPayer("Riley", "Example");
    await setBalance(jordan.checking.id, 1);
    expect((await payMember(jordan, riley, 50001)).refused.reason).toBe("over_new_recipient_limit");
    expect((await payMember(jordan, riley, 50000)).refused.reason).toBe("insufficient_funds");
  });
});
