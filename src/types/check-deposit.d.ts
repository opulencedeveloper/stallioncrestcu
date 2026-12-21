import { AccountType, CheckDepositStatus, CheckRejectReason, CheckSide } from "@/utils/enum";

// Mirrors ICheckDto in src/lib/server/check-deposit/interface.ts: every
// value the page draws on a check (D101).
export interface DrawnCheck {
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

export interface CheckDrawingProps {
  check: DrawnCheck;
  side: CheckSide;
  label: string;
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
}

// Mirrors ICheckDepositDetailsDto.
export interface CheckDepositDetails extends CheckDeposit {
  check: DrawnCheck;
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
  wasRejected: boolean;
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
  check: DrawnCheck;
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

export interface DepositForm {
  accountId: string;
  amount: string;
}

export type DepositErrors = Partial<Record<"accountId" | "amountCents" | "form", string>>;
