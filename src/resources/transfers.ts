import { MAX_NOTE_LENGTH } from "@/constants/transfers";
import { MoveKind } from "@/utils/enum";
import { formatCents } from "@/utils/money";

export const moveMoneyContent = {
  title: "Move money",
  button: "Move money",
  intro: "Where should the money go?",
  kinds: {
    [MoveKind.Internal]: { title: "Between my accounts", body: "From checking to savings, or back. It arrives right away." },
    [MoveKind.P2p]: { title: "To another member", body: "To someone else's checking account here, with their email or Member number. It arrives right away." },
    [MoveKind.External]: { title: "To or from another bank", body: "With an account you linked. It takes a few business days." },
    [MoveKind.BillPay]: { title: "Pay a bill", body: "From checking to one of your payees. It is delivered the next business day." },
  },
  yourTransfers: "Your transfers",
  linkedAccounts: "Linked accounts",
  payees: "Payees",
  schedules: "Schedules",
  detailsTitle: { [MoveKind.Internal]: "Between my accounts", [MoveKind.P2p]: "To another member", [MoveKind.External]: "To or from another bank", [MoveKind.BillPay]: "Pay a bill" },
  loading: "Loading your accounts",
  noAccounts: "You need an open account to move money.",
  needsTwo: "You need two open accounts to move money between them.",
  from: "From account",
  to: "To account",
  available: "Available",
  recipient: "Email or Member number",
  recipientHint: "You'll see their name before anything is sent.",
  amount: "Amount in dollars",
  limits: {
    // No limit on any transfer (owner, 2026-12-25).
    [MoveKind.Internal]: "Any amount, up to your available balance.",
    [MoveKind.P2p]: "Any amount, up to your available balance.",
    [MoveKind.External]: "Any amount. Money sent is up to your available balance.",
    [MoveKind.BillPay]: "Any amount, up to your available balance.",
  },
  note: "Note (optional)",
  noteHint: `Both of you see it. Up to ${MAX_NOTE_LENGTH} characters.`,
  review: "Review",
  otherKind: "Choose another kind of transfer",

  reviewTitle: "Review your transfer",
  reviewPaymentTitle: "Review your payment",
  reviewScheduleTitle: "Review your schedule",
  scheduleIntro: "Nothing is set up yet.",
  setUp: "Set up schedule",
  rowsWhen: "When",
  rowsEnds: "Ends",
  reviewIntro: "Nothing has moved yet.",
  checkName: "Check that this is the person you mean.",
  firstTransfer: "This is your first transfer to this member.",
  // With another bank it depends on the direction (external-transfers.ts).
  send: { [MoveKind.Internal]: "Move money", [MoveKind.P2p]: "Send money" },
  sending: "Sending…",
  change: "Change details",
  unknownTitle: "We don't know yet whether this went through",
  unknownReview: "The connection was lost before we got an answer. Choose “Try again” to see the result: the money can't move twice.",
  unknownDetails: "The connection was lost before we got an answer to your last transfer. Check your account's transactions before you send a different one. The same details again can't move the money twice.",
  tryAgain: "Try again",

  doneTitle: { [MoveKind.Internal]: "Money moved", [MoveKind.P2p]: "Money sent", [MoveKind.External]: "Transfer submitted", [MoveKind.BillPay]: "Payment submitted" },
  doneScheduleTitle: "Schedule set up",
  doneScheduleBody: "It's set up. Nothing has moved yet: each date is made on its day.",
  viewSchedule: "View schedule",
  doneBody: "It's done. The new balances show right away.",
  overdraftChanged: "The amount from savings is different from the review because a balance changed in between.",
  toAccount: "View account",
  another: "New transfer",

  rows: {
    from: "From",
    to: "To",
    amount: "Amount",
    fromSavings: "From savings (overdraft protection)",
    note: "Note",
    date: "Date",
    reference: "Reference",
  },

  errors: {
    from: "Choose the account to send from",
    to: "Choose the account to send to",
    sameAccount: "Choose two different accounts.",
    recipient: "Enter an email or a Member number",
    amount: "Enter an amount above $0.00, like 25 or 25.50",
    notEnough: (cents: number) => `You have ${formatCents(cents)} available in this account. Nothing moved.`,
    notEnoughWithSavings: (cents: number) => `You have ${formatCents(cents)} available in checking, and your savings can't cover the rest. Nothing moved.`,
    // Only per transfer when it is set up: the day's limits are for each date.
    ownLimit: "That amount is too large.",
    memberLimit: "That amount is too large.",
    // The server's words (newRecipientLimit in transfer/service.ts).
    newRecipientLimit: "That amount is too large.",
    dayLimit: "That amount is too large.",
  },
};
