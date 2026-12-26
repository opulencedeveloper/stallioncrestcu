import { formatDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { TransferKind, TransferStatus } from "../transfer/enum";
import { ITransfer } from "../transfer/interface";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { ReturnCode, TransferDelay, TransferFailure } from "./enum";
import { IInternationalTransfer } from "../international/interface";
import { IBillPayment, IExternalDates, IExternalTransfer, ISteppedTransfer } from "./interface";

const RETURN_REASONS: Record<ISteppedTransfer["kind"], Partial<Record<ReturnCode, string>>> = {
  [TransferKind.BillPay]: {
    [ReturnCode.AccountClosed]: "the account at the biller is closed",
    [ReturnCode.NoAccount]: "the biller found no account with that number",
  },
  [TransferKind.ExternalOut]: {
    [ReturnCode.AccountClosed]: "the account there is closed",
    [ReturnCode.NoAccount]: "the other bank found no account there that takes money",
  },
  [TransferKind.ExternalIn]: {
    [ReturnCode.NotEnoughMoney]: "there wasn't enough money in the account there",
    [ReturnCode.AccountClosed]: "the account there is closed",
  },
  [TransferKind.International]: {
    [ReturnCode.AccountClosed]: "the account abroad is closed",
    [ReturnCode.NoAccount]: "the bank abroad found no account with that IBAN or account number",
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

  // A schedule's transfer on this date (D54), made from 00:00 New York
  // time: a day that isn't a business day belongs to the next one.
  public datesOn(date: string): IExternalDates & { delay: TransferDelay | null } {
    return { ...this.datesFor(calendarDate.momentOf(date, 0)), delay: businessCalendar.isBusinessDay(date) ? null : TransferDelay.NotBusinessDay };
  }

  public delayOf(submittedAt: Date, businessDate: string): TransferDelay | null {
    const date = calendarDate.of(submittedAt);
    if (date === businessDate) return null;
    return businessCalendar.isBusinessDay(date) ? TransferDelay.AfterCutoff : TransferDelay.NotBusinessDay;
  }

  // By the clock, also when the cut-off job is late.
  public canCancel({ status, businessDate }: Pick<ISteppedTransfer, "status" | "businessDate">, now: Date) {
    return status === TransferStatus.Pending && now < businessCalendar.cutoff(businessDate);
  }

  public isExternal(transfer: ITransfer): transfer is IExternalTransfer {
    return transfer.kind === TransferKind.ExternalOut || transfer.kind === TransferKind.ExternalIn;
  }

  public isBillPay(transfer: ITransfer): transfer is IBillPayment {
    return transfer.kind === TransferKind.BillPay;
  }

  public isInternational(transfer: ITransfer): transfer is IInternationalTransfer {
    return transfer.kind === TransferKind.International;
  }

  // Everything the ACH jobs take through steps (D50, D53), abroad too.
  public isStepped(transfer: ITransfer): transfer is ISteppedTransfer {
    return this.isExternal(transfer) || this.isBillPay(transfer) || this.isInternational(transfer);
  }

  // Money that leaves the member's account: out to a bank, or to a payee.
  public isOutgoing(transfer: ISteppedTransfer) {
    return transfer.kind !== TransferKind.ExternalIn;
  }

  // The other side, as the member's history shows it: a payee by its
  // nickname, or the biller's name with the masked number (D53).
  public otherName(transfer: ISteppedTransfer) {
    if (this.isBillPay(transfer)) return transfer.payeeAccount.nickname ?? `${transfer.billerName} ${transfer.payeeAccount.maskedNumber}`;
    if (this.isInternational(transfer)) return `${transfer.otherAccount.name} at ${transfer.bankName} ${transfer.otherAccount.maskedNumber}`;
    return `${transfer.bankName} ${transfer.otherAccount.name} ${transfer.otherAccount.maskedNumber}`;
  }

  // D55: it arrived (in the app only).
  public good(transfer: ISteppedTransfer, accountName: string) {
    const { kind, amountCents, reference } = transfer;
    const amount = formatCents(amountCents);
    if (this.isBillPay(transfer)) {
      return { title: "Bill payment delivered", body: `Your payment of ${amount} from ${accountName} to ${transfer.billerName} ${transfer.payeeAccount.maskedNumber} was delivered. Reference ${reference}.` };
    }
    if (this.isInternational(transfer)) {
      return { title: "International transfer delivered", body: `Your transfer of ${amount} from ${accountName} to ${this.otherName(transfer)} has arrived there. Reference ${reference}.` };
    }
    const isOut = kind === TransferKind.ExternalOut;
    const other = this.otherName(transfer);
    return isOut
      ? { title: "Transfer to another bank posted", body: `Your transfer of ${amount} from ${accountName} to ${other} has arrived there. Reference ${reference}.` }
      : { title: "Transfer from another bank posted", body: `Your transfer of ${amount} from ${other} to ${accountName} has arrived. It stays on hold until the date shown on the transfer. Reference ${reference}.` };
  }

  // What the member is told when it didn't work, as an alert and by email.
  public bad(transfer: ISteppedTransfer, accountName: string) {
    if (this.isBillPay(transfer)) return this.badPayment(transfer, accountName);
    if (this.isInternational(transfer)) return this.badAbroad(transfer, accountName);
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

  private badAbroad(transfer: IInternationalTransfer, accountName: string) {
    const { status, returnCode, amountCents, reference, history } = transfer;
    const amount = formatCents(amountCents);
    const what = `Your transfer of ${amount} from ${accountName} to ${this.otherName(transfer)}`;
    if (status === TransferStatus.Failed) {
      return { title: "International transfer didn't start", body: `${what} didn't start: your account couldn't be used for transfers when it was due. No money moved. Reference ${reference}.` };
    }
    const reason = (returnCode && RETURN_REASONS[TransferKind.International][returnCode]) ?? "the bank abroad refused it";
    return {
      title: "International transfer was returned",
      body: `${what} was returned on ${formatDate(calendarDate.of(history[history.length - 1].at))}: ${reason}. The ${amount} is back in ${accountName}. Reference ${reference}.`,
    };
  }

  private badPayment(payment: IBillPayment, accountName: string) {
    const { status, returnCode, amountCents, reference, history, failure } = payment;
    const amount = formatCents(amountCents);
    const what = `Your payment of ${amount} from ${accountName} to ${payment.billerName} ${payment.payeeAccount.maskedNumber}`;
    if (status === TransferStatus.Failed) {
      const why = failure === TransferFailure.PayeeGone ? "the payee was removed before it was due" : "your account couldn't be used for payments when it was due";
      return { title: "Bill payment didn't start", body: `${what} didn't start: ${why}. No money moved. Reference ${reference}.` };
    }
    const reason = (returnCode && RETURN_REASONS[TransferKind.BillPay][returnCode]) ?? "the biller refused it";
    return {
      title: "Bill payment was returned",
      body: `${what} was returned on ${formatDate(calendarDate.of(history[history.length - 1].at))}: ${reason}. The ${amount} is back in ${accountName}. Reference ${reference}.`,
    };
  }
}

export const externalTransferRules = new ExternalTransferRules();
