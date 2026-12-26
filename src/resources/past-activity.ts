import { PastActivityDirection } from "@/utils/enum";

// Past activity a Manager adds to a member's history (owner, 2026-12-25).
export const pastActivityContent = {
  title: "Add past activity",
  intro: "Add credits and debits on dates you pick. Each one is a real entry: the member sees it in their history on that date, and the balance moves with it.",
  order: "Add entries in date order, oldest first. Each entry can be on the same day as the last one or later.",
  loading: "Loading the accounts",
  noAccounts: "This member has no open checking or savings account.",
  account: "Account",
  chooseAccount: "Choose the account",
  accountLine: (name: string, balance: string) => `${name} · ${balance}`,
  direction: "Credit or debit",
  chooseDirection: "Choose credit or debit",
  amount: "Amount",
  amountError: "Enter an amount above $0.00, in dollars and cents",
  // Owner, 2026-12-26: no limit; a debit up to the available balance.
  amountHelp: "Any amount from $0.01.",
  amountTooLarge: "That amount is too large.",
  upTo: (available: string) => `Up to ${available} available`,
  date: "Date",
  dateHelp: (first: string, last: string) => `From ${first} to ${last}`,
  dateError: (first: string, last: string) => `Pick a date from ${first} to ${last}`,
  noDate: "No more past activity can be added to this account: a nightly job has already closed its days.",
  description: "Description the member sees",
  descriptionHelp: "For example: Payroll – Acme Corp, or Grocery store",
  descriptionError: "Enter a description",
  add: "Add entry",
  adding: "Adding…",
  cancel: "Back to the member",
  added: "Added this visit",
  addedLine: (date: string, description: string) => `${date} · ${description}`,
  building: "Interest and fees are paused for this account while you add past activity.",
  finishHelp: "When you're done, finish so interest and the monthly fee catch up from the opening date.",
  finish: "Finish",
  finishing: "Finishing…",
  finished: "Done. Interest and fees catch up at the next job run.",
  opened: (date: string) => `Opens ${date}`,
  unknown: "We couldn't tell whether that worked. Check the history before trying again.",
};

export const pastActivityDirectionNames: Record<PastActivityDirection, string> = {
  [PastActivityDirection.Credit]: "Credit (money in)",
  [PastActivityDirection.Debit]: "Debit (money out)",
};
