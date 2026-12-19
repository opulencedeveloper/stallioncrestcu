import { AccountType, CheckDepositStatus, CheckImageSide, CheckRejectReason } from "@/utils/enum";

// Mirrors ICheckImageDto in src/lib/server/check-deposit/interface.ts.
export interface CheckImage {
  id: string;
  side: CheckImageSide;
  width: number;
  height: number;
}

// Mirrors ICheckDepositDto.
export interface CheckDeposit {
  id: string;
  status: CheckDepositStatus;
  amountCents: number;
  account: { id: string; type: AccountType; maskedNumber: string };
  submittedAt: string;
  steps: { status: CheckDepositStatus; at: string }[];
  rejectReason: CheckRejectReason | null;
  firstReleaseOn: string | null;
  firstReleaseCents: number | null;
  secondReleaseOn: string | null;
  imagesDeleted: boolean;
}

// Mirrors ICheckDepositPageDto.
export interface CheckDepositPage {
  deposits: CheckDeposit[];
  leftTodayCents: number;
  perCheckCents: number;
  perDayCents: number;
}

// Mirrors IStaffCheckRowDto.
export interface StaffCheckRow {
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

// Mirrors IStaffCheckQueueDto.
export interface StaffCheckQueue {
  deposits: StaffCheckRow[];
  waiting: number;
  page: number;
  pages: number;
}

// Mirrors IStaffCheckDetailsDto.
export interface StaffCheckDetails extends StaffCheckRow {
  account: { type: AccountType; maskedNumber: string; status: string };
  images: { front: CheckImage | null; back: CheckImage | null };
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

export interface DepositForm {
  accountId: string;
  amount: string;
  front: CheckImage | null;
  back: CheckImage | null;
}

export type DepositErrors = Partial<Record<"accountId" | "amountCents" | "frontImageId" | "backImageId" | "form", string>>;
