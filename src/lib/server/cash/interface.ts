import { HydratedDocument, Types } from "mongoose";
import { StaffRole } from "../staff/enum";
import { CashDirection, CashRejectReason, CashStatus, CashView } from "./enum";

export interface ICashStaffRef {
  staffId: Types.ObjectId;
  role: StaffRole;
}

export interface ICashRequest {
  publicId: string;
  memberId: Types.ObjectId;
  accountId: Types.ObjectId;
  direction: CashDirection;
  amountCents: number;
  note: string | null;
  // Withdrawals only: the ticked "I've checked the member's ID." (D108).
  idChecked: boolean | null;
  requestedBy: ICashStaffRef;
  requestedAt: Date;
  requestedOn: string;
  // The cash posted for this member, direction and day before it, read in
  // the transaction that made it (D106).
  postedBeforeCents: number;
  requiresSecondApprover: boolean;
  status: CashStatus;
  approvedBy?: ICashStaffRef | null;
  approvalNote?: string | null;
  rejectedBy?: ICashStaffRef | null;
  rejectReason?: CashRejectReason | null;
  rejectNote?: string | null;
  cancelledAt?: Date | null;
  decidedAt?: Date | null;
  journalId?: Types.ObjectId | null;
  postedOn?: string | null;
  availableBeforeCents?: number | null;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

export type CashRequestDocument = HydratedDocument<ICashRequest>;

export interface ICashDay {
  memberId: Types.ObjectId;
  date: string;
  depositedCents: number;
  withdrawnCents: number;
  postings: number;
}

export interface IPostCashInput {
  member: string;
  accountId: string;
  direction: CashDirection;
  amountCents: number;
  note?: string | null;
  idChecked?: boolean;
}

export interface IApproveCashInput {
  note?: string | null;
}

export interface IRejectCashInput {
  reason: CashRejectReason;
  note?: string | null;
}

export interface ICashListQuery {
  view: CashView;
  cursor?: string;
}

export interface ICashQuoteQuery {
  member: string;
}

// One request as staff see it (D110): never a database id.
export interface ICashRequestDto {
  id: string;
  status: CashStatus;
  direction: CashDirection;
  amountCents: number;
  member: { id: string; name: string };
  account: { id: string; type: string; masked: string };
  note: string | null;
  idChecked: boolean | null;
  requestedBy: string;
  requestedByRole: StaffRole;
  requestedAt: string;
  needsSecondApprover: boolean;
  postedBeforeCents: number;
  approvedBy: string | null;
  approvalNote: string | null;
  rejectedBy: string | null;
  rejectReason: CashRejectReason | null;
  rejectNote: string | null;
  decidedAt: string | null;
  reference: string | null;
  postedOn: string | null;
  canApprove: boolean;
  canCancel: boolean;
  isMine: boolean;
}
