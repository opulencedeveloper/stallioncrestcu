import { describe, expect, it } from "vitest";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import Account from "@/lib/server/account/entity";
import { AccountType } from "@/lib/server/account/enum";
import { accountService } from "@/lib/server/account/service";
import { Journal } from "@/lib/server/ledger/entity";
import { ledgerService } from "@/lib/server/ledger/service";
import { memberService } from "@/lib/server/member/service";
import { password as passwords } from "@/lib/server/utils/password";
import { call } from "../../support/http";
import { accountsOf, entriesOf, funding, moneyState, transfer } from "../../support/ledger";
import { application, createVerifiedMember } from "../../support/members";
import { createMfaMember, signInWith } from "../../support/security";

// A member verified before accounts existed, like the dev database has.
async function olderMember() {
  const { email, firstName, lastName, dateOfBirth, address, phone, password } = application();
  const input = { email, firstName, lastName, dateOfBirth, address, phone };
  const passwordHash = await passwords.hash(password);
  const member = await ledgerService.transaction((session) => memberService.createVerified({ ...input, passwordHash } as never, session));
  return { id: member.id, email: input.email, password, enter: () => call(signIn, "/api/v1/auth/sign-in", { method: "POST", body: { email: input.email, password } }) };
}
const seed = (memberId: string) => ledgerService.transaction((session) => accountService.openSeeded(memberId, session));
const balances = async (memberId: string) => (await accountService.listForMember(memberId)).map((a) => [a.type, a.balanceCents]);
const MEMBER = [["checking", 100000], ["savings", 200000]];
const SEEDED = [["checking", 500000], ["savings", 1000000]];

describe("when accounts open (D34)", () => {
  it("verifying an email opens both accounts with $1,000.00 and $2,000.00", async () => {
    const { input } = await createVerifiedMember();
    const member = (await memberService.findByEmail(input.email))!;
    expect(await balances(member.id)).toEqual(MEMBER);
    const journals = await Journal.find().sort({ _id: 1 }).lean();
    expect(journals.map((j) => [j.type, j.memo, j.idempotencyKey])).toEqual([
      ["opening_deposit", "Opening deposit", `opening:${member.id}:checking`],
      ["opening_deposit", "Opening deposit", `opening:${member.id}:savings`],
    ]);
  });

  it("an older member gets them at the next completed sign-in, exactly once", async () => {
    const member = await olderMember();
    expect(await balances(member.id)).toEqual([]);
    const wrong = await call(signIn, "/api/v1/auth/sign-in", { method: "POST", body: { email: member.email, password: "not the right password" } });
    expect(wrong.status).toBe(401);
    expect(await balances(member.id)).toEqual([]);
    const answers = await Promise.all([member.enter(), member.enter(), member.enter()]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(await balances(member.id)).toEqual(MEMBER);
    const before = await moneyState();
    expect((await member.enter()).status).toBe(200);
    expect({ ...(await moneyState()), audits: 0 }).toEqual({ ...before, audits: 0 });
  });

  it("with two-factor on, the password alone isn't a completed sign-in", async () => {
    const { input } = await createMfaMember();
    const member = (await memberService.findByEmail(input.email))!;
    // As if verified before this phase: accounts and journals never existed.
    const { default: mongoose } = await import("mongoose");
    for (const name of ["accounts", "journals", "ledger_entries", "audit_logs"]) await mongoose.connection.db!.collection(name).deleteMany({});
    expect((await signInWith(input.email, input.password)).body.message).toBe("mfa_required");
    expect(await Account.countDocuments({ memberId: member.id })).toBe(0);
  });
});

describe("seeded members end with the seeded amounts, whatever the order (SAFE-009)", () => {
  it("seed first, then sign in", async () => {
    const member = await olderMember();
    await seed(member.id);
    expect((await member.enter()).status).toBe(200);
    expect(await balances(member.id)).toEqual(SEEDED);
    expect(await Journal.countDocuments()).toBe(2);
  });

  it("sign in first, then seed: the difference is one more Opening deposit, and nothing posted changes", async () => {
    const member = await olderMember();
    await member.enter();
    const first = await Journal.find().sort({ _id: 1 }).lean();
    await seed(member.id);
    expect(await balances(member.id)).toEqual(SEEDED);
    const all = await Journal.find().sort({ _id: 1 }).lean();
    expect(all.slice(0, 2)).toEqual(first);
    expect(all.map((j) => j.memo)).toEqual(Array(4).fill("Opening deposit"));
    const { checking } = await accountsOf(member.id);
    expect((await entriesOf(checking.id)).map((e) => e.amountCents)).toEqual([100000, 400000]);
  });

  it("both at the same moment", async () => {
    for (let round = 0; round < 5; round++) {
      const member = await olderMember();
      await Promise.all([seed(member.id), member.enter(), seed(member.id)]);
      expect(await balances(member.id)).toEqual(SEEDED);
    }
  });

  it("twice changes nothing, also after the member moved money", async () => {
    const member = await olderMember();
    await member.enter();
    const { checking, savings } = await accountsOf(member.id);
    await transfer(checking.id, savings.id, 90000);
    await seed(member.id);
    const before = await moneyState();
    await seed(member.id);
    expect(await moneyState()).toEqual(before);
    expect(await balances(member.id)).toEqual([["checking", 410000], ["savings", 1090000]]);
    expect((await funding()).balanceCents).toBe(1500000);
  });
});

describe("account numbers (ACC-003)", () => {
  it("are SC and 10 digits with a check digit that catches one wrong digit", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const number = accountService.generateNumber();
      seen.add(number);
      expect(number).toMatch(/^SC\d{10}$/);
      expect(accountService.isValidNumber(number)).toBe(true);
      const at = 2 + (i % 10);
      const wrong = `${number.slice(0, at)}${(Number(number[at]) + 1 + (i % 9)) % 10}${number.slice(at + 1)}`;
      expect(accountService.isValidNumber(wrong), `${number} ${wrong}`).toBe(wrong === number);
    }
    expect(seen.size).toBe(300);
  });

  it("a number that is taken is drawn again", async () => {
    const taken = (await accountsOf((await memberService.findByEmail((await createVerifiedMember()).input.email))!.id)).checking.accountNumber!;
    const real = accountService.generateNumber;
    let draws = 0;
    accountService.generateNumber = () => (++draws <= 2 ? taken : real.call(accountService));
    try {
      const { input } = await createVerifiedMember();
      const member = (await memberService.findByEmail(input.email))!;
      expect(await balances(member.id)).toEqual(MEMBER);
    } finally {
      accountService.generateNumber = real;
    }
    expect(draws).toBeGreaterThan(2);
  });

  it("is not loaded unless asked for, and never in an account's JSON", async () => {
    await createVerifiedMember();
    const plain = (await Account.findOne({ type: AccountType.Checking }))!;
    expect(plain.accountNumber).toBeUndefined();
    const loaded = (await Account.findOne({ type: AccountType.Checking }).select("+accountNumber"))!;
    expect(loaded.accountNumber).toMatch(/^SC/);
    expect(JSON.stringify(loaded)).not.toContain("SC");
  });
});
