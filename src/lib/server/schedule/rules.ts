import { formatDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { TransferKind, TransferRefusal } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ScheduleFrequency, ScheduleSkipReason } from "./enum";
import { ISchedule } from "./interface";

// Why a date was skipped, in the member's words.
const SKIP_REASONS: Record<ScheduleSkipReason, string> = {
  [ScheduleSkipReason.InsufficientFunds]: "there wasn't enough money available in the account",
  [ScheduleSkipReason.OverLimit]: "it was over a limit that day",
  [ScheduleSkipReason.AccountNotOpen]: "an account couldn't be used for transfers",
  [ScheduleSkipReason.RecipientUnavailable]: "the member couldn't receive money",
  [ScheduleSkipReason.LinkedAccountGone]: "the account at the other bank was no longer linked",
  [ScheduleSkipReason.PayeeGone]: "the payee was removed",
  [ScheduleSkipReason.MemberNotActive]: "your membership couldn't move money",
  [ScheduleSkipReason.MemberLocked]: "your online banking access was locked",
  [ScheduleSkipReason.SkippedByMember]: "you skipped it",
};

// Words and reasons of scheduled transfers (D54). No database.
class ScheduleRules {
  // "Your payment of $120.00 to Electric every month"
  public describe(schedule: Pick<ISchedule, "kind" | "amountCents" | "frequency" | "startDate"> & { otherName?: string | null; nextDate?: string | null }) {
    return `Your ${this.what(schedule)} of ${formatCents(schedule.amountCents)} ${this.when(schedule)}`;
  }

  public what({ kind, otherName }: Pick<ISchedule, "kind"> & { otherName?: string | null }) {
    if (kind === TransferKind.Internal) return "transfer between your accounts";
    if (kind === TransferKind.BillPay) return `payment to ${otherName}`;
    return `transfer ${kind === TransferKind.ExternalIn ? "from" : "to"} ${otherName}`;
  }

  public when({ frequency, startDate, nextDate }: Pick<ISchedule, "frequency" | "startDate"> & { nextDate?: string | null }) {
    if (frequency === ScheduleFrequency.Once) return `on ${formatDate(nextDate ?? startDate)}`;
    return { [ScheduleFrequency.Weekly]: "every week", [ScheduleFrequency.Biweekly]: "every 2 weeks", [ScheduleFrequency.Monthly]: "every month" }[frequency];
  }

  public reasonText(reason: ScheduleSkipReason) {
    return SKIP_REASONS[reason];
  }

  // A refusal of the kind's own service on a schedule's date, as the reason
  // the date was skipped. Null: not a refusal a date can have, so the run
  // fails and the next one tries again.
  public skipReasonOf(error: unknown, kind: TransferKind): ScheduleSkipReason | null {
    if (!(error instanceof TransferRefused)) return null;
    switch (error.reason) {
      case TransferRefusal.InsufficientFunds:
        return ScheduleSkipReason.InsufficientFunds;
      case TransferRefusal.OverTransferLimit:
      case TransferRefusal.OverDailyLimit:
      case TransferRefusal.OverNewRecipientLimit:
        return ScheduleSkipReason.OverLimit;
      case TransferRefusal.AccountNotOpen:
      case TransferRefusal.NotChecking:
        return ScheduleSkipReason.AccountNotOpen;
      case TransferRefusal.RecipientUnavailable:
      case TransferRefusal.ConfirmationInvalid:
        return ScheduleSkipReason.RecipientUnavailable;
      case TransferRefusal.MemberNotActive:
        return ScheduleSkipReason.MemberNotActive;
      case TransferRefusal.MemberLocked:
        return ScheduleSkipReason.MemberLocked;
      // What the service can't find: the linked account or payee is gone.
      case TransferRefusal.AccountNotFound:
        if (kind === TransferKind.BillPay) return ScheduleSkipReason.PayeeGone;
        if (kind === TransferKind.ExternalOut || kind === TransferKind.ExternalIn) return ScheduleSkipReason.LinkedAccountGone;
        return ScheduleSkipReason.AccountNotOpen;
      default:
        return null;
    }
  }

  // The alert and email about a skipped date.
  // D55: the last date came, made or skipped.
  public finished(schedule: Pick<ISchedule, "kind" | "amountCents"> & { otherName?: string | null }) {
    const isPayment = schedule.kind === TransferKind.BillPay;
    return {
      title: isPayment ? "A scheduled bill payment finished" : "A scheduled transfer finished",
      body: `Your ${this.what(schedule)} of ${formatCents(schedule.amountCents)} had its last date. Nothing more will be made.`,
    };
  }

  public skipped(schedule: Pick<ISchedule, "kind" | "amountCents" | "frequency" | "startDate"> & { otherName?: string | null }, date: string, reason: ScheduleSkipReason, next: string | null) {
    const isPayment = schedule.kind === TransferKind.BillPay;
    const after = next ? `The next one is on ${formatDate(next)}.` : "That was its last date.";
    return {
      title: isPayment ? "A scheduled bill payment was skipped" : "A scheduled transfer was skipped",
      body: `Your ${this.what(schedule)} of ${formatCents(schedule.amountCents)} wasn't made on ${formatDate(date)}: ${this.reasonText(reason)}. Nothing moved, and it won't be tried again for that date. ${after}`,
    };
  }
}

export const scheduleRules = new ScheduleRules();
