import { MOVE_MONEY_PARAMS, TRANSFER_LIMITS } from "@/constants/transfers";
import { ROUTES } from "@/constants/routes";
import { externalContent } from "@/resources/external-transfers";
import { billPayContent } from "@/resources/payees";
import { moveMoneyContent as t } from "@/resources/transfers";
import { Account } from "@/types/account";
import { Payee } from "@/types/payee";
import { ExternalKind, LinkedAccount, Recipient, TransferErrors, TransferForm, TransferSchedule, TransferView } from "@/types/transfer";
import { AccountStatus, AccountType, MoveKind, MoveWhen, ScheduleEndType, ScheduleFrequency, TransferKind, TransferStep } from "./enum";
import { parseDollarsToCents } from "./money";

const { KIND, STEP } = MOVE_MONEY_PARAMS;

export const EMPTY_FORM: TransferForm = {
  fromId: "", toId: "", direction: TransferKind.ExternalOut, linkedId: "", recipient: "", payeeId: "", amount: "", note: "",
  when: MoveWhen.Now, date: "", frequency: ScheduleFrequency.Monthly, monthDay: "1", startDate: "", endType: ScheduleEndType.Never, endCount: "", endDate: "",
};

// Anything unknown in the address is the first step.
export function viewOf(query: string): TransferView {
  const params = new URLSearchParams(query);
  const kind = Object.values(MoveKind).find((value) => value === params.get(KIND));
  if (!kind) return { kind: null, step: TransferStep.Choose };
  const step = [TransferStep.Review, TransferStep.Done].find((value) => value === params.get(STEP));
  return { kind, step: step ?? TransferStep.Details };
}

export function hrefOf({ kind, step }: TransferView): string {
  if (!kind) return ROUTES.MOVE_MONEY;
  return `${ROUTES.MOVE_MONEY}?${new URLSearchParams({ [KIND]: kind, ...(step !== TransferStep.Details && { [STEP]: step }) })}`;
}

// The accounts money can move between: open checking and savings. A
// certificate never appears in a picker (D60).
export const openAccounts = (accounts: Account[]) => accounts.filter(({ status, type }) => status === AccountStatus.Open && type !== AccountType.Certificate);

// The accounts a kind can send from: bills from checking only (D53).
export const fromAccounts = (kind: MoveKind | null, accounts: Account[]) => openAccounts(accounts).filter(({ type }) => kind !== MoveKind.BillPay || type === AccountType.Checking);

// Until something is chosen: from checking, and to savings; the first
// linked account and payee. Never one that is gone.
export function withDefaults(form: TransferForm, accounts: Account[], linked: LinkedAccount[] | null = null, payees: Payee[] | null = null, kind: MoveKind | null = null): TransferForm {
  const open = openAccounts(accounts);
  const first = (type: AccountType) => open.find((account) => account.type === type)?.id ?? "";
  const from = fromAccounts(kind, accounts);
  const fromId = from.some(({ id }) => id === form.fromId) ? form.fromId : first(AccountType.Checking) || (from[0]?.id ?? "");
  return {
    ...form,
    fromId,
    toId: form.toId || first(AccountType.Savings),
    linkedId: (linked?.find(({ id }) => id === form.linkedId) ?? linked?.[0])?.id ?? "",
    payeeId: (payees?.find(({ id }) => id === form.payeeId) ?? payees?.[0])?.id ?? "",
  };
}

// What can be said before anyone is asked: the empty and the impossible.
export function checkForm(kind: MoveKind, form: TransferForm): TransferErrors {
  const errors: TransferErrors = {};
  if (!form.fromId) errors.fromId = kind === MoveKind.External ? externalContent.errors.from : t.errors.from;
  if (kind === MoveKind.BillPay) {
    if (!form.payeeId) errors.payeeId = billPayContent.errors.payee;
  } else if (kind === MoveKind.External) {
    if (!form.linkedId) errors.linkedId = externalContent.errors.linked;
  } else if (kind === MoveKind.Internal) {
    if (!form.toId) errors.toId = t.errors.to;
    else if (form.toId === form.fromId) errors.toId = t.errors.sameAccount;
  } else if (!form.recipient.trim()) errors.recipient = t.errors.recipient;
  const cents = parseDollarsToCents(form.amount);
  if (!cents) errors.amount = t.errors.amount;
  else if (cents > TRANSFER_LIMITS[kind].perTransferCents) errors.amount = overLimit(kind, form.direction);
  return errors;
}

const overLimit = (kind: MoveKind, direction: ExternalKind) =>
  ({ [MoveKind.External]: externalContent.errors.limit[direction], [MoveKind.Internal]: t.errors.ownLimit, [MoveKind.P2p]: t.errors.memberLimit, [MoveKind.BillPay]: billPayContent.errors.limit })[kind];

// What is left of the day's limit with other banks, in that direction.
export const checkDayLeft = (amountCents: number, direction: ExternalKind, { leftTodayCents }: TransferSchedule): string | null =>
  amountCents > leftTodayCents[direction] ? externalContent.errors.dayLimit(direction, leftTodayCents[direction]) : null;

// What is left of the day's bill-pay limit.
export const checkPaymentDayLeft = (amountCents: number, { leftTodayCents }: TransferSchedule): string | null =>
  amountCents > leftTodayCents[TransferKind.BillPay] ? billPayContent.errors.dayLimit(leftTodayCents[TransferKind.BillPay]) : null;

// The limits that depend on the recipient and the day.
export function checkRecipientLimits(amountCents: number, { newRecipient, leftTodayCents }: Recipient): string | null {
  if (newRecipient && amountCents > newRecipient.leftCents) return t.errors.newRecipientLimit(Math.min(newRecipient.leftCents, leftTodayCents), newRecipient.endsAt);
  return amountCents > leftTodayCents ? t.errors.dayLimit(leftTodayCents) : null;
}

// How much would come from savings (E10), or why there isn't enough. The
// server works it out again when it is sent.
export function coverFor(kind: MoveKind, from: Account, amountCents: number, accounts: Account[]): { overdraftCents: number; error: string | null } {
  const missingCents = amountCents - from.availableCents;
  if (missingCents <= 0) return { overdraftCents: 0, error: null };
  if (kind !== MoveKind.P2p || !from.overdraftProtection) return { overdraftCents: 0, error: t.errors.notEnough(from.availableCents) };
  const savings = openAccounts(accounts).find(({ type }) => type === AccountType.Savings);
  if (savings && savings.availableCents >= missingCents) return { overdraftCents: missingCents, error: null };
  return { overdraftCents: 0, error: t.errors.notEnoughWithSavings(from.availableCents) };
}
