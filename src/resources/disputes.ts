import {
  DisputeAction,
  DisputeReason,
  DisputeStatus,
  ProvisionalCreditReason,
  ResolveForCreditUnionReason,
  ResolveForMemberReason,
  TransactionType,
} from "@/utils/enum";
import { BRAND } from "@/constants/brand";

// Member disputes (D76) and their resolution by staff (D77).

// The member's words for each reason (design.md, Phase 6B).
export const disputeReasonNames: Record<DisputeReason, string> = {
  [DisputeReason.NotAuthorized]: "I didn't make or allow it",
  [DisputeReason.WrongAmount]: "The amount is wrong",
  [DisputeReason.Duplicate]: "I was charged twice",
  [DisputeReason.NotReceived]: "It never arrived",
  [DisputeReason.Other]: "Something else",
};

export const memberDisputeStatusNames: Record<DisputeStatus, string> = {
  [DisputeStatus.Submitted]: "Submitted",
  [DisputeStatus.ProvisionalCredit]: "Provisional credit",
  [DisputeStatus.ResolvedMember]: "Resolved in your favor",
  [DisputeStatus.ResolvedBank]: "Closed",
  [DisputeStatus.Withdrawn]: "Withdrawn",
};

export const staffDisputeStatusNames: Record<DisputeStatus, string> = {
  [DisputeStatus.Submitted]: "Submitted",
  [DisputeStatus.ProvisionalCredit]: "Provisional credit",
  [DisputeStatus.ResolvedMember]: "Resolved for the member",
  [DisputeStatus.ResolvedBank]: `Resolved for ${BRAND.NAME}`,
  [DisputeStatus.Withdrawn]: "Withdrawn",
};

// "payment", "fee" or "transfer": what the member disputed.
const thingOf = (type: TransactionType) => (type === TransactionType.Billpay ? "payment" : type === TransactionType.Fee ? "fee" : "transfer");

export const disputeFormContent = {
  title: "Dispute this transaction",
  reviewTitle: "Review your dispute",
  doneTitle: "Dispute received",
  intro: "Tell us what's wrong with this transaction. We look into every dispute and tell you what we decide.",
  loading: "Loading the transaction",
  back: "Back to the account",
  transaction: "Transaction",
  rows: { date: "Date", description: "Description", amount: "Amount", account: "Account", reason: "Reason", disputed: "Amount disputed", told: "What happened", reference: "Reference" },
  reason: "What's wrong?",
  chooseReason: "Choose what's wrong",
  amount: "Amount to dispute",
  upTo: (most: string) => `Up to ${most}`,
  amountError: "Enter an amount in dollars and cents, like 60.00",
  amountTooLarge: (most: string) => `You can dispute up to ${most}`,
  description: "Tell us what happened",
  descriptionHelp: "In your own words, up to 500 characters. Staff read this.",
  descriptionNeeded: "Tell us what happened",
  review: "Review",
  submit: "Submit dispute",
  submitting: "Submitting…",
  change: "Change",
  tryAgain: "Try again",
  unknownTitle: "We don't know yet whether this went through",
  unknownReview: "Try again: it can't be submitted twice.",
  reviewIntro: "Check the details. You can withdraw the dispute while we haven't acted on it yet.",
  cantTitle: "This transaction can't be disputed",
  already: "You already disputed this transaction.",
  seeDispute: "See your dispute",
  done: (reference: string) => `We received your dispute ${reference}. We'll tell you what we decide.`,
  viewDispute: "View the dispute",
  allDisputes: "Your disputes",
};

export const memberDisputesContent = {
  title: "Your disputes",
  intro: "Transactions you told us are wrong, and what we decided.",
  loading: "Loading your disputes",
  empty: "No disputes. You can dispute a payment, a transfer to a member or another bank, or a fee from an account's history.",
  submitted: (at: string) => `Submitted ${at}`,
  link: "Your disputes",
  linkText: "Transactions you've disputed and what we decided.",
  open: "See your disputes",
};

export const memberDisputeContent = {
  title: (reference: string) => `Dispute ${reference}`,
  loading: "Loading the dispute",
  back: "Back to your disputes",
  details: "Details",
  rows: { transaction: "Transaction", date: "Date", account: "Account", amount: "Amount disputed", reason: "What's wrong", told: "What you told us", provisional: "Provisional credit" },
  steps: "Steps",
  stepWords: (action: DisputeAction, cents: string) =>
    ({
      [DisputeAction.Submitted]: "You submitted the dispute",
      [DisputeAction.Withdrawn]: "You withdrew the dispute",
      [DisputeAction.ProvisionalCredit]: `Provisional credit of ${cents} while we look into it`,
      [DisputeAction.ResolvedMember]: "Resolved in your favor",
      [DisputeAction.ResolvedBank]: "Closed",
    })[action],
  outcomeMember: (cents: string) => `Resolved in your favor: the ${cents} credit is final.`,
  outcomeBank: (type: TransactionType, takenBack: string | null) =>
    `Closed: we found the ${thingOf(type)} correct.${takenBack ? ` We took back ${takenBack} of the provisional credit.` : ""}`,
  outcomeWithdrawn: "You withdrew this dispute. Nothing changed.",
  provisional: (cents: string, type: TransactionType) => `A provisional credit of ${cents} is in your account while we look into it. It may be taken back if we find the ${thingOf(type)} correct.`,
  waiting: "We're looking into it. We'll tell you what we decide.",
  withdraw: "Withdraw dispute",
  withdrawTitle: "Withdraw this dispute?",
  withdrawBody: (reference: string) => `Withdraw dispute ${reference}. Nothing changes in your account, and you can't dispute this transaction again later.`,
  keep: "Keep dispute",
  withdrawn: "The dispute was withdrawn.",
  unknown: "We don't know yet whether that went through. Try again: it can't happen twice.",
};

export const provisionalCreditReasonNames: Record<ProvisionalCreditReason, string> = {
  [ProvisionalCreditReason.InvestigationOngoing]: "Investigation ongoing",
  [ProvisionalCreditReason.MemberHistory]: "Member's history",
  [ProvisionalCreditReason.Other]: "Other",
};

export const resolveForMemberReasonNames: Record<ResolveForMemberReason, string> = {
  [ResolveForMemberReason.ClaimConfirmed]: "Claim confirmed",
  [ResolveForMemberReason.Goodwill]: "Goodwill",
  [ResolveForMemberReason.Other]: "Other",
};

export const resolveForCreditUnionReasonNames: Record<ResolveForCreditUnionReason, string> = {
  [ResolveForCreditUnionReason.TransactionAuthorized]: "Transaction authorized",
  [ResolveForCreditUnionReason.NoErrorFound]: "No error found",
  [ResolveForCreditUnionReason.InsufficientInformation]: "Not enough information",
  [ResolveForCreditUnionReason.Other]: "Other",
};

export const staffDisputesContent = {
  title: "Disputes",
  intro: "Disputes members have opened, oldest first.",
  open: (count: number) => `${count} open`,
  loading: "Loading disputes",
  empty: "No open disputes.",
  submitted: (at: string) => `Submitted ${at}`,
  showMore: "Show more",
  loadingMore: "Loading…",
};

export const staffDisputeContent = {
  title: (reference: string) => `Dispute ${reference}`,
  loading: "Loading the dispute",
  back: "Back to disputes",
  member: "Member",
  memberLink: "Open the member",
  transaction: "Transaction",
  rows: {
    transaction: "Transaction",
    date: "Date",
    type: "Type",
    entry: "Amount of the entry",
    disputed: "Amount disputed",
    account: "Account",
    available: "Available now",
    reason: "Member's reason",
    told: "Member's description",
    provisional: "Provisional credit",
    takenBack: "Taken back",
    shortfall: "Shortfall written off",
  },
  entries: "Entries",
  sides: { debit: "Debit", credit: "Credit" },
  history: "History",
  step: (what: string, by: string, at: string) => `${what} · ${by} · ${at}`,
  stepWords: {
    [DisputeAction.Submitted]: "Submitted",
    [DisputeAction.Withdrawn]: "Withdrawn",
    [DisputeAction.ProvisionalCredit]: "Provisional credit posted",
    [DisputeAction.ResolvedMember]: "Resolved for the member",
    [DisputeAction.ResolvedBank]: `Resolved for ${BRAND.NAME}`,
  } as Record<DisputeAction, string>,
  actions: "Actions",
  credit: "Post provisional credit",
  forMember: "Resolve for the member",
  forBank: `Resolve for ${BRAND.NAME}`,
  creditBody: (cents: string, account: string) => `Credit ${cents} to ${account} now, while you look into it.`,
  forMemberWithCredit: (cents: string) => `The ${cents} provisional credit becomes final. The member's balance doesn't change.`,
  forMemberNoCredit: (cents: string, account: string) => `Credit ${cents} to ${account}. This is final.`,
  forBankWithCredit: (cents: string, account: string, available: string, shortfall: string | null) =>
    `Take back the ${cents} provisional credit from ${account}: ${available} is available now${shortfall ? `; ${shortfall} will be written off.` : ", so all of it comes back."}`,
  forBankNoCredit: "Close the dispute. No money moves.",
  told: "The member is told the outcome in plain words, never your note.",
  noteLabel: "Note for staff",
  notOpen: "This account isn't open, so no money can move into or out of it now.",
  resolvedMember: (by: string, at: string) => `Resolved for the member by ${by} · ${at}`,
  resolvedBank: (by: string, at: string) => `Resolved for ${BRAND.NAME} by ${by} · ${at}`,
  withdrawn: (at: string) => `Withdrawn by the member · ${at}`,
  done: "Done. The member is told.",
};

export const disputeStatusTones = {
  [DisputeStatus.Submitted]: "warning",
  [DisputeStatus.ProvisionalCredit]: "secondary",
  [DisputeStatus.ResolvedMember]: "success",
  [DisputeStatus.ResolvedBank]: "neutral",
  [DisputeStatus.Withdrawn]: "neutral",
} as const;
