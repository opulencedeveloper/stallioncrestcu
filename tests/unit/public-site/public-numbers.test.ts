import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountType } from "@/lib/server/account/enum";
import config from "@/lib/server/config";
import { factsOn } from "@/lib/server/public-site/facts";
import { formatCents, formatRate } from "@/utils/money";

// MEM-011 / D85: every rate, fee, limit and term on the public pages is
// read from config on the server, never typed.

const TODAY = "2027-01-20";
const facts = factsOn(TODAY);
const minutes = (ms: number) => ms / 60_000;

describe("public numbers equal config", () => {
  it("savings and certificate rates are the ones that apply on the day", () => {
    expect(facts.savings).toEqual({ rate: formatRate(config.interest.savingsRates.at(-1)!.rateBps), apy: formatRate(config.interest.savingsRates.at(-1)!.apyBps) });
    expect(facts.certificate.rate).toBe(formatRate(config.certificates.rates.at(-1)!.rateBps));
    expect(facts.certificate.apy).toBe(formatRate(config.certificates.rates.at(-1)!.apyBps));
  });

  it("a rate that changes on a date shows from that date, not before", () => {
    const savingsRates = [...config.interest.savingsRates, { from: "2027-02-01", rateBps: 275, apyBps: 279 }];
    const certificateRates = [...config.certificates.rates, { from: "2027-02-01", rateBps: 410, apyBps: 418 }];
    vi.spyOn(config.interest, "savingsRates", "get").mockReturnValue(savingsRates);
    vi.spyOn(config.certificates, "rates", "get").mockReturnValue(certificateRates);
    expect(factsOn("2027-01-31").savings.rate).toBe(formatRate(config.interest.savingsRates[0].rateBps));
    expect(factsOn("2027-02-01").savings).toEqual({ rate: "2.75%", apy: "2.79%" });
    expect(factsOn("2027-02-01").certificate).toMatchObject({ rate: "4.10%", apy: "4.18%" });
  });

  it("certificate terms, fees, opening deposits and limits", () => {
    const c = config.certificates;
    expect(facts.certificate).toMatchObject({
      termMonths: c.termMonths,
      term: `${c.termMonths} months`,
      min: formatCents(c.minOpenCents),
      max: formatCents(c.maxOpenCents),
      maxOpen: c.maxOpen,
      penalty: `${c.penaltyDays} days`,
      grace: `${c.graceDays} days`,
      notice: `${c.noticeDays} days`,
    });
    expect(facts.checking).toEqual({ fee: formatCents(config.fees.monthlyCents), waiverAverage: formatCents(config.fees.minimumAverageCents) });
    expect(facts.opening).toEqual({
      checking: formatCents(config.accounts.openingDeposits.member[AccountType.Checking]),
      savings: formatCents(config.accounts.openingDeposits.member[AccountType.Savings]),
    });
    const t = config.transfers;
    expect(facts.limits).toEqual({
      ownTransfer: formatCents(t.internal.perTransferCents),
      memberPerTransfer: formatCents(t.p2p.perTransferCents),
      memberPerDay: formatCents(t.p2p.perDayCents),
      newRecipient: formatCents(t.p2p.newRecipientCents),
      newRecipientHours: `${minutes(t.p2p.newRecipientMs) / 60} hours`,
      externalPerTransfer: formatCents(t.external.perTransferCents),
      externalPerDay: formatCents(t.external.perDayCents),
      billPayPerTransfer: formatCents(t.billPay.perTransferCents),
      billPayPerDay: formatCents(t.billPay.perDayCents),
    });
    expect(facts.checkDeposit).toEqual({
      perCheck: formatCents(config.checkDeposits.perCheckCents),
      perDay: formatCents(config.checkDeposits.perDayCents),
      firstRelease: formatCents(config.checkDeposits.firstReleaseCents),
      maxImageMb: `${config.checkDeposits.maxImageBytes / (1024 * 1024)} MB`,
    });
    expect(facts.disputeDays).toBe(`${config.disputes.windowDays} days`);
  });

  it("sign-in numbers", () => {
    expect(facts.signIn).toEqual({
      codeDigits: config.otp.length,
      codeMinutes: `${config.otp.expiresInSeconds / 60} minutes`,
      resendSeconds: `${config.otp.resendCooldownSeconds} seconds`,
      resetMinutes: `${config.passwordReset.expiresInSeconds / 60} minutes`,
      lockAfter: `${config.lockout.maxFailures} failed attempts`,
      lockWithinMinutes: `${minutes(config.lockout.windowMs)} minutes`,
      lockMinutes: `${minutes(config.lockout.lockMs)} minutes`,
      recoveryCodes: config.mfa.recoveryCodes.count,
      idleMinutes: `${minutes(config.session.member.idleTimeoutMs)} minutes`,
      maxHours: `${minutes(config.session.member.absoluteLifetimeMs) / 60} hours`,
    });
  });
});

describe("no number is typed in the public copy", () => {
  // Digits that are not a rate, fee, limit or term, each with its reason.
  const allowed = [
    "1st", // the day of the month interest is paid and the fee is charged: a rule, not a setting
    "argon2", // the name of the password hash
    "555-0100 to 555-0199", // the fictional phone range, as the sign-up form's own help text says it
  ];
  const copyFiles = ["src/resources/landing.ts", "src/resources/public-site.ts"];

  it.each(copyFiles)("%s types no number outside ${facts...}", (file) => {
    let text = fs.readFileSync(path.resolve(file), "utf8");
    text = text.replace(/\$\{[^}]*\}/g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const words of allowed) text = text.split(words).join("");
    expect(text.match(/[^\n]{0,30}\d[^\n]{0,20}/g) ?? []).toEqual([]);
  });

  it("every public page reads its numbers through publicFacts on the server", () => {
    const pages = ["page.tsx", "accounts-and-rates/page.tsx", "features/page.tsx", "security-center/page.tsx", "help/page.tsx"];
    for (const page of pages) {
      const text = fs.readFileSync(path.resolve("src/app/(landing)", page), "utf8");
      expect(text, page).toMatch(/await publicFacts\(\)/);
    }
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
