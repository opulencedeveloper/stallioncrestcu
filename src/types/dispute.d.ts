import { AccountType, DisputeAction, DisputeReason, DisputeStatus, TransactionType } from "@/utils/enum";

// Member disputes (D76) and their resolution by staff (D77).

export interface DisputedTransaction {
  reference: string;
  type: TransactionType;
  date: string;
  text: string;
}

// Mirrors IMemberDisputeDto in src/lib/server/dispute/interface.ts.
export interface MemberDispute {
  id: string;
  reference: string;
  status: DisputeStatus;
  amountCents: number;
  entryAmountCents: number;
  account: { id: string; type: AccountType; maskedNumber: string };
  transaction: DisputedTransaction;
  reason: DisputeReason;
  description: string;
  submittedAt: string;
  provisionalCents: number;
  takenBackCents: number | null;
  resolvedAt: string | null;
  steps: { action: DisputeAction; at: string }[];
  canWithdraw: boolean;
}

// GET /disputes/quote.
export interface DisputeQuote {
  transaction: DisputedTransaction & { amountCents: number };
  account: { id: string; type: AccountType; maskedNumber: string };
  disputable: boolean;
  why: string | null;
  refusal: string | null;
  maxCents: number;
  dispute: { id: string; status: DisputeStatus } | null;
}

export interface DisputeForm {
  reason: DisputeReason | "";
  amount: string;
  description: string;
}

export type DisputeErrors = Partial<Record<"reason" | "amountCents" | "description" | "form", string>>;

// The staff queue's row.
export interface StaffDisputeRow {
  id: string;
  reference: string;
  status: DisputeStatus;
  amountCents: number;
  type: TransactionType;
  member: { name: string; memberNumber: string } | null;
  submittedAt: string;
}

export interface StaffDisputePage {
  disputes: StaffDisputeRow[];
  count: number;
  nextCursor: string | null;
}

// GET /staff/disputes/[id].
export interface StaffDispute extends StaffDisputeRow {
  entryAmountCents: number;
  transaction: DisputedTransaction;
  entries: { account: string; side: "debit" | "credit"; amountCents: number }[];
  account: { type: AccountType; maskedNumber: string; availableCents: number; open: boolean } | null;
  memberId: string | null;
  reason: DisputeReason;
  description: string;
  provisionalCents: number;
  takenBackCents: number | null;
  shortfallCents: number | null;
  resolvedAt: string | null;
  history: { action: DisputeAction; at: string; by: string; reason: string | null; note: string | null }[];
  canCredit: boolean;
  canResolve: boolean;
}

export interface DisputeIdProps {
  disputeId: string;
}

export interface DisputeTransactionPageProps {
  accountId: string;
}
