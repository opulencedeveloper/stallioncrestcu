import { HydratedDocument, Types } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { JournalType } from "../ledger/enum";
import { StaffRole } from "../staff/enum";
import { DisputeAction, DisputeOutcome, DisputeReason, DisputeStatus } from "./enum";

export interface IDisputeStep {
  action: DisputeAction;
  at: Date;
  by: { type: AuditActorType; id: string | null; role: StaffRole | null };
  reason: string | null;
  // Staff only, never in a member answer.
  note: string | null;
}

export interface IDispute {
  publicId: string;
  memberId: Types.ObjectId;
  accountId: Types.ObjectId;
  journalId: Types.ObjectId;
  journalReference: string;
  journalType: JournalType;
  entryId: Types.ObjectId;
  // True unless withdrawn: one dispute that counts per entry, for good.
  counts?: true;
  entryAmountCents: number;
  entryDate: string;
  // What the member saw on the row, for the lists.
  entryText: string;
  amountCents: number;
  reason: DisputeReason;
  description: string;
  status: DisputeStatus;
  // 1-10 while open.
  slot?: number;
  submittedOn: string;
  provisionalCents: number;
  provisionalJournalId: Types.ObjectId | null;
  resolutionJournalId: Types.ObjectId | null;
  takenBackCents: number | null;
  shortfallCents: number | null;
  availableAtResolutionCents: number | null;
  resolvedAt: Date | null;
  idempotencyKey: string;
  requestHash: string;
  revision: number;
  history: IDisputeStep[];
  createdAt: Date;
  updatedAt: Date;
}

export type DisputeDocument = HydratedDocument<IDispute>;

export interface ISubmitDisputeInput {
  accountId: string;
  reference: string;
  reason: DisputeReason;
  amountCents: number;
  description: string;
}

export interface IDisputeQuoteQuery {
  accountId: string;
  reference: string;
}

export interface IProvisionalCreditInput {
  reason: string;
  note?: string | null;
}

export interface IResolveDisputeInput {
  outcome: DisputeOutcome;
  reason: string;
  note?: string | null;
}

// As the member sees a dispute: never a staff note, a staff name or an id
// other than its own public one.
export interface IMemberDisputeDto {
  id: string;
  reference: string;
  status: DisputeStatus;
  amountCents: number;
  entryAmountCents: number;
  account: { id: string; type: string; maskedNumber: string };
  transaction: { reference: string; type: JournalType; date: string; text: string };
  reason: DisputeReason;
  description: string;
  submittedAt: string;
  provisionalCents: number;
  takenBackCents: number | null;
  resolvedAt: string | null;
  steps: { action: DisputeAction; at: string }[];
  canWithdraw: boolean;
}
