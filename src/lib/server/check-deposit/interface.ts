import { HydratedDocument, Types } from "mongoose";
import { AccountType } from "../account/enum";
import { CheckDepositStatus, CheckRejectReason } from "./enum";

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
  checkId: Types.ObjectId;
  holdsCheck: boolean;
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
  idempotencyKey: string;
  requestHash: string;
  revision: number;
  history: ICheckHistory[];
  createdAt: Date;
}
export type CheckDepositDocument = HydratedDocument<ICheckDeposit>;

// A check the app made (D101).
export interface ICheck {
  publicId: string;
  memberId: Types.ObjectId;
  payee: string;
  amountCents: number;
  checkNumber: string;
  writtenOn: string;
  bankName: string;
  routingNumber: string;
  payer: string;
  accountNumber: string;
  backNumber: string;
  createdAt: Date;
  // 24 hours after it was made; null for good once a deposit took it.
  deleteAfter: Date | null;
}
export type CheckDocument = HydratedDocument<ICheck>;

// POST /api/v1/check-deposits/checks (D101).
export interface IMakeCheckBody {
  amountCents: number;
}

// POST /api/v1/check-deposits (D63, D101).
export interface ISubmitCheckBody {
  accountId: string;
  amountCents: number;
  checkId: string;
}

// POST /api/v1/staff/check-deposits/[id]/approve and …/reject (D66).
export interface IApproveCheckBody {
  amountCents: number;
}
export interface IRejectCheckBody {
  reason: CheckRejectReason;
  note?: string;
}

// Every value on the check, for the page to draw (D101).
export interface ICheckDto {
  id: string;
  payee: string;
  amountCents: number;
  number: string;
  writtenOn: string;
  bankName: string;
  routingNumber: string;
  payer: string;
  accountNumber: string;
  backNumber: string;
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
}

// One deposit on its own page, with its check.
export interface ICheckDepositDetailsDto extends ICheckDepositDto {
  check: ICheckDto;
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
  // The same check was deposited before and rejected (D101).
  wasRejected: boolean;
}

export interface IStaffCheckQueueDto {
  deposits: IStaffCheckRowDto[];
  waiting: number;
  page: number;
  pages: number;
}

export interface IStaffCheckDetailsDto extends IStaffCheckRowDto {
  account: { type: AccountType; maskedNumber: string; status: string };
  check: ICheckDto;
  earlierRejection: { id: string; rejectedOn: string } | null;
  recent: { id: string; amountCents: number; status: CheckDepositStatus; submittedAt: string; rejectReason: CheckRejectReason | null }[];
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
