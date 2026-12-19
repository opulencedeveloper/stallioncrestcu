import { PinProblem } from "./enum";

// The PIN rules (D56). Pure, so every pattern is tested by itself.
class CardRules {
  // Null when the PIN can be used. Never logs or returns the PIN.
  public pinProblem(pin: string, pinAgain: string, last4: string): PinProblem | null {
    if (!/^\d{4}$/.test(pin)) return PinProblem.NotFourDigits;
    if (pin !== pinAgain) return PinProblem.Mismatch;
    const digits = [...pin].map(Number);
    if (digits.every((digit) => digit === digits[0])) return PinProblem.AllSame;
    if (this.isStraight(digits, 1) || this.isStraight(digits, 9)) return PinProblem.Straight;
    if (pin === last4) return PinProblem.LastFour;
    return null;
  }

  // Each digit one up (or down) from the one before, also past 9 or 0:
  // 1234, 9876, 8901, 2109.
  private isStraight(digits: number[], step: 1 | 9) {
    return digits.every((digit, index) => index === 0 || digit === (digits[index - 1] + step) % 10);
  }

  // The name on the card, in capitals, at most `max` characters, shortened
  // by whole words: the full name, then the first initial and the last
  // name, then the last name, then as many of its words as fit. A word is
  // cut only when it alone is too long.
  public nameOnCard(firstName: string, lastName: string, max: number): string {
    const clean = (text: string) => text.trim().replace(/\s+/g, " ").toUpperCase();
    const [first, last] = [clean(firstName), clean(lastName)];
    const choices = [`${first} ${last}`.trim(), `${first.slice(0, 1)} ${last}`.trim(), last];
    const fits = choices.find((choice) => choice && choice.length <= max);
    if (fits) return fits;
    let shown = "";
    for (const word of last.split(" ")) {
      if (`${shown} ${word}`.trim().length > max) break;
      shown = `${shown} ${word}`.trim();
    }
    return shown || last.slice(0, max);
  }

  // "Expires 12/30"
  public expiry(month: number, year: number) {
    return `${String(month).padStart(2, "0")}/${String(year % 100).padStart(2, "0")}`;
  }
}

export const cardRules = new CardRules();
