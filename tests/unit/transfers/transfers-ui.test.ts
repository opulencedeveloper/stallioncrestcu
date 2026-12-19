import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TransferReview from "@/components/transfers/TransferReview";
import { IDEMPOTENCY_HEADER, MAX_NOTE_LENGTH, TRANSFER_LIMITS } from "@/constants/transfers";
import config from "@/lib/server/config";
import { JournalType } from "@/lib/server/ledger/enum";
import { transactionController } from "@/lib/server/transaction/controller";
import { TransactionDirection as EntryDirection } from "@/lib/server/transaction/enum";
import { TransferKind as ServerKind } from "@/lib/server/transfer/enum";
import { transactionTypeName, transactionTypeNames } from "@/resources/accounts";
import { moveMoneyContent as t } from "@/resources/transfers";
import type { Account } from "@/types/account";
import type { Recipient, TransferRequest } from "@/types/transfer";
import { AccountStatus, AccountType, MoveKind, TransactionDirection, TransactionType, TransferKind, TransferStep } from "@/utils/enum";
import { checkForm, checkRecipientLimits, coverFor, EMPTY_FORM, hrefOf, viewOf, withDefaults } from "@/utils/transfers";

const account = (type: AccountType, availableCents: number, more: Partial<Account> = {}): Account => ({
  id: type, type, maskedNumber: "••••1234", status: AccountStatus.Open, balanceCents: availableCents, holdsCents: 0, availableCents,
  interestRateBps: null, overdraftProtection: type === AccountType.Checking ? false : null, openedOn: "2026-01-01", certificate: null, ...more,
});
const own = (form: object) => checkForm(MoveKind.Internal, { ...EMPTY_FORM, fromId: "a", toId: "b", amount: "5", ...form });
const member = (form: object) => checkForm(MoveKind.P2p, { ...EMPTY_FORM, fromId: "a", recipient: "x", amount: "5", ...form });

describe("the client's copies match the server's", () => {
  it("limits, note length, header and kinds", () => {
    const { internal, external, billPay, p2p: { newRecipientMs, ...p2p }, maxNoteLength } = config.transfers;
    expect(TRANSFER_LIMITS).toEqual({ internal, p2p, external, billpay: billPay });
    expect(newRecipientMs).toBe(24 * 3600_000); // "24 hours" in the messages
    expect(MAX_NOTE_LENGTH).toBe(maxNoteLength);
    expect(IDEMPOTENCY_HEADER.toLowerCase()).toBe(config.idempotency.header.toLowerCase());
    expect(Object.values(TransferKind)).toEqual(Object.values(ServerKind));
  });

  it("every transaction type has the same words on the page and in the CSV file", () => {
    expect(Object.values(TransactionType).sort()).toEqual(Object.values(JournalType).sort());
    for (const type of Object.values(TransactionType)) {
      expect(transactionTypeNames[type]).toBeTruthy();
      for (const direction of Object.values(TransactionDirection)) {
        expect(transactionTypeName({ type, direction })).toBe(transactionController.typeLabel({ type: type as unknown as JournalType, direction: direction as unknown as EntryDirection }));
      }
    }
  });
});

describe("the Move money address", () => {
  it("holds the kind and the step, and nothing that was typed", () => {
    for (const view of [{ kind: null, step: TransferStep.Choose }, ...Object.values(MoveKind).flatMap((kind) => [TransferStep.Details, TransferStep.Review, TransferStep.Done].map((step) => ({ kind, step })))]) {
      expect(viewOf(hrefOf(view).split("?")[1] ?? "")).toEqual(view);
    }
    expect(viewOf("kind=wire&step=done")).toEqual({ kind: null, step: TransferStep.Choose });
    expect(viewOf("kind=internal&step=everything&amount=5")).toEqual({ kind: MoveKind.Internal, step: TransferStep.Details });
  });
});

describe("the form, before anything is sent", () => {
  it("accepts whole cents up to the limit, to the cent", () => {
    for (const amount of ["5", "$1,000.50", "0.01", "25,000.00"]) expect(own({ amount }), amount).toEqual({});
    expect(own({ amount: "25000.01" })).toEqual({ amount: t.errors.ownLimit });
    expect(member({ amount: "2500" })).toEqual({});
    expect(member({ amount: "2500.01" })).toEqual({ amount: t.errors.memberLimit });
  });

  it("refuses nothing, zero, less than zero, parts of a cent and text", () => {
    for (const amount of ["", " ", "0", "0.00", "-5", "1.234", "five", "1e3"]) expect(own({ amount }), amount).toEqual({ amount: t.errors.amount });
  });

  it("needs two different accounts, or someone to send to", () => {
    expect(own({ toId: "a" })).toEqual({ toId: t.errors.sameAccount });
    expect(own({ toId: "", fromId: "" })).toEqual({ fromId: t.errors.from, toId: t.errors.to });
    expect(member({ recipient: "  " })).toEqual({ recipient: t.errors.recipient });
  });

  it("starts with checking to savings, and keeps a choice", () => {
    const accounts = [account(AccountType.Checking, 5), account(AccountType.Savings, 5)];
    expect(withDefaults(EMPTY_FORM, accounts)).toMatchObject({ fromId: "checking", toId: "savings" });
    expect(withDefaults({ ...EMPTY_FORM, fromId: "savings", toId: "checking" }, accounts)).toMatchObject({ fromId: "savings", toId: "checking" });
    expect(withDefaults(EMPTY_FORM, [{ ...accounts[0], status: AccountStatus.Frozen }, accounts[1]])).toMatchObject({ fromId: "savings" });
  });

  it("names the limit and what is left today", () => {
    const someone = (newRecipient: Recipient["newRecipient"], leftTodayCents: number): Recipient => ({ name: "Riley E.", confirmation: "x", newRecipient, leftTodayCents });
    const rule = "In the first 24 hours after your first transfer to someone, you can send them up to $500.00 in all.";
    expect(checkRecipientLimits(500_00, someone({ leftCents: 500_00, endsAt: null }, 5_000_00))).toBeNull();
    expect(checkRecipientLimits(500_01, someone({ leftCents: 500_00, endsAt: null }, 5_000_00))).toBe(`${rule} You can send them $500.00 now.`);
    // The end is shown in New York, up to the next whole minute.
    const soon = { leftCents: 499_99, endsAt: "2026-12-17T20:04:00.001Z" };
    expect(checkRecipientLimits(499_99, someone(soon, 4_999_99))).toBeNull();
    expect(checkRecipientLimits(500_00, someone(soon, 4_999_99))).toBe(`${rule} You can send them $499.99 now. This limit ends on Dec 17, 2026, 3:05 PM ET.`);
    expect(checkRecipientLimits(500_01, someone(null, 5_000_00))).toBeNull();
    expect(checkRecipientLimits(100_01, someone(null, 100_00))).toBe("You can send up to $5,000.00 a day to other members. You have $100.00 left to send today.");
  });
});

describe("money from savings on the review step (E10)", () => {
  const savings = account(AccountType.Savings, 30_00);
  const cover = (cents: number, isOn: boolean, kind = MoveKind.P2p) => {
    const checking = account(AccountType.Checking, 100_00, { overdraftProtection: isOn });
    return coverFor(kind, checking, cents, [checking, savings]);
  };

  it("is exactly what is missing, and only to another member with protection on", () => {
    expect(cover(100_00, true)).toEqual({ overdraftCents: 0, error: null });
    expect(cover(100_01, true)).toEqual({ overdraftCents: 1, error: null });
    expect(cover(130_00, true)).toEqual({ overdraftCents: 30_00, error: null });
    expect(cover(130_01, true)).toEqual({ overdraftCents: 0, error: t.errors.notEnoughWithSavings(100_00) });
    expect(cover(100_01, false)).toEqual({ overdraftCents: 0, error: t.errors.notEnough(100_00) });
    expect(cover(100_01, true, MoveKind.Internal)).toEqual({ overdraftCents: 0, error: t.errors.notEnough(100_00) });
  });

  it("is never taken from a savings account that isn't open", () => {
    const checking = account(AccountType.Checking, 0, { overdraftProtection: true });
    expect(coverFor(MoveKind.P2p, checking, 1, [checking, { ...savings, status: AccountStatus.Frozen }]).error).toBeTruthy();
  });
});

describe("the review step", () => {
  const request: TransferRequest = {
    kind: MoveKind.P2p, details: "", key: "the-key", body: {}, from: account(AccountType.Checking, 5), to: null, external: null, payment: null, repeat: null, isUnknown: false,
    recipient: { name: "Riley E.", confirmation: "the-confirmation", newRecipient: null, leftTodayCents: 5 },
    amountCents: 12_50, overdraftCents: 3_00, note: '<b>Hi</b> https://example.com',
  };
  const render = (more: Partial<TransferRequest> = {}) =>
    renderToStaticMarkup(createElement(TransferReview, { heading: null, today: "2026-12-16", request: { ...request, ...more }, isLoading: false, onSend: () => undefined, onChangeDetails: () => undefined }));

  it("shows the note as plain text, and neither the key nor the confirmation", () => {
    const html = render();
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt; https://example.com");
    expect(html).not.toMatch(/<a |<b>|the-key|the-confirmation/);
    for (const text of ["Riley E.", "$12.50", "$3.00", t.rows.fromSavings]) expect(html).toContain(text);
  });

  it("a lost answer says the result isn't known, never that it failed", () => {
    const html = render({ isUnknown: true });
    expect(html).toContain(t.unknownTitle.replace("'", "&#x27;"));
    expect(html).toContain(t.tryAgain);
    expect(html).not.toMatch(/fail|nothing (has )?moved/i);
  });
});

it("neither the key nor anything typed goes to browser storage or the address", () => {
  for (const file of ["src/hooks/useMoveMoney.ts", "src/hooks/useHttp.ts", "src/utils/transfers.ts", ...fs.readdirSync("src/components/transfers").map((name) => `src/components/transfers/${name}`)]) {
    expect(fs.readFileSync(file, "utf8"), file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
  }
});
