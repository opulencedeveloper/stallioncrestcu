import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CheckDrawing from "@/components/check-deposits/CheckDrawing";
import CheckText from "@/components/check-deposits/CheckText";
import { siteNotice } from "@/resources/layout";
import { DrawnCheck } from "@/types/check-deposit";
import { CheckSide } from "@/utils/enum";
import { BANNED_UI_WORDS } from "../../support/banned-words";

const check: DrawnCheck = {
  id: "k7m2p9q4r8s3t6v5",
  payee: "Avery O'Brien-Example",
  amountCents: 4_321_15,
  number: "4417",
  writtenOn: "2027-03-08",
  bankName: "Osterfell Bank",
  routingNumber: "970000002",
  payer: "Thornquell Supply Co.",
  accountNumber: "0123456789",
  backNumber: "77003311",
};
const decode = (text: string) => text.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const draw = (side: CheckSide, of = check) => renderToStaticMarkup(createElement(CheckDrawing, { check: of, side, label: side }));
const textsOf = (markup: string) => [...markup.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, text]) => decode(text));

// D101: the page draws exactly what the record says.
describe("the drawn check", () => {
  it("the front shows every value of the record, each in its place, and nothing else that varies", () => {
    expect(textsOf(draw(CheckSide.Front))).toEqual([
      "Thornquell Supply Co.", "Accounts payable", "No. 4417", "Date", "03/08/2027", "PAY TO THE", "ORDER OF", "Avery O'Brien-Example", "$4,321.15",
      "Four thousand three hundred twenty-one and 15/100", "DOLLARS", "Osterfell Bank", "MEMO", "For mobile deposit", "AUTHORIZED SIGNATURE", ": 970000002 :   0123456789 ;   4417", siteNotice,
    ]);
  });

  it("the back shows the payee, the endorsement and its own number", () => {
    expect(textsOf(draw(CheckSide.Back))).toEqual(["ENDORSE HERE", "Avery O'Brien-Example", "For mobile deposit only at Stallion Crest", "DO NOT WRITE, STAMP OR SIGN BELOW THIS LINE", "Check no. 77003311", siteNotice]);
  });

  it("changes with each value of the record", () => {
    const [front, back] = [draw(CheckSide.Front), draw(CheckSide.Back)];
    const changes: [Partial<DrawnCheck>, boolean, boolean][] = [
      [{ payee: "Riley Example" }, true, true], [{ amountCents: 1 }, true, false], [{ number: "1001" }, true, false], [{ writtenOn: "2027-03-09" }, true, false], [{ bankName: "Larkmoor Bank" }, true, false],
      [{ routingNumber: "960000003" }, true, false], [{ payer: "Someone" }, true, false], [{ accountNumber: "9999999999" }, true, false], [{ backNumber: "10000000" }, false, true],
    ];
    for (const [change, onFront, onBack] of changes) {
      expect([draw(CheckSide.Front, { ...check, ...change }) !== front, draw(CheckSide.Back, { ...check, ...change }) !== back], Object.keys(change)[0]).toEqual([onFront, onBack]);
    }
  });

  it("a long name is squeezed into its line, never cut", () => {
    const markup = draw(CheckSide.Front, { ...check, payee: `${"Wilhelmina ".repeat(5)}Example`.slice(0, 101) });
    expect(markup).toContain('textLength="720"');
    expect(markup).toContain("Wilhelmina Wilhelmina");
  });

  it("the text version says every value, for screen readers", () => {
    const markup = decode(renderToStaticMarkup(createElement(CheckText, { check })));
    for (const value of ["Thornquell Supply Co.", "Avery O'Brien-Example", "$4,321.15", "Four thousand three hundred twenty-one and 15/100", "4417", "Mar 8, 2027", "Osterfell Bank", "970000002", "0123456789", "77003311", siteNotice]) expect(markup).toContain(value);
  });

  it("is SVG in the page with a name: no image, no address, no banned word, no watermark", () => {
    for (const side of Object.values(CheckSide)) {
      const markup = draw(side);
      expect(markup).toMatch(new RegExp(`^<svg role="img" aria-label="${side}"`));
      expect(markup).not.toMatch(/<image|href|url\(|data:|watermark|VOID/i);
      expect(textsOf(markup).filter((text) => text !== siteNotice && BANNED_UI_WORDS.test(text))).toEqual([]);
    }
    expect(fs.existsSync("public/check-front.png")).toBe(false);
  });
});
