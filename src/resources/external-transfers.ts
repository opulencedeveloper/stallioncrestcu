import { MAX_BANK_NAME_LENGTH, MAX_NICKNAME_LENGTH } from "@/constants/transfers";
import { ExternalKind, SteppedKind } from "@/types/transfer";
import { formatWeekday } from "@/utils/date";
import { LinkedAccountType, ReturnCode, TransferDelay, TransferFailure, TransferKind, TransferStatus } from "@/utils/enum";

const { ExternalOut: Out, ExternalIn: In, BillPay: Pay, International: Abroad } = TransferKind;
const { Pending, Processing, Posted, Returned, Cancelled, Failed } = TransferStatus;

export const transferStatusNames: Record<TransferStatus, string> = {
  [Pending]: "Pending",
  [Processing]: "Processing",
  [Posted]: "Posted",
  [Returned]: "Returned",
  [Cancelled]: "Cancelled",
  [Failed]: "Failed",
};

// The kind filter on the transfers page: a group of each.
export const transferFilterNames: Record<TransferKind, string> = {
  [TransferKind.Internal]: "Between my accounts",
  [TransferKind.P2p]: "To another member",
  [TransferKind.ExternalOut]: "To another bank",
  [TransferKind.ExternalIn]: "From another bank",
  [TransferKind.BillPay]: "Bill payments",
  [Abroad]: "International transfers",
};

export const transferKindNames: Record<TransferKind, string> = {
  [TransferKind.Internal]: "Between my accounts",
  [TransferKind.P2p]: "To another member",
  [Out]: "To another bank",
  [In]: "From another bank",
  [TransferKind.BillPay]: "Bill payment",
  [Abroad]: "International transfer",
};

// The server's words (external-transfer/rules.ts; a test compares them).
export const returnReasons: Record<SteppedKind, Partial<Record<ReturnCode, string>>> = {
  [TransferKind.BillPay]: {
    [ReturnCode.AccountClosed]: "the account at the biller is closed",
    [ReturnCode.NoAccount]: "the biller found no account with that number",
  },
  [Out]: {
    [ReturnCode.AccountClosed]: "the account there is closed",
    [ReturnCode.NoAccount]: "the other bank found no account there that takes money",
  },
  [In]: {
    [ReturnCode.NotEnoughMoney]: "there wasn't enough money in the account there",
    [ReturnCode.AccountClosed]: "the account there is closed",
  },
  [Abroad]: {
    [ReturnCode.AccountClosed]: "the account abroad is closed",
    [ReturnCode.NoAccount]: "the bank abroad found no account with that IBAN or account number",
  },
};

export const failureReasons: Record<TransferFailure, string> = {
  [TransferFailure.AccountNotOpen]: "your account couldn't be used for transfers when it was due",
  [TransferFailure.LinkedAccountGone]: "the linked account wasn't there any more when it was due",
  [TransferFailure.PayeeGone]: "the payee was removed before it was due",
};

// Step two of "To or from another bank", and its dates in words.
export const externalContent = {
  direction: "Which way?",
  directions: { [Out]: "Send to another bank", [In]: "Bring from another bank" },
  from: { [Out]: "From account", [In]: "To account" },
  linked: { [Out]: "To account at another bank", [In]: "From account at another bank" },
  linkAnother: "Link another account",
  noneLinked: "Link an account at another bank first. You need its routing number and account number.",
  link: "Link an account",
  loading: "Loading your linked accounts",
  send: { [Out]: "Send money", [In]: "Bring money" },
  doneBody: { [Out]: "It's pending. The amount is on hold until it leaves.", [In]: "It's pending. Nothing changes in your account until it starts." },
  datesChanged: "The dates are different from the review because the time for today's transfers ended in between.",
  viewTransfer: "View transfer",
  rows: {
    submitted: "Submitted",
    leaves: "Leaves your account",
    arrives: "Reaches the other bank",
    added: "Added to your account, on hold",
    usable: "Ready to use",
  },
  starts: (delay: TransferDelay | null, businessDate: string) => {
    if (delay === TransferDelay.AfterCutoff) return `Submitted after 4:00 PM ET, so it starts on ${formatWeekday(businessDate)}.`;
    if (delay === TransferDelay.NotBusinessDay) return `Today isn't a business day, so it starts on ${formatWeekday(businessDate)}.`;
    return `Submitted before 4:00 PM ET, so it starts today, ${formatWeekday(businessDate)}.`;
  },
  then: (direction: ExternalKind, { settlesOn, availableOn }: { settlesOn: string; availableOn: string | null }) =>
    direction === Out
      ? `Until then the amount is on hold. At 4:00 PM ET that day it leaves your account, and it reaches the other bank on ${formatWeekday(settlesOn)}. You can cancel it until it leaves.`
      : `At 4:00 PM ET that day the money is added to your account and stays on hold. You can use it from ${formatWeekday(availableOn ?? settlesOn)}. You can cancel the transfer until it starts.`,
  errors: {
    from: "Choose your account here",
    linked: "Choose your account at the other bank",
    limit: { [Out]: "That amount is too large.", [In]: "That amount is too large." },
    dayLimit: "That amount is too large.",
  },
};

const dayOf = (date: string, today: string | null) => (today && date < today ? "when transfers are processed next" : `on ${formatWeekday(date)}`);

// One transfer and everything that happened to it.
export const transferContent = {
  title: "Transfer",
  all: "All transfers",
  loading: "Loading the transfer",
  rows: { kind: "Kind", from: "From", to: "To", amount: "Amount", fromSavings: "From savings (overdraft protection)", note: "Note", submitted: "Submitted", date: "Date", reference: "Reference" },
  stepsTitle: "Steps so far",
  nextTitle: "What happens next",
  steps: {
    [Out]: {
      [Pending]: "Submitted. The amount went on hold.",
      [Processing]: "The money left your account.",
      [Posted]: "The money reached the other bank.",
      [Returned]: "Returned. The full amount is back in your account.",
      [Cancelled]: "You cancelled it. The amount is available again.",
      [Failed]: "It didn't start. The amount is available again.",
    },
    [In]: {
      [Pending]: "Submitted.",
      [Processing]: "The money was added to your account, on hold.",
      [Posted]: "The other bank sent the money. It stayed on hold.",
      [Returned]: "Returned. The amount on hold was taken back out of your account.",
      [Cancelled]: "You cancelled it. Nothing changed in your account.",
      [Failed]: "It didn't start. Nothing changed in your account.",
    },
    [Pay]: {
      [Pending]: "Submitted. The amount went on hold.",
      [Processing]: "The money left your account.",
      [Posted]: "Delivered to the biller.",
      [Returned]: "Returned. The full amount is back in your account.",
      [Cancelled]: "You cancelled it. The amount is available again.",
      [Failed]: "It didn't start. The amount is available again.",
    },
    [Abroad]: {
      [Pending]: "Submitted. The amount went on hold.",
      [Processing]: "The money left your account.",
      [Posted]: "The money reached the bank abroad.",
      [Returned]: "Returned. The full amount is back in your account.",
      [Cancelled]: "You cancelled it. The amount is available again.",
      [Failed]: "It didn't start. The amount is available again.",
    },
  } as Record<SteppedKind, Record<TransferStatus, string>>,
  finished: { [Out]: "Finished. It can't come back any more.", [In]: "The hold ended. The money is yours to use.", [Pay]: "Finished. It can't come back any more.", [Abroad]: "Finished. It can't come back any more." } as Record<SteppedKind, string>,
  next: {
    cancelUntil: (moment: string) => `You can cancel it until ${moment}.`,
    startsNow: "It is about to start and can't be cancelled any more.",
    [Out]: {
      [Pending]: (date: string, today: string | null) => `The amount is on hold and leaves your account ${dayOf(date, today)}.`,
      [Processing]: (date: string, today: string | null) => `It reaches the other bank ${dayOf(date, today)}.`,
      [Posted]: (date: string, today: string | null) => `If the other bank can't take the money, it comes back ${dayOf(date, today)}.`,
    },
    [Pay]: {
      [Pending]: (date: string, today: string | null) => `The amount is on hold and leaves your account ${dayOf(date, today)}.`,
      [Processing]: (date: string, today: string | null) => `It is delivered to the biller ${dayOf(date, today)}.`,
      [Posted]: (date: string, today: string | null) => `If the biller can't take the money, it comes back ${dayOf(date, today)}.`,
    },
    [Abroad]: {
      [Pending]: (date: string, today: string | null) => `The amount is on hold and leaves your account ${dayOf(date, today)}.`,
      [Processing]: (date: string, today: string | null) => `It reaches the bank abroad ${dayOf(date, today)}.`,
      [Posted]: (date: string, today: string | null) => `If the bank abroad can't take the money, it comes back ${dayOf(date, today)}.`,
    },
    [In]: {
      [Pending]: (date: string, today: string | null) => `The money is added to your account, on hold, ${dayOf(date, today)}.`,
      [Processing]: (date: string, today: string | null) => `The money is in your account and on hold. You can use it ${dayOf(date, today)}, unless the other bank takes it back before that.`,
      [Posted]: (date: string, today: string | null) => `The money is in your account and on hold. You can use it ${dayOf(date, today)}, unless the other bank takes it back before that.`,
    },
  },
  why: { returned: (reason: string) => `It was returned because ${reason}.`, failed: (reason: string) => `It didn't start because ${reason}. No money moved.` },
  paymentTitle: "Bill payment",
  delivered: "Delivered by",
  payeeAccount: "Account at the biller",
  madeBy: "Made by a schedule",
  viewSchedule: (date: string) => `For its date ${formatWeekday(date)}: view the schedule`,
  scheduleGone: (date: string) => `For its date ${formatWeekday(date)}.`,
  cancel: "Cancel transfer",
  cancelPayment: "Cancel payment",
  cancelTitle: "Cancel this transfer?",
  cancelPaymentTitle: "Cancel this payment?",
  cancelBody: {
    [Out]: (amount: string) => `The ${amount} on hold is available again right away. Nothing is sent.`,
    [In]: (amount: string) => `The ${amount} won't be brought over. Nothing changes in your account.`,
    [Pay]: (amount: string) => `The ${amount} on hold is available again right away, and counts again towards today's bill-pay limit. Nothing is sent.`,
    [Abroad]: (amount: string) => `The ${amount} on hold is available again right away, and counts again towards today's limit abroad. Nothing is sent.`,
  } as Record<SteppedKind, (amount: string) => string>,
  keep: "Keep it",
  confirm: "Cancel transfer",
  cancelling: "Cancelling…",
  unknown: "The connection was lost before we got an answer. Choose “Try again” to see whether it was cancelled.",
  tryAgain: "Try again",
};

export const transfersContent = {
  title: "Your transfers",
  intro: "Everything you moved, sent or brought, newest first.",
  loading: "Loading your transfers",
  empty: "You haven't moved any money yet.",
  none: "No transfers match.",
  moveMoney: "Move money",
  filters: "Filter transfers",
  kind: "Kind",
  anyKind: "Any kind",
  status: "State",
  anyStatus: "Any state",
  apply: "Apply filters",
  clear: "Clear filters",
  showMore: "Show more",
  loadingMore: "Loading…",
  // On the account page.
  pendingTitle: "Pending transfers",
  pendingIntro: "Money on hold is in your current balance, but not in your available balance.",
  pendingLoading: "Loading pending transfers",
  onHold: "on hold",
  notYet: "not added yet",
};

export const linkedAccountsContent = {
  title: "Linked accounts",
  intro: "Your accounts at other banks, for moving money there and back.",
  loading: "Loading your linked accounts",
  empty: "You haven't linked an account at another bank yet.",
  link: "Link an account",
  full: (max: number) => `You can link up to ${max} accounts. Remove one to link another.`,
  nickname: "Nickname",
  editNickname: "Edit nickname",
  addNickname: "Add nickname",
  save: "Save",
  cancel: "Cancel",
  remove: "Remove",
  removeTitle: "Remove this account?",
  removeBody: (name: string) => `${name} can't be used for transfers any more. Transfers you already made stay in your list. You can link it again later.`,
  keep: "Keep it",
  confirm: "Remove account",
  removed: "The account was removed.",
  renamed: "The nickname is saved.",

  newTitle: "Link an account",
  newIntro: "Enter your bank's name and routing number, then your account number there.",
  bankName: "Bank name",
  bankNameHint: `As you know it. Up to ${MAX_BANK_NAME_LENGTH} characters.`,
  routingNumber: "Routing number",
  routingHint: "9 digits. It's on your checks and in your bank's app.",
  type: "Type of account",
  types: { [LinkedAccountType.Checking]: "Checking", [LinkedAccountType.Savings]: "Savings" },
  accountNumber: "Account number",
  accountNumberHint: "4 to 17 digits.",
  accountNumberAgain: "Account number again",
  review: "Review",
  reviewTitle: "Check the account",
  reviewIntro: "Is this the right account?",
  bankRow: "Bank",
  numberRow: "Account number",
  change: "Change",
  nicknameOptional: "Nickname (optional)",
  nicknameHint: `Only you see it. Up to ${MAX_NICKNAME_LENGTH} characters.`,
  submit: "Link account",
  submitting: "Linking…",
  back: "Linked accounts",
  backToTransfer: "Back to the transfer",
  // The first four word for word the API's (linked-account/validator.ts).
  errors: {
    bankName: "Enter the bank's name",
    routingDigits: "A routing number has 9 digits.",
    accountNumber: "An account number has 4 to 17 digits.",
    type: "Choose the type of account",
    again: "The two account numbers don't match",
  },
};
