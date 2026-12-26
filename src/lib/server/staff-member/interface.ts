import { IAccountDto } from "../account/interface";
import { ICheckDepositDto } from "../check-deposit/interface";
import { IStaffHoldDto } from "../hold/interface";
import { Citizenship, Eligibility, EmploymentStatus, MemberDeleteReason, MemberLockReason, MemberRevokeReason, MemberStatus, MemberUnlockReason } from "../member/enum";
import { IMemberAddress } from "../member/interface";
import { IPayeeDto } from "../payee/interface";
import { IScheduleDto } from "../schedule/interface";
import { CardStatus } from "../card/enum";
import { IInterestSummaryDto } from "../interest/interface";
import { IStatementSummaryDto } from "../statement/interface";

// GET /api/v1/staff/members?q=&cursor= (D67).
export interface IMemberSearchQuery {
  q: string;
  cursor?: string;
}

// One row of the search: never a database id or the whole email.
export interface IMemberSearchRowDto {
  id: string;
  firstName: string;
  lastName: string;
  memberNumber: string;
  maskedEmail: string;
  status: MemberStatus;
  joinedOn: string;
}

export interface IMemberSearchPageDto {
  members: IMemberSearchRowDto[];
  nextCursor: string | null;
}

// A card as staff see it: never a PIN or anything about one (D68).
export interface IStaffCardDto {
  id: string;
  last4: string;
  expMonth: number;
  expYear: number;
  status: CardStatus;
  lostOn: string | null;
  accountMaskedNumber: string;
}

export interface IStaffAccountDto extends IAccountDto {
  holds: IStaffHoldDto[];
}

// GET /api/v1/staff/members/[publicId] (D68).
export interface IStaffMemberDto {
  member: {
    id: string;
    firstName: string;
    lastName: string;
    memberNumber: string;
    email: string;
    phone: string;
    address: IMemberAddress;
    // Null on a member from before Phase 7B who hasn't finished their
    // details; never more of the number than its last 4 (D99).
    ssnLast4: string | null;
    citizenship: Citizenship | null;
    employmentStatus: EmploymentStatus | null;
    occupation: string | null;
    eligibility: Eligibility | null;
    status: MemberStatus;
    joinedOn: string;
    twoStepOn: boolean;
    activeSessions: number;
    // While staff locked it: when, by whom (short name), why; the note is
    // for staff only and never reaches the member.
    lock: { at: string; by: string | null; reason: MemberLockReason; note: string | null } | null;
  };
  accounts: IStaffAccountDto[];
  cards: IStaffCardDto[];
  checkDeposits: ICheckDepositDto[];
  schedules: IScheduleDto[];
  payees: IPayeeDto[];
  today: string;
}

// GET …/accounts/[accountId].
export interface IStaffAccountDetailsDto {
  member: { id: string; firstName: string; lastName: string; memberNumber: string; status: MemberStatus };
  account: IStaffAccountDto;
  interest: IInterestSummaryDto | null;
  statements: IStatementSummaryDto[];
  today: string;
}

// POST …/lock, …/unlock and …/sessions/revoke (D71, D73).
export interface ILockMemberInput {
  reason: MemberLockReason;
  note?: string | null;
}

export interface IUnlockMemberInput {
  reason: MemberUnlockReason;
  note?: string | null;
}

export interface IRevokeSessionsInput {
  reason: MemberRevokeReason;
  note?: string | null;
}

// POST …/delete (owner, 2026-12-26).
export interface IDeleteMemberInput {
  reason: MemberDeleteReason;
}
