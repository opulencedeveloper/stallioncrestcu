import { formatDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { TransferKind, TransferStatus } from "../transfer/enum";
import { ITransfer } from "../transfer/interface";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { ReturnCode, TransferDelay } from "./enum";
import { IExternalDates, IExternalTransfer } from "./interface";

const RETURN_REASONS: Record<TransferKind.ExternalOut | TransferKind.ExternalIn, Partial<Record<ReturnCode, string>>> = {
  [TransferKind.ExternalOut]: {
    [ReturnCode.AccountClosed]: "the account there is closed",
    [ReturnCode.NoAccount]: "the other bank found no account there that takes money",
  },
  [TransferKind.ExternalIn]: {
    [ReturnCode.NotEnoughMoney]: "there wasn't enough money in the account there",
    [ReturnCode.AccountClosed]: "the account there is closed",
  },
};

// Dates and words of a transfer with another bank (D50). No database.
class ExternalTransferRules {
  // Fixed when it is submitted: late jobs catch up with these.
  public datesFor(now: Date): IExternalDates {
    const businessDate = businessCalendar.dayFor(now);
    const settlesOn = businessCalendar.after(businessDate);
    return { businessDate, settlesOn, returnsOn: businessCalendar.after(settlesOn), availableOn: businessCalendar.after(settlesOn, 2) };
  }

  public delayOf(submittedAt: Date, businessDate: string): TransferDelay | null {
    const date = calendarDate.of(submittedAt);
    if (date === businessDate) return null;
    return businessCalendar.isBusinessDay(date) ? TransferDelay.AfterCutoff : TransferDelay.NotBusinessDay;
  }

  // By the clock, also when the cut-off job is late.
  public canCancel({ status, businessDate }: Pick<IExternalTransfer, "status" | "businessDate">, now: Date) {
    return status === TransferStatus.Pending && now < businessCalendar.cutoff(businessDate);
  }

  public isExternal(transfer: ITransfer): transfer is IExternalTransfer {
    return transfer.kind === TransferKind.ExternalOut || transfer.kind === TransferKind.ExternalIn;
  }

  public otherName({ bankName, otherAccount }: Pick<IExternalTransfer, "bankName" | "otherAccount">) {
    return `${bankName} ${otherAccount.name} ${otherAccount.maskedNumber}`;
  }

  // What the member is told when it didn't work, as an alert and by email.
  public bad(transfer: IExternalTransfer, accountName: string) {
    const { kind, status, returnCode, amountCents, reference, history } = transfer;
    const isOut = kind === TransferKind.ExternalOut;
    const amount = formatCents(amountCents);
    const other = this.otherName(transfer);
    const what = isOut ? `Your transfer of ${amount} from ${accountName} to ${other}` : `Your transfer of ${amount} from ${other} to ${accountName}`;
    if (status === TransferStatus.Failed) {
      return { title: `Transfer ${isOut ? "to" : "from"} another bank didn't start`, body: `${what} didn't start: your account couldn't be used for transfers when it was due. No money moved. Reference ${reference}.` };
    }
    const reason = (returnCode && RETURN_REASONS[kind][returnCode]) ?? "the other bank refused it";
    const result = isOut ? `The ${amount} is back in ${accountName}.` : `The ${amount} was taken back out of ${accountName}. It was on hold, so the rest of your money didn't change.`;
    return {
      title: `Transfer ${isOut ? "to" : "from"} another bank was returned`,
      body: `${what} was returned on ${formatDate(calendarDate.of(history[history.length - 1].at))}: ${reason}. ${result} Reference ${reference}.`,
    };
  }
}

export const externalTransferRules = new ExternalTransferRules();
