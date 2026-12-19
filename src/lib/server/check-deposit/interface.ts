import { HydratedDocument, Types } from "mongoose";
import { AccountType } from "../account/enum";
import { CheckDepositStatus, CheckImageSide, CheckRejectReason } from "./enum";

export interface ICheckClaim {
  staffId: Types.ObjectId;
  staffName: string;
  at: Date;
  until: Date;
}

export interface ICheckHistory {
  status: CheckDepositStatus;
  at: Date;
  // "member", "staff" or "job" with an id; never shown to the member.
  by: { type: string; id: string | null };
}

export interface ICheckDeposit {
  publicId: string;
  memberId: Types.ObjectId;
  accountId: Types.ObjectId;
  amountCents: number;
  frontImageId: Types.ObjectId;
  backImageId: Types.ObjectId;
  status: CheckDepositStatus;
  submittedAt: Date;
  submittedOn: string;
  claim: ICheckClaim | null;
  reviewedAmountCents: number | null;
  rejectReason: CheckRejectReason | null;
  staffNote: string | null;
  decidedBy: Types.ObjectId | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  bankingDay: string | null;
  firstReleaseOn: string | null;
  secondReleaseOn: string | null;
  journalId: Types.ObjectId | null;
  holdIds: Types.ObjectId[];
  collectionJournalId: Types.ObjectId | null;
  collectedAt: Date | null;
  imagesDeleteAfter: Date | null;
  imagesDeletedAt: Date | null;
  idempotencyKey: string;
  requestHash: string;
  revision: number;
  history: ICheckHistory[];
  createdAt: Date;
}
export type CheckDepositDocument = HydratedDocument<ICheckDeposit>;

export interface ICheckImage {
  publicId: string;
  memberId: Types.ObjectId;
  side: CheckImageSide;
  fileId: Types.ObjectId | null;
  sha256: string;
  receivedBytes: number;
  width: number;
  height: number;
  depositId: Types.ObjectId | null;
  uploadedAt: Date;
  deleteAfter: Date;
  deletedAt: Date | null;
}
export type CheckImageDocument = HydratedDocument<ICheckImage>;

// POST /api/v1/check-deposits (D63).
export interface ISubmitCheckBody {
  accountId: string;
  amountCents: number;
  frontImageId: string;
  backImageId: string;
}

// POST /api/v1/staff/check-deposits/[id]/approve and …/reject (D66).
export interface IApproveCheckBody {
  amountCents: number;
}
export interface IRejectCheckBody {
  reason: CheckRejectReason;
  note?: string;
}

export interface ICheckImageDto {
  id: string;
  side: CheckImageSide;
  width: number;
  height: number;
}

export interface ICheckStepDto {
  status: CheckDepositStatus;
  at: string;
}

// What the member sees of a deposit: never the staff note or who reviewed it.
export interface ICheckDepositDto {
  id: string;
  status: CheckDepositStatus;
  amountCents: number;
  account: { id: string; type: AccountType; maskedNumber: string };
  submittedAt: string;
  steps: ICheckStepDto[];
  rejectReason: CheckRejectReason | null;
  // Approved: when the money can be used.
  firstReleaseOn: string | null;
  firstReleaseCents: number | null;
  secondReleaseOn: string | null;
  imagesDeleted: boolean;
}

export interface ICheckDepositPageDto {
  deposits: ICheckDepositDto[];
  // Today's limit left, from submitted, in-review and approved deposits.
  leftTodayCents: number;
  perCheckCents: number;
  perDayCents: number;
}

export interface IStaffCheckRowDto {
  id: string;
  amountCents: number;
  accountType: AccountType;
  memberName: string;
  memberNumber: string;
  submittedAt: string;
  status: CheckDepositStatus;
  claim: { staffName: string; since: string; isMine: boolean } | null;
  hasDuplicate: boolean;
}

export interface IStaffCheckQueueDto {
  deposits: IStaffCheckRowDto[];
  waiting: number;
  page: number;
  pages: number;
}

export interface IStaffCheckDetailsDto extends IStaffCheckRowDto {
  account: { type: AccountType; maskedNumber: string; status: string };
  images: { front: ICheckImageDto | null; back: ICheckImageDto | null };
  imagesDeleted: boolean;
  recent: { id: string; amountCents: number; status: CheckDepositStatus; submittedAt: string; rejectReason: CheckRejectReason | null }[];
  duplicates: { id: string; side: CheckImageSide; sameMember: boolean }[];
  canDecide: boolean;
  reviewedAmountCents: number | null;
  rejectReason: CheckRejectReason | null;
  staffNote: string | null;
  decidedAt: string | null;
  // Who decided: their short name.
  decidedBy: string | null;
  bankingDay: string | null;
  firstReleaseOn: string | null;
  secondReleaseOn: string | null;
  collectedAt: string | null;
}
