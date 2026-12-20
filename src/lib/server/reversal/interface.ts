import { HydratedDocument, Types } from "mongoose";
import { JournalType } from "../ledger/enum";
import { StaffRole } from "../staff/enum";
import { ReversalRejectReason, ReversalReason, ReversalStatus, ReversalView } from "./enum";

export interface IStaffRef {
  staffId: Types.ObjectId;
  role: StaffRole;
}

// One member account a posted reversal debited, and what it had available
// in that transaction (D75: never below zero).
export interface IReversalDebit {
  accountId: Types.ObjectId;
  amountCents: number;
  availableBeforeCents: number;
}

export interface IReversalRequest {
  publicId: string;
  journalId: Types.ObjectId;
  journalReference: string;
  journalType: JournalType;
  amountCents: number;
  memberIds: Types.ObjectId[];
  reason: ReversalReason;
  note: string | null;
  requestedBy: IStaffRef;
  requestedAt: Date;
  requiresSecondApprover: boolean;
  status: ReversalStatus;
  // True while pending or posted: one per journal (unique where true).
  active?: true;
  approvedBy?: IStaffRef | null;
  approvalNote?: string | null;
  rejectedBy?: IStaffRef | null;
  rejectReason?: ReversalRejectReason | null;
  rejectNote?: string | null;
  cancelledAt?: Date | null;
  decidedAt?: Date | null;
  reversalJournalId?: Types.ObjectId | null;
  debits: IReversalDebit[];
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

export type ReversalRequestDocument = HydratedDocument<IReversalRequest>;

export interface IRequestReversalInput {
  reference: string;
  reason: ReversalReason;
  note?: string | null;
}

export interface IApproveReversalInput {
  note?: string | null;
}

export interface IRejectReversalInput {
  reason: ReversalRejectReason;
  note?: string | null;
}

export interface IReversalListQuery {
  view: ReversalView;
  cursor?: string;
}

// As staff see one side of a journal: masked, never an id or a number.
export interface IReversalEntryDto {
  account: string;
  owner: string | null;
  side: "debit" | "credit";
  amountCents: number;
  // Member accounts only: available now and after the reversal.
  availableBeforeCents: number | null;
  availableAfterCents: number | null;
}

export interface IReversalQuoteDto {
  journal: { reference: string; type: JournalType; effectiveDate: string; postedAt: string; totalCents: number };
  // The original's entries as they were posted.
  entries: IReversalEntryDto[];
  // What the reversal would do to each account now (sides swapped).
  effect: IReversalEntryDto[];
  reversible: boolean;
  why: string | null;
  refusal: string | null;
  needsSecondApprover: boolean;
  request: { id: string; status: ReversalStatus } | null;
  reversedBy: string | null;
}

export interface IReversalRequestDto {
  id: string;
  status: ReversalStatus;
  journal: { reference: string; type: JournalType; totalCents: number };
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
  // What this staff member may do with it now.
  canApprove: boolean;
  canCancel: boolean;
  members: string[];
}
