import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { checkDepositRules } from "@/lib/server/check-deposit/rules";
import config from "@/lib/server/config";
import { LinkedAccountType as ServerType } from "@/lib/server/linked-account/enum";
import { BANK_NAME, NUMBER_SHAPE, CHOOSE_TYPE, ROUTING_DIGITS } from "@/lib/server/linked-account/validator";
import { linkedAccountsContent } from "@/resources/external-transfers";
import { LinkValues } from "@/types/transfer";
import { LinkedAccountType } from "@/utils/enum";
import { linkErrors } from "@/utils/external-transfers";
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

// Any US bank, typed by the member (owner, 2026-12-25).
describe("the numbers", () => {
  it.each([
    ["990012344021", "990012344021"],
    ["9900 1234 4021", "990012344021"],
    ["9900-1234-4021", "990012344021"],
    ["890012344021", "890012344021"],
    ["1234", "1234"],
    ["12345678901234567", "12345678901234567"],
    ["123", null],
    ["123456789012345678", null],
    ["99001234402x", null],
    ["٩٩٠٠١٢٣٤٤٠٢١", null],
    ["", null],
  ])("account number %j", (text, digits) => expect(linkedAccountDigits(text)).toBe(digits));

  it.each([["960000003", "960000003"], [" 960 000 003", "960000003"], ["96000000", null], ["9600000031", null], ["", null]])("routing number %j", (text, digits) => expect(routingDigits(text)).toBe(digits));
});

describe("the form", () => {
  const good: LinkValues = { bankName: "Larkmoor Bank", routingNumber: "960000003", type: LinkedAccountType.Checking, accountNumber: "990012344021", accountNumberAgain: "990012344021", nickname: "" };

  it("says what the API says, word for word", () => {
    expect(LinkedAccountType).toEqual(ServerType);
    expect([t.bankName, t.routingDigits, t.accountNumber, t.type]).toEqual([BANK_NAME, ROUTING_DIGITS, NUMBER_SHAPE, CHOOSE_TYPE]);
  });

  it("checks each field before the review", () => {
    expect(linkErrors(good)).toEqual({});
    expect(linkErrors({ bankName: " ", routingNumber: "", type: "", accountNumber: "", accountNumberAgain: "", nickname: "" })).toEqual({ bankName: t.bankName, routingNumber: t.routingDigits, type: t.type, accountNumber: t.accountNumber });
    // Any 9 digits: the bank is the one the member names.
    expect(linkErrors({ ...good, bankName: "Any Bank", routingNumber: "990000001" })).toEqual({});
    expect(linkErrors({ ...good, accountNumberAgain: "990012344022" })).toEqual({ accountNumberAgain: t.again });
    expect(linkErrors({ ...good, accountNumberAgain: "9900 1234 4021" })).toEqual({});
  });
});
