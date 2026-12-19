import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { certificateRules } from "@/lib/server/certificate/rules";

describe("certificate rules (D60-D62)", () => {
  it("every rate in the table shows the APY that Regulation DD's formula gives for monthly compounding", () => {
    for (const { rateBps, apyBps } of config.certificates.rates) expect(certificateRules.apyBpsOf(rateBps)).toBe(apyBps);
    // 100 × ((1 + 0.035 ÷ 12)^12 − 1) = 3.5567%, rounded to 3.56%.
    expect(((1 + 0.035 / 12) ** 12 - 1) * 100).toBeCloseTo(3.5567, 4);
    expect(certificateRules.rateOn("2027-06-01")).toEqual({ rateBps: 350, apyBps: 356 });
  });

  it.each([
    ["2027-01-31", "2028-01-31"],
    ["2028-02-29", "2029-02-28"],
    ["2027-12-31", "2028-12-31"],
    ["2027-03-31", "2028-03-31"],
    ["2028-03-31", "2029-03-31"],
    ["2027-05-31", "2028-05-31"],
    ["2027-02-28", "2028-02-28"],
    ["2028-01-01", "2029-01-01"],
    ["2027-07-04", "2028-07-04"],
  ])("opened %s matures %s", (opened, matures) => {
    expect(certificateRules.maturityOf(opened)).toBe(matures);
  });

  it("a month with fewer days takes its last day; renewals count from the maturity date", () => {
    expect(certificateRules.maturityOf("2027-01-31", 1)).toBe("2027-02-28");
    expect(certificateRules.maturityOf("2027-08-31", 1)).toBe("2027-09-30");
    expect(certificateRules.maturityOf(certificateRules.maturityOf("2027-02-28"))).toBe("2029-02-28");
  });

  it("the penalty: 90 days at the locked rate on the starting balance, rounded down", () => {
    expect(certificateRules.penaltyCents(1_000_000, 350)).toBe(8_630);
    expect(certificateRules.penaltyCents(50_000, 350)).toBe(431);
    expect(certificateRules.penaltyCents(2_500_000, 350)).toBe(21_575);
    // Never more than is there.
    const certificate = { graceEndsOn: null, startingBalanceCents: 1_000_000, rateBps: 350 } as never;
    expect(certificateRules.penaltyToday(certificate, "2027-06-10", 5_000)).toBe(5_000);
  });

  it("the grace period: the first 10 calendar days of a renewed term, both ends included", () => {
    expect(certificateRules.graceEndOf("2028-01-31")).toBe("2028-02-09");
    const renewed = { graceEndsOn: "2028-02-09", startingBalanceCents: 1_000_000, rateBps: 350 } as never;
    expect([certificateRules.isInGrace(renewed, "2028-01-31"), certificateRules.isInGrace(renewed, "2028-02-09"), certificateRules.isInGrace(renewed, "2028-02-10")]).toEqual([true, true, false]);
    expect(certificateRules.penaltyToday(renewed, "2028-02-09", 1_000_000)).toBe(0);
    expect(certificateRules.isInGrace({ graceEndsOn: null }, "2027-01-31")).toBe(false);
  });

  it("the notice 30 days before; the choice changes until the day before; days left", () => {
    expect(certificateRules.noticeOn("2028-01-31")).toBe("2028-01-01");
    expect(certificateRules.noticeOn("2028-03-31")).toBe("2028-03-01");
    expect(certificateRules.canChangeChoice({ maturesOn: "2028-01-31" }, "2028-01-30")).toBe(true);
    expect(certificateRules.canChangeChoice({ maturesOn: "2028-01-31" }, "2028-01-31")).toBe(false);
    expect(certificateRules.daysLeft("2028-01-31", "2027-01-31")).toBe(365);
    expect(certificateRules.daysLeft("2029-01-31", "2028-01-31")).toBe(366);
    expect(certificateRules.daysLeft("2028-01-31", "2028-02-01")).toBe(0);
  });
});
