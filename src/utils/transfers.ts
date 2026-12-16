import { MOVE_MONEY_PARAMS, TRANSFER_LIMITS } from "@/constants/transfers";
import { ROUTES } from "@/constants/routes";
import { moveMoneyContent as t } from "@/resources/transfers";
import { Account } from "@/types/account";
import { Recipient, TransferErrors, TransferForm, TransferView } from "@/types/transfer";
import { AccountStatus, AccountType, TransferKind, TransferStep } from "./enum";
import { parseDollarsToCents } from "./money";

const { KIND, STEP } = MOVE_MONEY_PARAMS;

export const EMPTY_FORM: TransferForm = { fromId: "", toId: "", recipient: "", amount: "", note: "" };

// Anything unknown in the address is the first step.
export function viewOf(query: string): TransferView {
  const params = new URLSearchParams(query);
  const kind = Object.values(TransferKind).find((value) => value === params.get(KIND));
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
export function withDefaults(form: TransferForm, accounts: Account[]): TransferForm {
  const open = openAccounts(accounts);
  const first = (type: AccountType) => open.find((account) => account.type === type)?.id ?? "";
  return { ...form, fromId: form.fromId || first(AccountType.Checking) || (open[0]?.id ?? ""), toId: form.toId || first(AccountType.Savings) };
}

// What can be said before anyone is asked: the empty and the impossible.
export function checkForm(kind: TransferKind, form: TransferForm): TransferErrors {
  const errors: TransferErrors = {};
  if (!form.fromId) errors.fromId = t.errors.from;
  if (kind === TransferKind.Internal) {
    if (!form.toId) errors.toId = t.errors.to;
    else if (form.toId === form.fromId) errors.toId = t.errors.sameAccount;
  } else if (!form.recipient.trim()) errors.recipient = t.errors.recipient;
  const cents = parseDollarsToCents(form.amount);
  if (!cents) errors.amount = t.errors.amount;
  else if (cents > TRANSFER_LIMITS[kind].perTransferCents) errors.amount = kind === TransferKind.Internal ? t.errors.ownLimit : t.errors.memberLimit;
  return errors;
}

// The limits that depend on the recipient and the day.
export function checkRecipientLimits(amountCents: number, { newRecipient, leftTodayCents }: Recipient): string | null {
  if (newRecipient && amountCents > newRecipient.leftCents) return t.errors.newRecipientLimit(Math.min(newRecipient.leftCents, leftTodayCents), newRecipient.endsAt);
  return amountCents > leftTodayCents ? t.errors.dayLimit(leftTodayCents) : null;
}

// How much would come from savings (E10), or why there isn't enough. The
// server works it out again when it is sent.
export function coverFor(kind: TransferKind, from: Account, amountCents: number, accounts: Account[]): { overdraftCents: number; error: string | null } {
  const missingCents = amountCents - from.availableCents;
  if (missingCents <= 0) return { overdraftCents: 0, error: null };
  if (kind === TransferKind.Internal || !from.overdraftProtection) return { overdraftCents: 0, error: t.errors.notEnough(from.availableCents) };
  const savings = openAccounts(accounts).find(({ type }) => type === AccountType.Savings);
  if (savings && savings.availableCents >= missingCents) return { overdraftCents: missingCents, error: null };
  return { overdraftCents: 0, error: t.errors.notEnoughWithSavings(from.availableCents) };
}
