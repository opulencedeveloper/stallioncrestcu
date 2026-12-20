import { HydratedDocument, Types } from "mongoose";
import { AuditAction } from "../audit/enum";
import { IInitiator } from "../ledger/interface";
import { HoldReason, HoldReleaseReason, HoldStatus, StaffHoldReason } from "./enum";

export interface IHold {
  publicId?: string;
  accountId: Types.ObjectId;
  amountCents: number;
  reason: HoldReason;
  status: HoldStatus;
  note: string | null;
  placedBy: { type: string; id: string | null };
  // "YYYY-MM-DD" in New York, when the day is known from the start.
  releaseOn: string | null;
  // The transfer it belongs to: only that transfer's steps end it.
  relatedId: Types.ObjectId | null;
  endedBy: { type: string; id: string | null } | null;
  endedAt: Date | null;
  staffReason?: StaffHoldReason;
  availableAtPlacingCents?: number;
  releaseReason?: HoldReleaseReason;
  releaseNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type HoldDocument = HydratedDocument<IHold>;

export interface IPlaceHoldRequest {
  accountId: string;
  amountCents: number;
  reason: HoldReason;
  placedBy: IInitiator;
  note?: string;
  releaseOn?: string;
  relatedId?: string;
  // Staff holds only (D69).
  staffReason?: StaffHoldReason;
}

// What a staff action adds to a hold's audit record (Phase 6A).
export interface IHoldAuditExtras {
  action?: AuditAction;
  role?: string;
  sessionId?: string;
  reason?: string;
  details?: Record<string, unknown>;
}

// POST /api/v1/staff/members/[publicId]/holds (D69).
export interface IPlaceStaffHoldInput {
  accountId: string;
  amountCents: number;
  reason: StaffHoldReason;
  note?: string | null;
  until?: string | null;
}

// POST …/holds/[holdId]/release (D70).
export interface IReleaseHoldInput {
  reason: HoldReleaseReason;
  note?: string | null;
}

// A hold as staff see it (D68): no database id, no account number.
export interface IStaffHoldDto {
  id: string | null;
  accountId: string;
  kind: HoldReason;
  // A transfer hold: true when the money comes from another bank (its
  // hold keeps a deposit until it's available), false when it goes out.
  fromOtherBank: boolean;
  // A check deposit hold: the day the check is collected, which an early
  // release doesn't change (D70).
  collectsOn: string | null;
  status: HoldStatus;
  amountCents: number;
  releaseOn: string | null;
  releasable: boolean;
  staffReason: StaffHoldReason | null;
  note: string | null;
  placedBy: string | null;
  placedAt: string;
  endedAt: string | null;
}
