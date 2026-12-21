import { AccountStatus, AccountType, CashDirection, CashRejectReason, CashStatus, MemberStatus, StaffRole } from "@/utils/enum";

// Cash at the counter (D104-D110; design.md §16).

// Mirrors ICashRequestDto in src/lib/server/cash/interface.ts.
export interface CashRequest {
  id: string;
  status: CashStatus;
  direction: CashDirection;
  amountCents: number;
  member: { id: string; name: string };
  account: { id: string; type: AccountType; masked: string };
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

export interface CashTotals {
  depositedCents: number;
  withdrawnCents: number;
  differenceCents: number;
  scope: "mine" | "everyone";
}

export interface CashRequestPage {
  requests: CashRequest[];
  count: number;
  waiting: number | null;
  today: CashTotals;
  nextCursor: string | null;
}

export interface CashRequestDetails {
  request: CashRequest;
  effect: { availableBeforeCents: number; availableAfterCents: number; accountStatus: AccountStatus };
}

export interface CashQuoteAccount {
  id: string;
  type: AccountType;
  masked: string;
  availableCents: number;
}

// What the form needs (D108): no amount in it.
export interface CashQuote {
  member: { id: string; name: string; status: MemberStatus };
  accounts: CashQuoteAccount[];
  today: { depositedCents: number; withdrawnCents: number };
  limits: { perRequestCents: number; perDayCents: number; secondApproverFromCents: number };
  approver: boolean;
}

export interface CashFormPageProps {
  memberId: string;
}

export interface CashRequestIdProps {
  requestId: string;
}
