import { describe, expect, it } from "vitest";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import Account from "@/lib/server/account/entity";
import { AccountType } from "@/lib/server/account/enum";
import { accountService } from "@/lib/server/account/service";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditActorType, AuditOutcome } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import { HoldReason } from "@/lib/server/hold/enum";
import { holdService } from "@/lib/server/hold/service";
import { Journal } from "@/lib/server/ledger/entity";
import { LedgerErrorCode } from "@/lib/server/ledger/enum";
import { ledgerService } from "@/lib/server/ledger/service";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import { memberService } from "@/lib/server/member/service";
import { call, CookieJar } from "../../support/http";
import { account, entriesOf, funding, openAccounts, transfer } from "../../support/ledger";
import { application, latestCode } from "../../support/members";

const ip = (n: number) => `198.51.100.${100 + n}`;

async function waitingForCode(n: number) {
  const jar = new CookieJar();
  const input = application();
  await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar, ip: ip(n) });
  const code = await latestCode(input.email);
  return { input, send: () => call(verifyEmail, "/api/v1/auth/verify-email", { method: "POST", body: { email: input.email, code }, jar, ip: ip(n) }) };
}

describe("many at once (LED-006, architecture.md §4)", () => {
  it("20 members verifying at once: every one funded exactly once, DEMO_FUNDING right", async () => {
    const members = [];
    for (let n = 0; n < 20; n++) members.push(await waitingForCode(n));
    const answers = await Promise.all(members.map((member) => member.send()));
    expect(answers.map((answer) => answer.status)).toEqual(Array(20).fill(200));

    for (const { input } of members) {
      const member = (await memberService.findByEmail(input.email))!;
      const accounts = await accountService.listForMember(member.id);
      expect(accounts.map((a) => [a.type, a.balanceCents, a.version])).toEqual([["checking", 100000, 1], ["savings", 200000, 1]]);
    }
    const gl = await funding();
    expect(gl).toMatchObject({ balanceCents: 20 * 300000, version: 40 });
    expect((await entriesOf(String(gl._id))).map((entry) => entry.accountVersion)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    const report = await ledgerVerifier.run();
    // 40 members' accounts and 7 internal ones (INTEREST_EXPENSE and FEE_INCOME from Phase 5A, CHECK_CLEARING from 5B); a card for each checking.
    expect(report).toMatchObject({ accounts: 47, journals: 40, entries: 80, cards: 20, problems: [] });
    expect(await AuditLog.countDocuments({ action: AuditAction.VerifyEmailSuccess })).toBe(20);
    expect(await AuditLog.countDocuments({ action: AuditAction.AccountsOpened })).toBe(20);
  }, 120_000);

  it("the same member verified twice at once gets one set of accounts", async () => {
    const { input, send } = await waitingForCode(0);
    const answers = await Promise.all([send(), send(), send()]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400, 400]);
    const member = (await memberService.findByEmail(input.email))!;
    expect(await Account.countDocuments({ memberId: member.id })).toBe(2);
    expect(await Journal.countDocuments()).toBe(2);
    expect(await funding()).toMatchObject({ balanceCents: 300000, version: 2 });
    expect(await AuditLog.countDocuments({ action: AuditAction.VerifyEmailSuccess })).toBe(1);
  });

  it("20 debits at once on an account with money for one: exactly one succeeds", async () => {
    const { checking, savings } = await openAccounts({ [AccountType.Checking]: 10000, [AccountType.Savings]: 1 });
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => transfer(checking.id, savings.id, 10000)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const codes = results.flatMap((result) => (result.status === "rejected" ? [(result.reason as { code: string }).code] : []));
    expect(codes).toEqual(Array(19).fill(LedgerErrorCode.InsufficientFunds));
    expect(await account(checking.id)).toMatchObject({ balanceCents: 0, version: 2 });
    expect(await account(savings.id)).toMatchObject({ balanceCents: 10001, version: 2 });
  }, 60_000);

  it("transfers both ways at once all go through", async () => {
    const { checking, savings } = await openAccounts();
    await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? transfer(checking.id, savings.id, 100 + i) : transfer(savings.id, checking.id, 100 + i))));
    expect(await account(checking.id)).toMatchObject({ version: 21, balanceCents: 500000 - 10 });
    expect(await account(savings.id)).toMatchObject({ version: 21, balanceCents: 1000000 + 10 });
  }, 60_000);

  it("a hold and a debit for the same money at once: exactly one gets it", async () => {
    for (let round = 0; round < 5; round++) {
      const { checking, savings } = await openAccounts({ [AccountType.Checking]: 1000, [AccountType.Savings]: 1 });
      const results = await Promise.allSettled([
        transfer(checking.id, savings.id, 1000),
        ledgerService.transaction((session) => holdService.place({ accountId: checking.id, amountCents: 1000, reason: HoldReason.Staff, placedBy: { type: AuditActorType.System } }, session)),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const { balanceCents, holdsCents } = await account(checking.id);
      expect(balanceCents - holdsCents).toBe(0);
    }
  });
});

describe("the audit chain with writers inside and outside transactions (D33)", () => {
  it("never forks, loses nothing, and holds no record of money that didn't move", async () => {
    const { checking, savings } = await openAccounts();
    const before = await AuditLog.countDocuments();
    const note = (n: number) => auditService.record({ actor: { type: AuditActorType.Anonymous }, action: AuditAction.SignInFailure, outcome: AuditOutcome.Failure, reason: `outside ${n}` });
    const failing = () =>
      ledgerService.transaction(async (session) => {
        await auditService.record({ actor: { type: AuditActorType.System }, action: AuditAction.SignOut, outcome: AuditOutcome.Success, reason: "never committed" }, session);
        throw new Error("stopped");
      });
    const results = await Promise.allSettled([
      ...Array.from({ length: 12 }, () => transfer(checking.id, savings.id, 10)),
      ...Array.from({ length: 12 }, (_, n) => note(n)),
      ...Array.from({ length: 4 }, failing),
    ]);
    expect(results.map((result) => result.status)).toEqual([...Array(24).fill("fulfilled"), ...Array(4).fill("rejected")]);
    expect(results.slice(24).map((r) => (r as PromiseRejectedResult).reason.message)).toEqual(Array(4).fill("stopped"));
    expect(await auditService.verifyChain()).toBeNull();
    const records = await AuditLog.find().sort({ seq: 1 }).lean();
    expect(records.map((record) => record.seq)).toEqual(records.map((_, i) => i + 1));
    expect(records).toHaveLength(before + 24);
    expect(records.filter((record) => record.reason === "never committed")).toEqual([]);
  }, 60_000);
});
