import "server-only";
import { formatCents, formatRate } from "@/utils/money";
import { AccountType } from "../account/enum";
import { certificateRules } from "../certificate/rules";
import config from "../config";
import { interestRules } from "../interest/rules";
import { calendarDate } from "../utils/calendar-date";
import { connectDB } from "../utils/db";
import { logger } from "../utils/logger";
import { IPublicFacts } from "./interface";

const MINUTE_MS = 60_000;
const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

// Every number the public pages show (design.md §13.6, D85), read from the
// app's own settings on the server. The copy in src/resources takes these
// as arguments and types none; a unit test compares each with config. The
// rates are the ones that apply today, as the member pages show them:
// connectDB brings the money clock up to date first (in the practice
// databases it can be ahead). If the database can't be reached the page
// still shows, with the clock as this process last knew it.
export async function publicFacts(): Promise<IPublicFacts> {
  try {
    await connectDB();
  } catch (error) {
    logger.error(
      "Public page: database not reached, rates read on the last known date",
      error,
    );
  }
  return factsOn(calendarDate.today());
}

export function factsOn(today: string): IPublicFacts {
  const savings = interestRules.rateOn(today);
  const certificate = certificateRules.rateOn(today);
  const c = config.certificates;
  return {
    savings: {
      rate: formatRate(savings.rateBps),
      apy: formatRate(savings.apyBps),
    },
    certificate: {
      rate: formatRate(certificate.rateBps),
      apy: formatRate(certificate.apyBps),
      term: plural(c.termMonths, "month"),
      termMonths: c.termMonths,
      min: formatCents(c.minOpenCents),
      max: formatCents(c.maxOpenCents),
      maxOpen: c.maxOpen,
      penalty: plural(c.penaltyDays, "day"),
      grace: plural(c.graceDays, "day"),
      notice: plural(c.noticeDays, "day"),
    },
    checking: {
      fee: formatCents(config.fees.monthlyCents),
      waiverAverage: formatCents(config.fees.minimumAverageCents),
    },
    opening: {
      checking: formatCents(
        config.accounts.openingDeposits.member[AccountType.Checking],
      ),
      savings: formatCents(
        config.accounts.openingDeposits.member[AccountType.Savings],
      ),
    },
    limits: {
      ownTransfer: formatCents(config.transfers.internal.perTransferCents),
      memberPerTransfer: formatCents(config.transfers.p2p.perTransferCents),
      memberPerDay: formatCents(config.transfers.p2p.perDayCents),
      newRecipient: formatCents(config.transfers.p2p.newRecipientCents),
      newRecipientHours: plural(
        config.transfers.p2p.newRecipientMs / (60 * MINUTE_MS),
        "hour",
      ),
      externalPerTransfer: formatCents(
        config.transfers.external.perTransferCents,
      ),
      externalPerDay: formatCents(config.transfers.external.perDayCents),
      billPayPerTransfer: formatCents(
        config.transfers.billPay.perTransferCents,
      ),
      billPayPerDay: formatCents(config.transfers.billPay.perDayCents),
    },
    checkDeposit: {
      perCheck: formatCents(config.checkDeposits.perCheckCents),
      perDay: formatCents(config.checkDeposits.perDayCents),
      firstRelease: formatCents(config.checkDeposits.firstReleaseCents),
      maxImageMb: plural(
        config.checkDeposits.maxImageBytes / (1024 * 1024),
        "MB",
        "MB",
      ),
    },
    signIn: {
      codeDigits: config.otp.length,
      codeMinutes: plural(config.otp.expiresInSeconds / 60, "minute"),
      resendSeconds: plural(config.otp.resendCooldownSeconds, "second"),
      resetMinutes: plural(
        config.passwordReset.expiresInSeconds / 60,
        "minute",
      ),
      lockAfter: plural(config.lockout.maxFailures, "failed attempt"),
      lockWithinMinutes: plural(config.lockout.windowMs / MINUTE_MS, "minute"),
      lockMinutes: plural(config.lockout.lockMs / MINUTE_MS, "minute"),
      recoveryCodes: config.mfa.recoveryCodes.count,
      idleMinutes: plural(
        config.session.member.idleTimeoutMs / MINUTE_MS,
        "minute",
      ),
      maxHours: plural(
        config.session.member.absoluteLifetimeMs / (60 * MINUTE_MS),
        "hour",
      ),
    },
    disputeDays: plural(config.disputes.windowDays, "day"),
  };
}
