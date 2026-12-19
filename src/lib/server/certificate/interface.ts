import { AccountStatus, CertificateAction, CertificateTermResult } from "../account/enum";
import { IInterestSummaryDto } from "../interest/interface";
import { ITransferAccountDto } from "../transfer/interface";

// POST /api/v1/certificates (D60).
export interface IOpenCertificateBody {
  fromAccountId: string;
  amountCents: number;
  maturity: IMaturityChoiceBody;
  // "I've read the certificate terms": always true, or the request is refused.
  termsAccepted: boolean;
}

// What happens at maturity: renew, or the money to the member's own
// checking or savings (D61).
export interface IMaturityChoiceBody {
  action: CertificateAction;
  toAccountId?: string;
}

// POST /api/v1/certificates/[id]/close (D62).
export interface ICloseCertificateBody {
  toAccountId: string;
}

// The terms a certificate opened today would have, for the review (D60).
export interface ICertificateQuoteDto {
  rateBps: number;
  apyBps: number;
  termMonths: number;
  startedOn: string;
  maturesOn: string;
  // For the amount asked about; null without one.
  penaltyCents: number | null;
  penaltyDays: number;
  graceDays: number;
  minOpenCents: number;
  maxOpenCents: number;
  openCount: number;
  maxOpen: number;
}

// The exact figures the close confirm dialog shows (D62).
export interface ICloseQuoteDto {
  interestCents: number;
  penaltyCents: number;
  payoutCents: number;
  isInGrace: boolean;
  graceEndsOn: string | null;
  // The maturity date came: no penalty, the term is over.
  hasMatured: boolean;
}

export interface ICertificateTermDto {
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

// A certificate's own page (D60).
export interface ICertificateDto {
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
  choice: { action: CertificateAction; toAccount: ITransferAccountDto | null };
  canChangeChoice: boolean;
  closedOn: string | null;
  terms: ICertificateTermDto[];
  interest: IInterestSummaryDto;
}
