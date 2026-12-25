import { externalContent, linkedAccountsContent, transferContent } from "@/resources/external-transfers";
import { billPayContent } from "@/resources/payees";
import { accountNames } from "@/resources/accounts";
import { Payee } from "@/types/payee";
import { ExternalDetails, ExternalKind, ExternalTransfer, LinkedAccount, LinkErrors, LinkValues, PayeeDetails, SteppedKind, Transfer } from "@/types/transfer";
import { formatDate, formatMoment, formatWeekday } from "./date";
import { TransferKind, TransferStatus } from "./enum";
import { linkedAccountDigits, routingDigits } from "./linked-account-number";

const { rows } = externalContent;

export const EXTERNAL_KINDS: ExternalKind[] = [TransferKind.ExternalOut, TransferKind.ExternalIn];

export const isExternal = (transfer: Transfer): transfer is ExternalTransfer => Boolean(transfer.external);

// "Larkmoor Bank Checking ••••4021", with the nickname in front.
export function linkedName({ nickname, bankName, accountName, maskedNumber }: Omit<LinkedAccount, "id" | "nickname"> & { nickname?: string | null }) {
  const name = `${bankName} ${accountName} ${maskedNumber}`;
  return nickname ? `${nickname}: ${name}` : name;
}

// "Electric: Velmorra Electric ••••4410", or without a nickname the biller
// and the account.
export function payeeName({ nickname, maskedNumber, ...payee }: (Pick<Payee, "billerName"> | Pick<PayeeDetails, "billerName">) & { nickname: string | null; maskedNumber: string }) {
  const name = `${payee.billerName} ${maskedNumber}`;
  return nickname ? `${nickname}: ${name}` : name;
}

export const hereName = (account: Transfer["from"]) => (account ? `${accountNames[account.type]} ${account.maskedNumber}` : null);

// Both ends of a transfer, as the member knows them.
export function endsOf(transfer: Transfer): { from: string | null; to: string | null } {
  const abroad = transfer.foreign && transfer.external ? `${transfer.external.accountName} at ${transfer.external.bankName} ${transfer.external.maskedNumber}` : null;
  const there = abroad ?? (transfer.payee ? payeeName(transfer.payee) : isExternal(transfer) ? linkedName(transfer.external) : null);
  return {
    from: hereName(transfer.from) ?? there,
    to: transfer.recipientName ?? hereName(transfer.to) ?? there,
  };
}

// One line for a list: the end that isn't obvious.
export function titleOf(transfer: Transfer) {
  const { from, to } = endsOf(transfer);
  return transfer.kind === TransferKind.ExternalIn ? `From ${from}` : `To ${to}`;
}

type Dates = Pick<ExternalDetails, "businessDate" | "settlesOn" | "availableOn">;

// The rows of review and done.
export function externalDates(direction: SteppedKind, { businessDate, settlesOn, availableOn }: Dates): [string, string][] {
  if (direction === TransferKind.BillPay) return [[rows.leaves, formatDate(businessDate)], [billPayContent.delivered, formatDate(settlesOn)]];
  return direction === TransferKind.ExternalOut || direction === TransferKind.International
    ? [[rows.leaves, formatDate(businessDate)], [rows.arrives, formatDate(settlesOn)]]
    : [[rows.added, formatDate(businessDate)], [rows.usable, formatDate(availableOn ?? settlesOn)]];
}

// Each state it reached, and the end of it.
export function stepsOf({ kind, external }: ExternalTransfer): { key: string; date: string; text: string }[] {
  const direction = kind as SteppedKind;
  const { steps, finishedOn } = external;
  const reached = steps.map(({ status, date }) => ({ key: status as string, date, text: transferContent.steps[direction][status] }));
  const isLastPosted = steps[steps.length - 1]?.status === TransferStatus.Posted;
  return finishedOn && isLastPosted ? [...reached, { key: "finished", date: finishedOn, text: transferContent.finished[direction] }] : reached;
}

// What happens next, or nothing once it is over. A day that has passed
// means the jobs haven't run since.
export function nextOf({ kind, status, external }: ExternalTransfer, today: string | null): string[] {
  const t = transferContent.next;
  const { canCancel, cutoffAt, businessDate, settlesOn, returnsOn, availableOn, finishedOn } = external;
  if (finishedOn) return [];
  if (status === TransferStatus.Pending && !canCancel) return [t.startsNow];
  const isOut = kind !== TransferKind.ExternalIn;
  const words = t[kind as SteppedKind];
  if (status === TransferStatus.Pending) return [words[status](businessDate, today), t.cancelUntil(`${formatWeekday(businessDate)}, ${cutoffTime(cutoffAt)}`)];
  if (status === TransferStatus.Processing) return [words[status](isOut ? settlesOn : availableOn!, today)];
  return status === TransferStatus.Posted ? [words[status](isOut ? returnsOn : availableOn!, today)] : [];
}

// "4:00 PM ET"
const cutoffTime = (iso: string) => formatMoment(iso).split(", ").pop()!;

// What the browser checks before the review; the API checks it all again.
export function linkErrors(values: LinkValues): LinkErrors {
  const t = linkedAccountsContent.errors;
  const errors: LinkErrors = {};
  if (!values.bankName.trim()) errors.bankName = t.bankName;
  if (!routingDigits(values.routingNumber)) errors.routingNumber = t.routingDigits;
  if (!values.type) errors.type = t.type;
  const digits = linkedAccountDigits(values.accountNumber);
  if (!digits) errors.accountNumber = t.accountNumber;
  else if (linkedAccountDigits(values.accountNumberAgain) !== digits) errors.accountNumberAgain = t.again;
  return errors;
}
