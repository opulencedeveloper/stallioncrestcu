import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { checkDepositRules } from "@/lib/server/check-deposit/rules";
import config from "@/lib/server/config";
import { LinkedAccountType as ServerType } from "@/lib/server/linked-account/enum";
import { NUMBER_SHAPE, CHOOSE_TYPE, ROUTING_DIGITS, ROUTING_UNKNOWN } from "@/lib/server/linked-account/validator";
import { linkedAccountsContent } from "@/resources/external-transfers";
import { LinkValues } from "@/types/transfer";
import { LinkedAccountType } from "@/utils/enum";
import { bankOf, linkErrors } from "@/utils/external-transfers";
import { linkedAccountDigits, routingDigits } from "@/utils/linked-account-number";

const { banks } = config.linkedAccounts;
const t = linkedAccountsContent.errors;

describe("the invented banks (D100)", () => {
  it.each(banks.map(({ name, routingNumber }) => [name, routingNumber]))("%s: %s can't be a real bank's", (_, routingNumber) => {
    expect(routingNumber).toMatch(/^\d{9}$/);
    // Worked out here, not by the app: ABA's ranges and check digit.
    const prefix = Number(routingNumber.slice(0, 2));
    expect((prefix >= 0 && prefix <= 12) || (prefix >= 21 && prefix <= 32) || (prefix >= 61 && prefix <= 72) || prefix === 80).toBe(false);
    const d = [...routingNumber].map(Number);
    expect((3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + d[2] + d[5] + d[8]) % 10).not.toBe(0);
    expect(checkDepositRules.isFake(routingNumber)).toBe(true);
    expect(routingNumber).not.toBe("990000001");
  });

  it("are five, each with a number of its own, and none is ours", () => {
    expect(banks).toHaveLength(5);
    expect(new Set(banks.map(({ routingNumber }) => routingNumber)).size).toBe(5);
    expect(banks.map(({ routingNumber }) => routingNumber)).not.toContain(config.demo.routingNumber);
  });

  it("README.md lists each with its routing number", () => {
    const readme = fs.readFileSync("README.md", "utf8");
    for (const { name, routingNumber } of banks) expect(readme).toMatch(new RegExp(`${name}[^\\n]*${routingNumber}`));
  });
});

describe("the numbers", () => {
  it.each([
    ["990012344021", "990012344021"],
    ["9900 1234 4021", "990012344021"],
    ["9900-1234-4021", "990012344021"],
    ["99001234402", null],
    ["9900123440211", null],
    ["890012344021", null],
    ["99001234402x", null],
    ["٩٩٠٠١٢٣٤٤٠٢١", null],
    ["", null],
  ])("account number %j", (text, digits) => expect(linkedAccountDigits(text)).toBe(digits));

  it.each([["960000003", "960000003"], [" 960 000 003", "960000003"], ["96000000", null], ["9600000031", null], ["", null]])("routing number %j", (text, digits) => expect(routingDigits(text)).toBe(digits));
});

describe("the form", () => {
  const good: LinkValues = { routingNumber: "960000003", type: LinkedAccountType.Checking, accountNumber: "990012344021", accountNumberAgain: "990012344021", nickname: "" };
  const list = banks.map((bank) => ({ ...bank }));

  it("says what the API says, word for word", () => {
    expect(LinkedAccountType).toEqual(ServerType);
    expect([t.routingDigits, t.routingUnknown, t.accountNumber, t.type]).toEqual([ROUTING_DIGITS, ROUTING_UNKNOWN, NUMBER_SHAPE, CHOOSE_TYPE]);
  });

  it("finds the bank of a typed routing number", () => {
    expect(bankOf(list, "950000004")?.name).toBe("Tarnwick Bank");
    expect(bankOf(list, "95000000")).toBeNull();
    expect(bankOf(list, "990000001")).toBeNull();
  });

  it("checks each field before the review", () => {
    expect(linkErrors(good, list)).toEqual({});
    expect(linkErrors({ routingNumber: "", type: "", accountNumber: "", accountNumberAgain: "", nickname: "" }, list)).toEqual({ routingNumber: t.routingDigits, type: t.type, accountNumber: t.accountNumber });
    expect(linkErrors({ ...good, routingNumber: "990000001" }, list)).toEqual({ routingNumber: t.routingUnknown });
    expect(linkErrors({ ...good, accountNumberAgain: "990012344022" }, list)).toEqual({ accountNumberAgain: t.again });
    expect(linkErrors({ ...good, accountNumberAgain: "9900 1234 4021" }, list)).toEqual({});
  });
});
