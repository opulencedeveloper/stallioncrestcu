import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as listAccounts } from "@/app/api/v1/accounts/route";
import { GET as getAccount } from "@/app/api/v1/accounts/[id]/route";
import { GET as listStatements } from "@/app/api/v1/accounts/[id]/statements/route";
import { GET as getStatement } from "@/app/api/v1/accounts/[id]/statements/[period]/route";
import { GET as listTransactions } from "@/app/api/v1/accounts/[id]/transactions/route";
import { GET as exportCsv } from "@/app/api/v1/accounts/[id]/transactions/export/route";
import Account from "@/lib/server/account/entity";
import type { IAccountDto } from "@/lib/server/account/interface";
import { AuditActorType } from "@/lib/server/audit/enum";
import { HoldReason } from "@/lib/server/hold/enum";
import { holdService } from "@/lib/server/hold/service";
import { Journal, LedgerEntry } from "@/lib/server/ledger/entity";
import { ledgerService } from "@/lib/server/ledger/service";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { call, CookieJar, makeRequest } from "../../support/http";
import { funding } from "../../support/ledger";
import { createPastMember } from "../../support/history";
import { createVerifiedMember } from "../../support/members";
import { createSignedInStaff, exhaust, signInWith } from "../../support/security";

type Handler = (req: NextRequest, context: never) => Promise<Response>;
const PERIOD = "2026-01";
const ROUTES: { name: string; handler: Handler; path: (id: string) => string; bucket: RateLimitBucket; hasId: boolean }[] = [
  { name: "accounts", handler: listAccounts, path: () => "/api/v1/accounts", bucket: RateLimitBucket.Accounts, hasId: false },
  { name: "one account", handler: getAccount, path: (id) => `/api/v1/accounts/${id}`, bucket: RateLimitBucket.Accounts, hasId: true },
  { name: "transactions", handler: listTransactions, path: (id) => `/api/v1/accounts/${id}/transactions`, bucket: RateLimitBucket.Transactions, hasId: true },
  { name: "export", handler: exportCsv, path: (id) => `/api/v1/accounts/${id}/transactions/export`, bucket: RateLimitBucket.TransactionsExport, hasId: true },
  { name: "statements", handler: listStatements, path: (id) => `/api/v1/accounts/${id}/statements`, bucket: RateLimitBucket.Statements, hasId: true },
  { name: "one statement", handler: getStatement, path: (id) => `/api/v1/accounts/${id}/statements/${PERIOD}`, bucket: RateLimitBucket.Statements, hasId: true },
];
const PASSWORD = "correct horse battery staple";
let jar: CookieJar;
let accounts: IAccountDto[];

// Opened in a finished month, so every route has something to show.
beforeEach(async () => {
  await createPastMember({ firstName: "Harper", lastName: "Sample", email: "harper@example.com", password: PASSWORD, openedOn: "2026-01-10", transfers: [{ date: "2026-01-20", amountCents: 12345, memo: "Holiday fund" }] });
  jar = new CookieJar();
  expect((await signInWith("harper@example.com", PASSWORD, jar)).status).toBe(200);
  accounts = ((await call(listAccounts, "/api/v1/accounts", { jar })).body.data as { accounts: IAccountDto[] }).accounts;
});

const go = async (route: (typeof ROUTES)[number], id: string, options: { jar?: CookieJar; ip?: string; query?: string } = {}) => {
  const res = await route.handler(makeRequest(`${route.path(id)}${options.query ?? ""}`, options), { params: Promise.resolve({ id, period: PERIOD }) } as never);
  return { status: res.status, text: await res.text(), headers: res.headers };
};

describe("GET /accounts (ACC-001, ACC-003, ACC-004)", () => {
  it("lists checking and savings with a masked number and nothing internal", async () => {
    expect(accounts).toEqual([
      { id: expect.stringMatching(/^[a-z2-9]{20}$/), type: "checking", maskedNumber: expect.stringMatching(/^••••\d{4}$/), status: "open", balanceCents: 487655, holdsCents: 0, availableCents: 487655, interestRateBps: null, overdraftProtection: false, openedOn: "2026-01-10", certificate: null },
      { id: expect.stringMatching(/^[a-z2-9]{20}$/), type: "savings", maskedNumber: expect.stringMatching(/^••••\d{4}$/), status: "open", balanceCents: 1012345, holdsCents: 0, availableCents: 1012345, interestRateBps: 200, overdraftProtection: null, openedOn: "2026-01-10", certificate: null },
    ]);
  });

  it("a hold lowers what is available and leaves the balance", async () => {
    const account = (await Account.findOne({ publicId: accounts[0].id }))!;
    await ledgerService.transaction((session) => holdService.place({ accountId: account.id, amountCents: 7655, reason: HoldReason.Staff, placedBy: { type: AuditActorType.System } }, session));
    const { body } = await call(getAccount, "/api/v1/accounts/x", { jar, params: { id: accounts[0].id } });
    expect(body.data).toMatchObject({ balanceCents: 487655, holdsCents: 7655, availableCents: 480000 });
  });
});

describe.each(ROUTES.map((route) => [route.name, route] as const))("%s: every route's checks", (_name, route) => {
  it("answers the member, uncached, without any internal id or full number", async () => {
    const { status, text, headers } = await go(route, accounts[0].id, { jar });
    expect(status).toBe(200);
    expect(headers.get("cache-control")).toBe("no-store");
    const own = await Account.find().select("+accountNumber").lean();
    const secrets = [
      ...own.flatMap((a) => [String(a._id), a.accountNumber ?? "no number"]),
      ...(await Journal.find().lean()).flatMap((j) => [String(j._id), j.idempotencyKey, j.contentHash, j.initiator.id ?? "initiator"]),
      ...(await LedgerEntry.find().lean()).map((e) => String(e._id)),
      "DEMO_FUNDING", "initiator", "idempotency", "accountVersion",
    ];
    expect(secrets.filter((secret) => text.includes(secret))).toEqual([]);
    expect(text).not.toMatch(/\b\d{10}\b|SC\d{10}/);
  });

  it("400 for an unknown field, also one that looks like a balance or an operator", async () => {
    for (const query of ["?extra=1", "?balanceCents=100", "?holdsCents=0", "?filter[$ne]=x", "?memberId=1"]) {
      const { status, text } = await go(route, accounts[0].id, { jar, query });
      expect(status, query).toBe(400);
      expect(text).toContain("is not allowed");
    }
  });

  it("401 signed out, and with a staff token", async () => {
    expect((await go(route, accounts[0].id)).status).toBe(401);
    const { jar: staff } = await createSignedInStaff();
    expect((await go(route, accounts[0].id, { jar: staff })).status).toBe(401);
    const asMember = new CookieJar();
    asMember.set("sc_at", staff.get("sc_staff_at")!);
    expect((await go(route, accounts[0].id, { jar: asMember })).status).toBe(401);
  });

  it("the same 404 for another member's account, an internal one, an unknown and a malformed id (SEC-009)", async () => {
    const { jar: other } = await createVerifiedMember();
    if (!route.hasId) {
      const { text } = await go(route, "", { jar: other });
      for (const account of accounts) expect(text).not.toContain(account.id);
      expect(JSON.parse(text).data.accounts).toHaveLength(2);
      return;
    }
    const gl = await funding();
    const databaseId = String((await Account.findOne({ publicId: accounts[0].id }))!._id);
    const unknown = await go(route, "a".repeat(20), { jar: other });
    expect(unknown.status).toBe(404);
    for (const id of [accounts[0].id, accounts[1].id, String(gl._id), "DEMO_FUNDING", databaseId, "undefined", "$ne", "x".repeat(500)]) {
      const answer = await go(route, id, { jar: other });
      expect([answer.status, answer.text], id).toEqual([404, unknown.text]);
    }
    // Its owner can't use the database id or the internal account either.
    for (const id of [databaseId, String(gl._id)]) expect((await go(route, id, { jar })).status).toBe(404);
  });

  it("429 above the limit", async () => {
    await exhaust(route.bucket, "192.0.2.91");
    expect((await go(route, accounts[0].id, { jar, ip: "192.0.2.91" })).status).toBe(429);
  });
});

describe("statements (ACC-006)", () => {
  const statementOf = (id: string, period: string) => call(getStatement, "/api/v1/accounts/x/statements/y", { jar, params: { id, period } });

  it("one for every finished month since opening, newest first, each opening with the last one's closing balance", async () => {
    const { body } = await call(listStatements, "/api/v1/accounts/x/statements", { jar, params: { id: accounts[0].id } });
    const { statements } = body.data as { statements: { period: string; openingBalanceCents: number; closingBalanceCents: number; creditsCents: number; debitsCents: number }[] };
    expect(statements.map((s) => s.period)).toEqual(calendarDate.finishedMonthsSince("2026-01-10").reverse());
    const oldest = [...statements].reverse();
    expect(oldest[0]).toEqual({ period: "2026-01", startDate: "2026-01-01", endDate: "2026-01-31", openingBalanceCents: 0, creditsCents: 500000, debitsCents: 12345, closingBalanceCents: 487655 });
    oldest.forEach((s, i) => {
      expect(s.openingBalanceCents + s.creditsCents - s.debitsCents).toBe(s.closingBalanceCents);
      if (i) expect(s.openingBalanceCents).toBe(oldest[i - 1].closingBalanceCents);
    });
    // Months with no activity have one too.
    expect(oldest[1]).toMatchObject({ creditsCents: 0, debitsCents: 0, closingBalanceCents: 487655 });
  });

  it("one statement: oldest first, with the member's name and the masked number", async () => {
    const { body } = await statementOf(accounts[0].id, "2026-01");
    expect(body.data).toMatchObject({
      memberName: "Harper Sample",
      account: { id: accounts[0].id, type: "checking", maskedNumber: accounts[0].maskedNumber },
      transactions: [
        { memo: "Opening deposit", direction: "credit", amountCents: 500000, balanceAfterCents: 500000, effectiveDate: "2026-01-10" },
        { memo: "Holiday fund", direction: "debit", amountCents: 12345, balanceAfterCents: 487655, effectiveDate: "2026-01-20" },
      ],
    });
    const empty = await statementOf(accounts[0].id, "2026-02");
    expect(empty.status).toBe(200);
    expect(empty.body.data).toMatchObject({ transactions: [], openingBalanceCents: 487655, closingBalanceCents: 487655 });
  });

  it("404 for the current month, a later one, one before opening, and nonsense", async () => {
    const current = calendarDate.monthOf(calendarDate.today());
    for (const period of [current, calendarDate.nextMonth(current), "2025-12", "2026-13", "2026-1", "latest", "$gt"]) {
      expect((await statementOf(accounts[0].id, period)).status, period).toBe(404);
    }
  });

  it("a member who joined today has none yet", async () => {
    const { jar: fresh } = await createVerifiedMember();
    const { body } = await call(listAccounts, "/api/v1/accounts", { jar: fresh });
    const id = (body.data as { accounts: IAccountDto[] }).accounts[0].id;
    expect((await call(listStatements, "/api/v1/accounts/x/statements", { jar: fresh, params: { id } })).body.data).toEqual({ statements: [] });
  });

  it("entries that don't add up give no statement at all", async () => {
    const { ledgerCheck } = await import("../../support/ledger");
    const { default: mongoose } = await import("mongoose");
    ledgerCheck.skipNext = true;
    await mongoose.connection.db!.collection("ledger_entries").updateOne({ amountCents: 12345, side: "debit" }, { $set: { amountCents: 12344 } });
    const { status, body } = await statementOf(accounts[0].id, "2026-01");
    expect(status).toBe(500);
    expect(body).toEqual({ message: "error", description: "Internal server error", data: null });
  });
});
