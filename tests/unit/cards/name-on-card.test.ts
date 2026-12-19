import { describe, expect, it } from "vitest";
import { cardRules } from "@/lib/server/card/rules";

// D56: the name on the card, at most 26 characters (config.cards.maxNameLength).
// Found on the production build (Phase 5A): a long name was cut in the
// middle, "MAXIMILIANA-JOSEPHINE VAN ", losing most of the last name and
// leaving a space. Shortened by whole words instead, keeping the last name.
describe("the name on the card (CARD-001)", () => {
  const name = (first: string, last: string) => cardRules.nameOnCard(first, last, 26);

  it("is the full name in capitals when it fits", () => {
    expect(name("Jordan", "Sample")).toBe("JORDAN SAMPLE");
    expect(name("  Ana ", " Li ")).toBe("ANA LI");
    expect(name("Abcdefghijkl", "Mnopqrstuvwxy")).toHaveLength(26);
  });

  it("then the first initial and the last name", () => {
    expect(name("Maximiliana-Josephine", "Westhuizen-Okonkwo")).toBe("M WESTHUIZEN-OKONKWO");
  });

  it("then the last name alone, then its whole words", () => {
    expect(name("Maximiliana-Josephine", "Van der Westhuizen-Okonkwo")).toBe("VAN DER WESTHUIZEN-OKONKWO");
    expect(name("Ana", "Van der Westhuizen-Okonkwo Smith")).toBe("VAN DER WESTHUIZEN-OKONKWO");
  });

  it("cuts a single word only when it alone is too long, and never ends in a space", () => {
    expect(name("Ana", "Abcdefghijklmnopqrstuvwxyzabc")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    for (const [first, last] of [["Maximiliana-Josephine", "Van der Westhuizen-Okonkwo"], ["A", "B C D E F G H I J K L M N O P"], ["Q", "R"]]) {
      const shown = name(first, last);
      expect(shown.length, shown).toBeLessThanOrEqual(26);
      expect(shown, shown).toBe(shown.trim());
      expect(shown, shown).not.toMatch(/\s{2}/);
    }
  });
});
