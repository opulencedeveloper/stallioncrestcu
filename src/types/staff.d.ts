import { Account, InterestSummary, StatementSummary } from "@/types/account";
import { CheckDeposit } from "@/types/check-deposit";
import { Address } from "@/types/member";
import { Payee } from "@/types/payee";
import { Schedule } from "@/types/schedule";
import { AccountStatus, AccountType, CardStatus, Citizenship, Eligibility, EmploymentStatus, HoldKind, MemberLockReason, MemberStatus, PastActivityDirection, StaffHoldReason } from "@/utils/enum";

// Staff console types (Phase 6A).

export interface StaffLoadErrorProps {
  message: string;
  // The answer's HTTP status; null when no answer came.
  status: number | null;
  onRetry: () => void;
}

// Mirrors IMemberSearchRowDto in src/lib/server/staff-member/interface.ts.
export interface StaffMemberRow {
  id: string;
  firstName: string;
  lastName: string;
  memberNumber: string;
  maskedEmail: string;
  status: MemberStatus;
  joinedOn: string;
}

// Mirrors IMemberSearchPageDto.
export interface StaffMemberSearchPage {
  members: StaffMemberRow[];
  nextCursor: string | null;
}

// Mirrors IStaffHoldDto in src/lib/server/hold/interface.ts.
export interface StaffHold {
  id: string | null;
  accountId: string;
  kind: HoldKind;
  fromOtherBank: boolean;
  collectsOn: string | null;
  status: string;
  amountCents: number;
  releaseOn: string | null;
  releasable: boolean;
  staffReason: StaffHoldReason | null;
  note: string | null;
  placedBy: string | null;
  placedAt: string;
  endedAt: string | null;
}

// Mirrors IStaffCardDto.
export interface StaffCard {
  id: string;
  last4: string;
  expMonth: number;
  expYear: number;
  status: CardStatus;
  lostOn: string | null;
  accountMaskedNumber: string;
}

export interface StaffAccount extends Account {
  holds: StaffHold[];
}

// Mirrors IStaffMemberDto.
export interface StaffMember {
  member: {
    id: string;
    firstName: string;
    lastName: string;
    memberNumber: string;
    email: string;
    phone: string;
    address: Address;
    // Null until a member from before Phase 7B finishes their details; only
    // the last 4 of the number ever comes (D99).
    ssnLast4: string | null;
    citizenship: Citizenship | null;
    employmentStatus: EmploymentStatus | null;
    occupation: string | null;
    eligibility: Eligibility | null;
    status: MemberStatus;
    joinedOn: string;
    twoStepOn: boolean;
    activeSessions: number;
    lock: { at: string; by: string | null; reason: MemberLockReason; note: string | null } | null;
  };
  accounts: StaffAccount[];
  cards: StaffCard[];
  checkDeposits: CheckDeposit[];
  schedules: Schedule[];
  payees: Payee[];
  today: string;
}

// Mirrors IStaffAccountDetailsDto.
export interface StaffAccountDetails {
  member: Pick<StaffMember["member"], "id" | "firstName" | "lastName" | "memberNumber" | "status">;
  account: StaffAccount;
  interest: InterestSummary | null;
  statements: StatementSummary[];
  today: string;
}

// An action of the member page that asks first (design.md §7, Phase 6A).
export interface StaffActionDialogProps {
  isOpen: boolean;
  title: string;
  body: string;
  // Lines under the sentence: what happens to each account (Phase 6B).
  lines?: string[];
  confirm: string;
  // The reasons in words, by value; null: no reason asked (an approval).
  reasons: Record<string, string> | null;
  // Required when the reason is "other".
  noteLabel: string;
  noteHelp?: string;
  url: string;
  // Sent with the reason and the note (a dispute's outcome).
  fields?: Record<string, string>;
  testId?: string;
  // False: no note is asked or sent (a cancel takes an empty body).
  withNote?: boolean;
  // The answer's data; "Nothing changed" answers come with their words.
  onDone: (message: string, changed: boolean) => void;
  onClose: () => void;
}

export interface StaffMemberIdProps {
  memberId: string;
}

export interface StaffAccountPageProps extends StaffMemberIdProps {
  accountId: string;
}

export interface StaffStatementPageProps extends StaffAccountPageProps {
  period: string;
}

// Past activity a Manager adds (owner, 2026-12-25). Mirrors
// IPastActivityAccountDto in src/lib/server/past-activity/interface.ts.
export interface PastActivityAccount {
  id: string;
  type: AccountType;
  maskedNumber: string;
  status: AccountStatus;
  balanceCents: number;
  availableCents: number;
  openedOn: string;
  earliestDate: string | null;
  buildingHistory: boolean;
}

// Mirrors IPastActivityFormDto.
export interface PastActivityForm {
  member: { firstName: string; lastName: string };
  today: string;
  maxAmountCents: number;
  maxDescriptionLength: number;
  accounts: PastActivityAccount[];
}

// Mirrors IPastActivityEntryDto.
export interface PastActivityEntry {
  reference: string;
  date: string;
  direction: PastActivityDirection;
  amountCents: number;
  description: string;
}
