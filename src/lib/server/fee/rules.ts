import config from "../config";
import { FeeResult } from "./enum";

// The monthly fee rule (D58), integer only.
class FeeRules {
  // Not charged when Σ end-of-day balances ≥ $500.00 × days: the same as an
  // average of $500.00 or more, without a division.
  public isBalanceMet(balanceSumCents: number, days: number) {
    return balanceSumCents >= config.fees.minimumAverageCents * days;
  }

  public decide({ isOpeningMonth, isOpen, balanceSumCents, days, availableCents }: { isOpeningMonth: boolean; isOpen: boolean; balanceSumCents: number; days: number; availableCents: number }): FeeResult {
    if (isOpeningMonth) return FeeResult.OpeningMonth;
    if (this.isBalanceMet(balanceSumCents, days)) return FeeResult.BalanceMet;
    if (!isOpen) return FeeResult.AccountNotOpen;
    // Never part of it, never below zero, no overdraft protection.
    if (availableCents < config.fees.monthlyCents) return FeeResult.NotEnoughAvailable;
    return FeeResult.Charged;
  }
}

export const feeRules = new FeeRules();
