import { MOVE_MONEY_PARAMS, TRANSFER_LIMITS } from "@/constants/transfers";
import { ROUTES } from "@/constants/routes";
import { externalContent } from "@/resources/external-transfers";
import { moveMoneyContent as t } from "@/resources/transfers";
import { Account } from "@/types/account";
import { ExternalKind, LinkedAccount, Recipient, TransferErrors, TransferForm, TransferSchedule, TransferView } from "@/types/transfer";
import { AccountStatus, AccountType, MoveKind, TransferKind, TransferStep } from "./enum";
import { parseDollarsToCents } from "./money";

const { KIND, STEP } = MOVE_MONEY_PARAMS;

export const EMPTY_FORM: TransferForm = { fromId: "", toId: "", direction: TransferKind.ExternalOut, linkedId: "", recipient: "", amount: "", note: "" };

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

export const openAccounts = (accounts: Account[]) => accounts.filter(({ status }) => status === AccountStatus.Open);

// Until something is chosen: from checking, and to savings.
export function withDefaults(form: TransferForm, accounts: Account[], linked: LinkedAccount[] | null = null): TransferForm {
  const open = openAccounts(accounts);
  const first = (type: AccountType) => open.find((account) => account.type === type)?.id ?? "";
  return { ...form, fromId: form.fromId || first(AccountType.Checking) || (open[0]?.id ?? ""), toId: form.toId || first(AccountType.Savings), linkedId: (linked?.find(({ id }) => id === form.linkedId) ?? linked?.[0])?.id ?? "" };
}

// What can be said before anyone is asked: the empty and the impossible.
export function checkForm(kind: MoveKind, form: TransferForm): TransferErrors {
  const errors: TransferErrors = {};
  if (!form.fromId) errors.fromId = kind === MoveKind.External ? externalContent.errors.from : t.errors.from;
  if (kind === MoveKind.External) {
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
  kind === MoveKind.External ? externalContent.errors.limit[direction] : kind === MoveKind.Internal ? t.errors.ownLimit : t.errors.memberLimit;

// What is left of the day's limit with other banks, in that direction.
export const checkDayLeft = (amountCents: number, direction: ExternalKind, { leftTodayCents }: TransferSchedule): string | null =>
  amountCents > leftTodayCents[direction] ? externalContent.errors.dayLimit(direction, leftTodayCents[direction]) : null;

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
