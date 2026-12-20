import { ReversalRejectReason, ReversalReason, ReversalStatus, TransactionType } from "@/utils/enum";

// Staff reversals (D75; design.md, Phase 6B).

// Mirrors IReversalEntryDto in src/lib/server/reversal/interface.ts.
export interface ReversalEntry {
  account: string;
  owner: string | null;
  side: "debit" | "credit";
  amountCents: number;
  availableBeforeCents: number | null;
  availableAfterCents: number | null;
}

export interface ReversalJournal {
  reference: string;
  type: TransactionType;
  effectiveDate: string;
  postedAt: string;
  totalCents: number;
}

// Mirrors IReversalQuoteDto.
export interface ReversalQuote {
  journal: ReversalJournal;
  entries: ReversalEntry[];
  effect: ReversalEntry[];
  reversible: boolean;
  why: string | null;
  refusal: string | null;
  needsSecondApprover: boolean;
  request: { id: string; status: ReversalStatus } | null;
  reversedBy: string | null;
}

// Mirrors IReversalRequestDto.
export interface ReversalRequest {
  id: string;
  status: ReversalStatus;
  journal: { reference: string; type: TransactionType; totalCents: number };
  reason: ReversalReason;
  note: string | null;
  requestedBy: string;
  requestedAt: string;
  needsSecondApprover: boolean;
  approvedBy: string | null;
  approvalNote: string | null;
  rejectedBy: string | null;
  rejectReason: ReversalRejectReason | null;
  rejectNote: string | null;
  decidedAt: string | null;
  reversalReference: string | null;
  canApprove: boolean;
  canCancel: boolean;
  members: string[];
}

export interface ReversalRequestPage {
  requests: ReversalRequest[];
  count: number;
  nextCursor: string | null;
}

// GET /staff/reversals/[id].
export interface ReversalRequestDetails {
  request: ReversalRequest;
  journal: ReversalJournal;
  entries: ReversalEntry[];
  effect: ReversalEntry[];
}

export interface ReverseTransactionPageProps {
  memberId: string;
}

export interface ReversalIdProps {
  requestId: string;
}
