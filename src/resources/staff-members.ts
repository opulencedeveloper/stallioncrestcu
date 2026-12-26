import { HoldKind, HoldReleaseReason, MemberDeleteReason, MemberLockReason, MemberRevokeReason, MemberStatus, MemberUnlockReason, StaffHoldReason } from "@/utils/enum";

// The staff console's members, holds and locks (design.md §7, Phase 6A).

export const memberStatusNames: Record<MemberStatus, string> = {
  [MemberStatus.Active]: "Active",
  [MemberStatus.Locked]: "Locked",
  [MemberStatus.PendingVerification]: "Waiting for email verification",
  [MemberStatus.Closed]: "Closed",
};

export const staffMemberSearchContent = {
  title: "Members",
  intro: "Find a member by their Member number, their whole email address, or at least 3 letters of their last name.",
  field: "Member number, email or last name",
  helper: "A last name needs at least 3 letters; you can add a first name: Rivera Al.",
  search: "Search",
  searching: "Searching…",
  loading: "Searching members",
  results: "Members found",
  none: "No members match.",
  deleted: "Member deleted.",
  showMore: "Show more",
  loadingMore: "Loading…",
  memberNumber: (number: string) => `Member number ${number}`,
  joined: (date: string) => `Member since ${date}`,
};

// What each kind of hold is, in words.
export const holdKindNames: Record<HoldKind, string> = {
  [HoldKind.Staff]: "Staff hold",
  [HoldKind.CheckDeposit]: "Check deposit",
  [HoldKind.AchPending]: "Transfer to another bank",
  [HoldKind.BillpayPending]: "Bill payment",
  [HoldKind.CardPending]: "Card payment",
};
export const holdFromOtherBank = "Transfer from another bank";

export const staffHoldReasonNames: Record<StaffHoldReason, string> = {
  [StaffHoldReason.SuspectedFraud]: "Suspected fraud",
  [StaffHoldReason.LegalOrder]: "Legal order",
  [StaffHoldReason.AccountReview]: "Account review",
  [StaffHoldReason.DepositReview]: "Deposit review",
  [StaffHoldReason.Other]: "Other",
};

export const releaseReasonNames: Record<HoldReleaseReason, string> = {
  [HoldReleaseReason.Resolved]: "Resolved",
  [HoldReleaseReason.PlacedInError]: "Placed in error",
  [HoldReleaseReason.FundsVerified]: "Funds verified",
  [HoldReleaseReason.Other]: "Other",
};

export const lockReasonNames: Record<MemberLockReason, string> = {
  [MemberLockReason.SuspectedFraud]: "Suspected fraud",
  [MemberLockReason.MemberRequest]: "Member's request",
  [MemberLockReason.AccountReview]: "Account review",
  [MemberLockReason.Other]: "Other",
};

export const unlockReasonNames: Record<MemberUnlockReason, string> = {
  [MemberUnlockReason.Resolved]: "Resolved",
  [MemberUnlockReason.MemberRequest]: "Member's request",
  [MemberUnlockReason.LockedInError]: "Locked in error",
  [MemberUnlockReason.Other]: "Other",
};

export const revokeReasonNames: Record<MemberRevokeReason, string> = {
  [MemberRevokeReason.SuspectedFraud]: "Suspected fraud",
  [MemberRevokeReason.MemberRequest]: "Member's request",
  [MemberRevokeReason.AccountReview]: "Account review",
  [MemberRevokeReason.Other]: "Other",
};

export const deleteReasonNames: Record<MemberDeleteReason, string> = {
  [MemberDeleteReason.MemberRequest]: "Member's request",
  [MemberDeleteReason.DuplicateMember]: "Duplicate member",
  [MemberDeleteReason.OpenedInError]: "Opened in error",
  [MemberDeleteReason.SuspectedFraud]: "Suspected fraud",
};

export const staffMemberContent = {
  back: "Member search",
  notFound: "We couldn't find that",
  notFoundBody: "There's no member or account at this address. Search for the member again.",
  loading: "Loading the member",
  actions: "Actions",
  lock: "Lock sign-in",
  unlock: "Unlock sign-in",
  revoke: "Sign out of all devices",
  delete: "Delete member",
  profile: "Profile",
  memberNumber: "Member number",
  email: "Email",
  phone: "Phone",
  address: "Address",
  identity: "Identity details",
  identityMissing: "Not given yet",
  joined: "Member since",
  status: "Status",
  twoStep: "Two-step sign-in",
  on: "On",
  off: "Off",
  sessions: "Active sessions",
  locked: "Locked",
  lockedLine: (date: string, reason: string, by: string | null) => `Locked on ${date} · ${reason}${by ? ` · by ${by}` : ""}`,
  staffNote: "Note for staff",
  accounts: "Accounts",
  noAccounts: "No accounts yet.",
  available: "Available",
  current: "Current balance",
  onHold: "On hold",
  placeHold: "Place a hold",
  pastActivity: "Add past activity",
  depositCash: "Deposit cash",
  withdrawCash: "Withdraw cash",
  cashLabel: "Cash at the counter",
  history: "History and statements",
  holds: "Holds",
  noHolds: "No money is on hold.",
  untilReleased: "Until it's released",
  until: (date: string) => `Until ${date}`,
  placedBy: (name: string, date: string) => `Placed by ${name} on ${date}`,
  release: "Release",
  endsWithTransfer: "Ends with its transfer",
  holdOn: (amount: string, account: string) => `${amount} on ${account}`,
  cards: "Cards",
  noCards: "No cards.",
  cardLine: (last4: string, month: number, year: number) => `•••• ${last4} · Expires ${String(month).padStart(2, "0")}/${String(year).slice(-2)}`,
  checkDeposits: "Check deposits",
  noCheckDeposits: "No check deposits.",
  submitted: (date: string) => `Submitted ${date}`,
  schedules: "Scheduled transfers",
  noSchedules: "No scheduled transfers.",
  payees: "Payees",
  noPayees: "No payees.",
  nothingChanged: "Nothing changed",
  // The dialogs (design.md §7): one sentence of exactly what happens.
  reason: "Reason",
  note: "Note for staff",
  noteHelp: "Only staff see it. Required when the reason is Other.",
  chooseReason: "Choose a reason",
  noteNeeded: "Add a note when the reason is Other",
  cancel: "Cancel",
  releaseTitle: "Release this hold?",
  releaseBody: (amount: string, account: string) => `Release the hold of ${amount} on ${account}. The money is available at once and the member is told.`,
  releaseEarlyBody: (amount: string, collectsOn: string) => `Release the check deposit hold of ${amount} early. The money is available at once; the check is still collected on ${collectsOn}.`,
  releaseConfirm: "Release hold",
  released: "Hold released.",
  lockTitle: "Lock online banking?",
  lockBody: (name: string) => `Lock online banking for ${name}. Every session ends now and they can't sign in until it's unlocked. They get an email saying access is locked, without the reason.`,
  lockConfirm: "Lock sign-in",
  unlockTitle: "Unlock online banking?",
  unlockBody: (name: string) => `Unlock online banking for ${name}. They can sign in again; nothing else changes.`,
  unlockConfirm: "Unlock sign-in",
  revokeTitle: "Sign out of all devices?",
  revokeBody: (name: string) => `Sign ${name} out of all devices. They can sign in again at once.`,
  revokeConfirm: "Sign out everywhere",
  deleteTitle: "Delete this member?",
  deleteBody: (name: string) => `Delete ${name}. Their membership, accounts, any money in them and every record of them are deleted now. This can't be undone. Their email can be used to sign up again.`,
  deleteConfirm: "Delete member",
  working: "Working…",
  // An answer that was lost: the same key is sent again.
  unknown: "We couldn't tell whether that went through. Try again: it won't happen twice.",
  placed: "Hold placed.",
};

export const placeHoldContent = {
  title: "Place a hold",
  intro: "The amount is set aside from the available balance until it's released. Nothing is taken from the account.",
  loading: "Loading the accounts",
  account: "Account",
  chooseAccount: "Choose the account",
  accountLine: (name: string, available: string) => `${name} · ${available} available`,
  noAccounts: "This member has no open checking or savings account to hold money on.",
  amount: "Amount",
  upTo: (amount: string) => `Up to ${amount} available`,
  amountError: "Enter an amount above $0.00, in dollars and cents",
  reason: "Reason",
  chooseReason: "Choose a reason",
  note: "Note for staff",
  noteHelp: "Never shown to the member. Required when the reason is Other.",
  noteNeeded: "Add a note when the reason is Other",
  until: "Until (optional)",
  untilHelp: (first: string, last: string) => `From ${first} to ${last}. Leave it empty to hold until it's released.`,
  untilError: (first: string, last: string) => `Choose a date from ${first} to ${last}, or leave it empty`,
  review: "Review",
  cancel: "Cancel",
  confirmTitle: "Place this hold?",
  confirmBody: (amount: string, account: string, until: string, from: string, to: string, told: string) =>
    `Place a hold of ${amount} on ${account} ${until}. Available goes from ${from} to ${to}. The member is told: '${told}' They won't see your note.`,
  untilReleased: "until it's released",
  untilDate: (date: string) => `until ${date}`,
  confirm: "Place hold",
  placing: "Placing…",
};

export const staffAccountContent = {
  member: "The member",
  loading: "Loading the account",
  balances: "Balances",
  opened: (date: string) => `Opened ${date}`,
  noStatements: "No statements yet: the first one is ready when this month ends.",
  allAccount: "The account",
};
