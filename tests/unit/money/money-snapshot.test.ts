import { describe, expect, it } from "vitest";
import { sameMoney, snapshotOf, summary } from "../../../scripts/money-snapshot";

// One member with $10,000.00 in checking and $20,000.00 in savings, and the
// internal account the other side of the ledger is on.
const rows = [
  { id: "a", isMember: true, balanceCents: 10_000_00, holdsCents: 0, version: 1 },
  { id: "b", isMember: true, balanceCents: 20_000_00, holdsCents: 0, version: 1 },
  { id: "c", isMember: false, balanceCents: 30_000_00, holdsCents: 0, version: 2 },
];
const counts = { journals: 2, ledgerEntries: 4, accounts: 3, holds: 0, transfers: 0, transferUsage: 0, linkedAccounts: 0, payees: 0, schedules: 0, scheduleDates: 0, jobRuns: 0, cards: 1, interestAccruals: 0, interestPostings: 0, feeDecisions: 0 };
const take = (accounts = rows) => snapshotOf({ database: "x", counts, contentHash: "0".repeat(64), latestJournalId: null, accounts });

describe("money:snapshot", () => {
  it("prints what the members have, named, and not both sides of the ledger together", () => {
    const line = summary(take());
    expect(line).toContain("members' accounts hold $30,000.00 in all");
    expect(line).not.toMatch(/60,?000/);
  });

  it("counts payees, schedules and their dates (Phase 4B)", () => {
    expect(summary(take())).toContain("0 payees, 0 schedules, 0 schedule dates");
  });

  it("counts cards, interest accruals and postings, and fee decisions (Phase 5A)", () => {
    expect(summary(take())).toContain("1 cards, 0 interest accruals, 0 interest postings, 0 fee decisions");
  });

  it("still differs when any account differs, also an internal one", () => {
    expect(sameMoney(take(), take())).toBe(true);
    for (const field of ["balanceCents", "holdsCents", "version"] as const) {
      for (const at of rows.keys()) expect(sameMoney(take(), take(rows.map((row, i) => (i === at ? { ...row, [field]: row[field] + 1 } : row))))).toBe(false);
    }
  });
});
