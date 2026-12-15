import { describe, expect, it } from "vitest";
import { formatDate, formatMonth } from "@/utils/date";
import { maskEmail } from "@/utils/form";
import { centsToInput, formatRate } from "@/utils/money";
import { filterQuery, formToQuery, queryToForm } from "@/utils/transaction-filters";

describe("account page helpers", () => {
  it("shows calendar dates as they are, in any time zone", () => {
    const real = process.env.TZ;
    for (const zone of ["America/New_York", "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      process.env.TZ = zone;
      expect([formatDate("2026-03-08"), formatDate("2028-02-29"), formatDate("2026-12-31"), formatMonth("2026-11")]).toEqual(["Mar 8, 2026", "Feb 29, 2028", "Dec 31, 2026", "November 2026"]);
    }
    if (real === undefined) delete process.env.TZ;
    else process.env.TZ = real;
  });

  it("formats rates and typed amounts from whole numbers", () => {
    expect([formatRate(200), formatRate(5), formatRate(0), formatRate(1234)]).toEqual(["2.00%", "0.05%", "0.00%", "12.34%"]);
    expect(() => formatRate(1.5)).toThrow(RangeError);
    expect([centsToInput(123450), centsToInput(5)]).toEqual(["1234.50", "0.05"]);
  });

  it("masks an email", () => {
    expect(maskEmail("jordan@example.com")).toBe("j•••@example.com");
    expect(maskEmail("a@example.com")).toBe("a•••@example.com");
  });
});

describe("transaction filters in the address", () => {
  it("go to the form and back unchanged", () => {
    const query = "search=caf%C3%A9+%26+co&type=internal_transfer&direction=debit&from=2026-03-01&to=2026-03-31&minCents=1250&maxCents=9999999999";
    expect(queryToForm(query)).toEqual({ search: "café & co", type: "internal_transfer", direction: "debit", from: "2026-03-01", to: "2026-03-31", min: "12.50", max: "99999999.99" });
    expect(formToQuery(queryToForm(query))).toBe(query);
  });

  it("leave everything else and empty values out", () => {
    expect(filterQuery("?utm=1&search=&direction=credit&exportFailed=1")).toBe("direction=credit");
    expect(formToQuery({ search: "  ", type: "", direction: "", from: "", to: "", min: "", max: " " })).toBe("");
  });

  it("keep a broken amount as it was, for the API to refuse", () => {
    expect(queryToForm("minCents=lots").min).toBe("lots");
  });
});
