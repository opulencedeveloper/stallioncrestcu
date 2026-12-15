import { afterEach, describe, expect, it, vi } from "vitest";
import { LedgerErrorCode } from "@/lib/server/ledger/enum";
import { statementService } from "@/lib/server/statement/service";
import { transactionService } from "@/lib/server/transaction/service";
import { accountsOf, openAccounts, transfer } from "../../support/ledger";

const at = (moment: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(moment));
};
afterEach(() => void vi.useRealTimers());

describe("effective dates are New York calendar dates (D36)", () => {
  it("23:30 and 00:30 in New York fall on two dates, and at a month end on two statements", async () => {
    at("2027-01-31T12:00:00-05:00");
    const { memberId, checking, savings } = await openAccounts();
    at("2027-01-31T23:30:00-05:00"); // already February in UTC
    await transfer(checking.id, savings.id, 100, { memo: "late" });
    at("2027-02-01T00:30:00-05:00");
    await transfer(checking.id, savings.id, 200, { memo: "early" });
    const account = (await accountsOf(memberId)).checking;
    const rows = await transactionService.find(account, {});
    expect(rows.map((r) => [r.dto.memo, r.dto.effectiveDate])).toEqual([["early", "2027-02-01"], ["late", "2027-01-31"], ["Opening deposit", "2027-01-31"]]);
    expect(await statementService.list(account)).toMatchObject([{ period: "2027-01", endDate: "2027-01-31", debitsCents: 100, closingBalanceCents: 499900 }]);

    at("2027-02-28T23:59:59-05:00"); // the month isn't over in New York
    expect((await statementService.list(account)).map((s) => s.period)).toEqual(["2027-01"]);
    at("2027-03-01T00:00:00-05:00");
    expect((await statementService.list(account)).map((s) => [s.period, s.closingBalanceCents])).toEqual([["2027-01", 499900], ["2027-02", 499700]]);
  });

  it.each([
    // Clocks go forward 2027-03-14 at 2:00 and back 2027-11-07 at 2:00.
    ["spring", "2027-03-13T23:30:00-05:00", "2027-03-14T00:30:00-05:00", "2027-03-14T23:30:00-04:00", "2027-03-15T00:30:00-04:00"],
    ["autumn", "2027-11-06T23:30:00-04:00", "2027-11-07T00:30:00-04:00", "2027-11-07T23:30:00-05:00", "2027-11-08T00:30:00-05:00"],
  ])("both sides of the %s clock change", async (_season, ...moments) => {
    at(moments[0]);
    const { memberId, checking, savings } = await openAccounts();
    for (const moment of moments) {
      at(moment);
      await transfer(checking.id, savings.id, 1);
    }
    const rows = await transactionService.find((await accountsOf(memberId)).checking, {}, { oldestFirst: true });
    expect(rows.slice(1).map((r) => r.dto.effectiveDate)).toEqual(moments.map((moment) => moment.slice(0, 10)));
  });

  it("a leap day has its own date and belongs to February", async () => {
    at("2028-02-29T23:30:00-05:00");
    const { memberId } = await openAccounts();
    at("2028-03-01T00:30:00-05:00");
    const account = (await accountsOf(memberId)).checking;
    expect(await statementService.list(account)).toMatchObject([{ period: "2028-02", startDate: "2028-02-01", endDate: "2028-02-29", closingBalanceCents: 500000 }]);
  });

  it("refuses a date before the account's latest one, in the future, or that doesn't exist", async () => {
    at("2027-05-20T12:00:00-04:00");
    const { checking, savings } = await openAccounts(undefined, "2027-05-01");
    await transfer(checking.id, savings.id, 100, { effectiveDate: "2027-05-10" });
    await transfer(checking.id, savings.id, 100, { effectiveDate: "2027-05-10" });
    for (const effectiveDate of ["2027-05-09", "2027-05-21", "2027-02-29", "2027-5-11", "yesterday", "2027-05-11T00:00:00Z"]) {
      await expect(transfer(checking.id, savings.id, 100, { effectiveDate }), effectiveDate).rejects.toMatchObject({ code: LedgerErrorCode.InvalidDate });
    }
    await transfer(checking.id, savings.id, 100);
  });
});
