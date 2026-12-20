import { ReversalRejectReason, ReversalReason, ReversalStatus } from "@/utils/enum";

// Staff reversals (D75; design.md, Phase 6B).

export const reversalReasonNames: Record<ReversalReason, string> = {
  [ReversalReason.PostedInError]: "Posted in error",
  [ReversalReason.Duplicate]: "Duplicate",
  [ReversalReason.MemberRequest]: "Member request",
  [ReversalReason.SuspectedFraud]: "Suspected fraud",
  [ReversalReason.Other]: "Other",
};

export const reversalRejectReasonNames: Record<ReversalRejectReason, string> = {
  [ReversalRejectReason.NotJustified]: "Not justified",
  [ReversalRejectReason.WrongTransaction]: "Wrong transaction",
  [ReversalRejectReason.MemberContacted]: "Member contacted",
  [ReversalRejectReason.Other]: "Other",
};

export const reversalStatusNames: Record<ReversalStatus, string> = {
  [ReversalStatus.Pending]: "Waiting",
  [ReversalStatus.Posted]: "Posted",
  [ReversalStatus.Rejected]: "Rejected",
  [ReversalStatus.Cancelled]: "Cancelled",
};

const sides = { debit: "Debit", credit: "Credit" } as const;

export const reverseContent = {
  title: "Reverse transaction",
  intro: "The whole transaction is reversed: every entry with its side swapped. Nothing is typed in but the reason.",
  loading: "Loading the transaction",
  back: "Back to the account",
  transaction: "Transaction",
  rows: { reference: "Reference", date: "Date", type: "Type", total: "Total" },
  entries: "Entries",
  sides,
  needsSecond: "Needs a second approver: $1,000.00 and above. Nothing moves until another compliance admin approves it.",
  postsAtOnce: "Under $1,000.00: it posts as soon as you confirm.",
  cantTitle: "This transaction can't be reversed",
  reason: "Reason",
  chooseReason: "Choose a reason",
  note: "Note for staff",
  noteHelp: "Required for Other. Never shown to the member.",
  noteNeeded: "Add a note for Other",
  review: "Review",
  cancel: "Cancel",
  confirmTitle: "Reverse this transaction?",
  confirmIntro: (reference: string) => `Reverse ${reference}. What happens to each account:`,
  // "Checking ••••5678 · Riley E.: −$300.00, available $800.00 → $500.00"
  line: (account: string, owner: string | null, signed: string, before: string | null, after: string | null) =>
    `${account}${owner ? ` · ${owner}` : ""}: ${signed}${before !== null && after !== null ? `, available ${before} → ${after}` : ""}`,
  postsNow: (members: number) => (members > 1 ? "This posts now and both members are told." : "This posts now and the member is told."),
  waits: "This waits for a second approver. Nothing moves until then.",
  confirmNow: "Reverse transaction",
  confirmLater: "Send for approval",
  sending: "Sending…",
  viewRequest: "See the request",
  viewReversal: "See the reversal",
};

export const reversalsContent = {
  title: "Reversals",
  intro: "Requests to reverse a posted transaction. $1,000.00 and above wait for a second approver.",
  introMine: "Your requests to reverse a posted transaction. $1,000.00 and above wait for a compliance admin to approve.",
  mine: "Your requests",
  queue: (count: number) => `Waiting for approval (${count})`,
  queueTitle: "Waiting for approval",
  all: "All requests",
  waitingCount: (count: number) => (count === 1 ? "1 waiting, oldest first." : `${count} waiting, oldest first.`),
  loading: "Loading reversal requests",
  empty: "No reversal requests yet.",
  emptyQueue: "Nothing is waiting for approval.",
  requested: (name: string, at: string) => `Requested by ${name} · ${at}`,
  showMore: "Show more",
  loadingMore: "Loading…",
};

export const reversalContent = {
  title: "Reversal request",
  loading: "Loading the reversal request",
  back: "Back to reversals",
  request: "Request",
  rows: {
    reference: "Transaction",
    date: "Date",
    type: "Type",
    total: "Total",
    reason: "Reason",
    note: "Note for staff",
    requestedBy: "Requested by",
    members: "Members",
    approvedBy: "Approved by",
    approvalNote: "Approval note",
    rejectedBy: "Rejected by",
    rejectReason: "Reason for rejecting",
    rejectNote: "Note",
    reversal: "Reversal",
  },
  entries: "Entries of the transaction",
  effect: "What the reversal does",
  sides,
  steps: "Steps",
  stepRequested: (name: string, at: string) => `Requested by ${name} · ${at}`,
  stepPosted: (at: string) => `Posted · ${at}`,
  stepApproved: (name: string, at: string) => `Approved and posted by ${name} · ${at}`,
  stepRejected: (name: string, at: string) => `Rejected by ${name} · ${at}`,
  stepCancelled: (at: string) => `Cancelled by the requester · ${at}`,
  ownRequest: "You requested this, so another compliance admin must approve it.",
  waiting: "Waiting for a compliance admin to approve it. Nothing has moved.",
  donePosted: "The transaction was reversed. Every member it touches is told.",
  donePending: "Sent for approval. Nothing moves until another compliance admin approves it.",
  approve: "Approve",
  reject: "Reject",
  cancelRequest: "Cancel request",
  approveTitle: "Approve and post this reversal?",
  approveBody: (reference: string) => `Reverse ${reference} now. What happens to each account:`,
  approveNote: "Approval note",
  approveNoteHelp: "Optional. Never shown to the member.",
  rejectTitle: "Reject this reversal?",
  rejectBody: (reference: string) => `Reject the request to reverse ${reference}. Nothing moves and the requester sees your reason.`,
  rejectNote: "Note for staff",
  cancelTitle: "Cancel this request?",
  cancelBody: (reference: string) => `Cancel your request to reverse ${reference}. Nothing moves.`,
  keepRequest: "Keep request",
  keep: "Cancel",
  approved: "The reversal was approved and posted.",
  rejected: "The request was rejected. Nothing moved.",
  cancelled: "The request was cancelled. Nothing moved.",
};

export const reversalStatusTones = {
  [ReversalStatus.Pending]: "warning",
  [ReversalStatus.Posted]: "success",
  [ReversalStatus.Rejected]: "error",
  [ReversalStatus.Cancelled]: "neutral",
} as const;
