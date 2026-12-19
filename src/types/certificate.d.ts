import { InterestSummary } from "@/types/account";
import { AccountStatus, AccountType, CertificateAction, CertificateTermResult } from "@/utils/enum";

// Mirrors ICertificateQuoteDto in src/lib/server/certificate/interface.ts.
export interface CertificateQuote {
  rateBps: number;
  apyBps: number;
  termMonths: number;
  startedOn: string;
  maturesOn: string;
  penaltyCents: number | null;
  penaltyDays: number;
  graceDays: number;
  minOpenCents: number;
  maxOpenCents: number;
  openCount: number;
  maxOpen: number;
}

// Mirrors ICloseQuoteDto.
export interface CloseQuote {
  interestCents: number;
  penaltyCents: number;
  payoutCents: number;
  isInGrace: boolean;
  graceEndsOn: string | null;
  hasMatured: boolean;
}

// Mirrors ICertificateTermDto.
export interface CertificateTerm {
  term: number;
  startedOn: string;
  maturesOn: string;
  rateBps: number;
  apyBps: number;
  startingBalanceCents: number;
  endedOn: string | null;
  result: CertificateTermResult | null;
  note: string | null;
}

// Mirrors ICertificateDto.
export interface Certificate {
  id: string;
  maskedNumber: string;
  status: AccountStatus;
  balanceCents: number;
  openedOn: string;
  term: number;
  startedOn: string;
  maturesOn: string;
  daysLeft: number;
  rateBps: number;
  apyBps: number;
  startingBalanceCents: number;
  graceEndsOn: string | null;
  isInGrace: boolean;
  choice: { action: CertificateAction; toAccount: { id: string; type: AccountType; maskedNumber: string } | null };
  canChangeChoice: boolean;
  closedOn: string | null;
  terms: CertificateTerm[];
  interest: InterestSummary;
}

export interface CertificateForm {
  fromId: string;
  amount: string;
  action: CertificateAction;
  toId: string;
  termsAccepted: boolean;
}

export type CertificateErrors = Partial<Record<"fromAccountId" | "amountCents" | "toAccountId" | "termsAccepted" | "form", string>>;
