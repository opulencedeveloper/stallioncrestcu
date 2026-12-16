import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ExternalTiming from "@/components/transfers/ExternalTiming";
import StatusChip from "@/components/transfers/StatusChip";
import TransferDone from "@/components/transfers/TransferDone";
import TransferRows from "@/components/transfers/TransferRows";
import { MAX_NICKNAME_LENGTH, TRANSFER_LIMITS } from "@/constants/transfers";
import config from "@/lib/server/config";
import * as server from "@/lib/server/external-transfer/enum";
import type { IExternalTransfer } from "@/lib/server/external-transfer/interface";
import { externalTransferRules } from "@/lib/server/external-transfer/rules";
import { TransferStatus as ServerStatus } from "@/lib/server/transfer/enum";
import { externalContent, failureReasons, returnReasons, transferStatusNames } from "@/resources/external-transfers";
import type { ExternalDetails, ExternalKind, ExternalTransfer, TransferSchedule } from "@/types/transfer";
import { AccountType, MoveKind, ReturnCode, TransferDelay, TransferFailure, TransferKind, TransferStatus } from "@/utils/enum";
import { EXTERNAL_KINDS, linkedName, nextOf, stepsOf, titleOf } from "@/utils/external-transfers";
import { checkDayLeft, checkForm, coverFor, EMPTY_FORM, withDefaults } from "@/utils/transfers";

const { ExternalOut: OUT, ExternalIn: IN } = TransferKind;
const html = (element: ReactElement) => renderToStaticMarkup(element).replace(/<style[^>]*>[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const checking = { id: "c", type: AccountType.Checking, maskedNumber: "••••1234" };
const DETAILS: ExternalDetails = {
  bankName: "Larkmoor Bank", accountName: "Everyday Checking", maskedNumber: "••••4021", businessDate: "2026-12-16", settlesOn: "2026-12-17", returnsOn: "2026-12-18", availableOn: null,
  delay: null, cutoffAt: "2026-12-16T21:00:00.000Z", canCancel: true, onHoldCents: 100_00, returnCode: null, failure: null, steps: [{ status: TransferStatus.Pending, date: "2026-12-16" }], finishedOn: null,
};
const transfer = (kind: ExternalKind, status: TransferStatus, external: Partial<ExternalDetails> = {}): ExternalTransfer => ({
  reference: "REF1", kind, status, amountCents: 100_00, overdraftCents: 0, effectiveDate: "2026-12-16", from: kind === OUT ? checking : null, to: kind === IN ? checking : null, recipientName: null, note: null,
  external: { ...DETAILS, ...(kind === IN && { availableOn: "2026-12-21", onHoldCents: 0 }), ...external },
});

describe("the client's copies match the server's (D50, D51)", () => {
  it("states, reasons, limits and the length of a nickname", () => {
    expect(Object.values(TransferStatus)).toEqual(Object.values(ServerStatus));
    expect(Object.values(ReturnCode)).toEqual(Object.values(server.ReturnCode));
    expect(Object.values(TransferFailure)).toEqual(Object.values(server.TransferFailure));
    expect(Object.values(TransferDelay)).toEqual(Object.values(server.TransferDelay));
    expect(TRANSFER_LIMITS[MoveKind.External]).toEqual(config.transfers.external);
    expect(MAX_NICKNAME_LENGTH).toBe(config.linkedAccounts.maxNicknameLength);
    expect(Object.keys(failureReasons)).toEqual(Object.values(TransferFailure));
  });

  it("a return has the same reason on the page as in the alert and the email", () => {
    for (const kind of EXTERNAL_KINDS) {
      for (const [returnCode, reason] of Object.entries(returnReasons[kind])) {
        const { body } = externalTransferRules.bad(
          { kind, status: "returned", returnCode, amountCents: 1, reference: "R", bankName: "B", otherAccount: { name: "A", maskedNumber: "M" }, history: [{ at: new Date() }] } as unknown as IExternalTransfer,
          "Checking",
        );
        expect(body).toContain(`: ${reason}. `);
      }
    }
    expect(returnReasons[OUT][ReturnCode.NotEnoughMoney]).toBeUndefined();
  });
});

describe("the form for another bank", () => {
  const linked = [{ id: "l1", bankName: "Larkmoor Bank", accountName: "Easy Savings", maskedNumber: "••••4038", nickname: null }, { id: "l2", bankName: "B", accountName: "A", maskedNumber: "M", nickname: "Rent" }];
  const form = (values: object) => checkForm(MoveKind.External, { ...EMPTY_FORM, fromId: "c", linkedId: "l1", amount: "5", ...values });

  it("needs both accounts and an amount up to the limit, to the cent", () => {
    expect(form({})).toEqual({});
    expect(form({ amount: "5000.00" })).toEqual({});
    expect(form({ amount: "5000.01" })).toEqual({ amount: "You can send to other banks up to $5,000.00 at a time." });
    expect(form({ amount: "5000.01", direction: IN })).toEqual({ amount: "You can bring from other banks up to $5,000.00 at a time." });
    expect(form({ linkedId: "", fromId: "" })).toEqual({ fromId: "Choose your account here", linkedId: "Choose your account at the other bank" });
  });

  it("starts with the first linked account, and never keeps one that is gone", () => {
    expect(withDefaults(EMPTY_FORM, [], linked).linkedId).toBe("l1");
    expect(withDefaults({ ...EMPTY_FORM, linkedId: "l2" }, [], linked).linkedId).toBe("l2");
    expect(withDefaults({ ...EMPTY_FORM, linkedId: "gone" }, [], linked).linkedId).toBe("l1");
    expect(withDefaults(EMPTY_FORM, [], []).linkedId).toBe("");
    expect(linked.map(linkedName)).toEqual(["Larkmoor Bank Easy Savings ••••4038", "Rent: B A M"]);
  });

  it("knows what is left today in each direction, and never takes from savings", () => {
    const schedule = { leftTodayCents: { [OUT]: 100, [IN]: 0 } } as TransferSchedule;
    expect(checkDayLeft(100, OUT, schedule)).toBeNull();
    expect(checkDayLeft(101, OUT, schedule)).toBe("You can send to other banks up to $10,000.00 a day. You have $1.00 left today.");
    expect(checkDayLeft(1, IN, schedule)).toBe("You can bring from other banks up to $10,000.00 a day. You have $0.00 left today.");
    const account = { ...checking, status: "open", balanceCents: 5, holdsCents: 0, availableCents: 5, interestRateBps: null, overdraftProtection: true, openedOn: "2026-01-01" } as never;
    expect(coverFor(MoveKind.External, account, 6, [account]).error).toContain("$0.05 available");
  });
});

describe("dates in plain words", () => {
  const starts = externalContent.starts;
  it("says why a transfer starts when it does", () => {
    expect(starts(null, "2026-12-16")).toBe("Submitted before 4:00 PM ET, so it starts today, Wednesday, December 16.");
    expect(starts(TransferDelay.AfterCutoff, "2026-12-17")).toBe("Submitted after 4:00 PM ET, so it starts on Thursday, December 17.");
    expect(starts(TransferDelay.NotBusinessDay, "2026-12-21")).toBe("Today isn't a business day, so it starts on Monday, December 21.");
  });

  it("says when the money leaves, arrives or can be used", () => {
    const out = html(createElement(ExternalTiming, { direction: OUT, dates: DETAILS }));
    expect(out).toContain("it reaches the other bank on Thursday, December 17");
    expect(html(createElement(ExternalTiming, { direction: IN, dates: transfer(IN, TransferStatus.Pending).external }))).toContain("You can use it from Monday, December 21.");
  });

  it("the result page shows the server's dates, and says when they changed since the review", () => {
    const show = (kind: ExternalKind, reviewedBusinessDate: string) =>
      html(createElement(TransferDone, { heading: "", transfer: transfer(kind, TransferStatus.Pending), reviewedOverdraftCents: 0, reviewedBusinessDate }));
    const out = show(OUT, "2026-12-16");
    for (const text of ["From Checking ••••1234", "To Larkmoor Bank Everyday Checking ••••4021", "Leaves your account Dec 16, 2026", "Reaches the other bank Dec 17, 2026", "The amount is on hold until it leaves"]) expect(out).toContain(text);
    expect(out).not.toContain(externalContent.datesChanged);
    const incoming = show(IN, "2026-12-15");
    for (const text of ["From Larkmoor Bank", "To Checking ••••1234", "Ready to use Dec 21, 2026", externalContent.datesChanged]) expect(incoming).toContain(text);
  });
});

describe("one transfer's steps", () => {
  const steps = (...dates: [TransferStatus, string][]) => dates.map(([status, date]) => ({ status, date }));
  const { Pending, Processing, Posted, Returned, Cancelled, Failed } = TransferStatus;

  it("what happens next, for each state that isn't the last", () => {
    expect(nextOf(transfer(OUT, Pending), "2026-12-16")).toEqual(["The amount is on hold and leaves your account on Wednesday, December 16.", "You can cancel it until Wednesday, December 16, 4:00 PM ET."]);
    expect(nextOf(transfer(OUT, Pending, { canCancel: false }), "2026-12-16")).toEqual(["It is about to start and can't be cancelled any more."]);
    expect(nextOf(transfer(OUT, Processing), "2026-12-16")).toEqual(["It reaches the other bank on Thursday, December 17."]);
    expect(nextOf(transfer(OUT, Posted), "2026-12-17")).toEqual(["If the other bank can't take the money, it comes back on Friday, December 18."]);
    expect(nextOf(transfer(IN, Posted), "2026-12-17")[0]).toContain("You can use it on Monday, December 21, unless");
    for (const status of [Returned, Cancelled, Failed, Posted]) expect(nextOf(transfer(OUT, status, { finishedOn: "2026-12-18" }), "2026-12-18")).toEqual([]);
  });

  it("never promises a day that has passed", () => {
    expect(nextOf(transfer(OUT, Processing), "2026-12-18")).toEqual(["It reaches the other bank when transfers are processed next."]);
  });

  it("the steps so far, with a last one when it can't come back", () => {
    const posted = transfer(OUT, Posted, { steps: steps([Pending, "2026-12-16"], [Processing, "2026-12-16"], [Posted, "2026-12-17"]), finishedOn: "2026-12-18" });
    expect(stepsOf(posted).map(({ key, date }) => [key, date])).toEqual([["pending", "2026-12-16"], ["processing", "2026-12-16"], ["posted", "2026-12-17"], ["finished", "2026-12-18"]]);
    const returned = transfer(IN, Returned, { steps: steps([Pending, "2026-12-16"], [Returned, "2026-12-18"]), finishedOn: "2026-12-18" });
    expect(stepsOf(returned).at(-1)!.text).toBe("Returned. The amount on hold was taken back out of your account.");
  });

  it("every state is a word, and a row explains the hold", () => {
    for (const status of Object.values(TransferStatus)) expect(html(createElement(StatusChip, { status }))).toContain(transferStatusNames[status]);
    const rows = html(createElement(TransferRows, { label: "x", transfers: [transfer(OUT, Pending), transfer(IN, Pending), transfer(IN, Processing, { onHoldCents: 100_00 })] }));
    expect(rows.match(/\$100\.00 on hold/g)).toHaveLength(2);
    expect(rows).toContain("$100.00 not added yet");
    expect(titleOf(transfer(IN, Pending))).toBe("From Larkmoor Bank Everyday Checking ••••4021");
  });
});
