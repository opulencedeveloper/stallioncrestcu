import { HydratedDocument, Types } from "mongoose";
import { AccountKind, AccountStatus, AccountType, CertificateAction, CertificateTermResult, GlCode, NormalSide } from "./enum";
import { StaffHoldReason } from "../hold/enum";

export type MemberAccountType = AccountType.Checking | AccountType.Savings;
// Accounts that earn interest (D57, D60).
export type InterestAccountType = AccountType.Savings | AccountType.Certificate;
export type OpeningDeposits = Record<MemberAccountType, number>;

export interface ICertificateTerm {
  term: number;
  startedOn: string;
  maturesOn: string;
  rateBps: number;
  apyBps: number;
  startingBalanceCents: number;
  // Set when the term ends.
  endedOn?: string | null;
  result?: CertificateTermResult | null;
  // Why it renewed against the member's choice, when it did.
  note?: string | null;
}

// A share certificate's own fields (D60-D62). The current term's are
// repeated at the top, so a query can find what is due.
export interface ICertificate {
  termMonths: number;
  term: number;
  // 1 to 5 while open; removed at the close (unique per member).
  slot?: number | null;
  startedOn: string;
  maturesOn: string;
  rateBps: number;
  apyBps: number;
  startingBalanceCents: number;
  // Renewed terms only: the last day of the grace period.
  graceEndsOn: string | null;
  choice: { action: CertificateAction; toAccountId: Types.ObjectId | null };
  // The last term whose 30-day notice was sent.
  noticedTerm: number;
  // Where the opening money came from.
  fromAccountId: Types.ObjectId;
  openKey: string;
  openRequestHash: string;
  closeKey?: string | null;
  closeRequestHash?: string | null;
  // Raised by every change, close and maturity.
  revision: number;
  terms: ICertificateTerm[];
  closedOn: string | null;
}

export interface IAccount {
  kind: AccountKind;
  type: AccountType;
  normalSide: NormalSide;
  status: AccountStatus;
  memberId?: Types.ObjectId;
  glCode?: GlCode;
  // "SC" + 10 digits. select: false; only accountService.maskedNumber
  // leaves the server.
  accountNumber?: string;
  // The only id of an account outside the server (D38).
  publicId?: string;
  interestRateBps?: number;
  // Checking only: cover a transfer to another member from savings (E10).
  overdraftProtection?: boolean;
  // Certificates only (D60).
  certificate?: ICertificate;
  // Calendar dates in New York (D36).
  openedOn: string;
  lastEffectiveDate: string | null;
  // D59: no posting dated on or before it can commit.
  closedThrough?: string | null;
  // A Manager is adding past activity: no job closes its days (owner,
  // 2026-12-25).
  buildingHistory?: boolean;
  // Cached from the ledger. Written only by the ledger and hold services.
  balanceCents: number;
  holdsCents: number;
  // Goes up by one with every entry, never with a hold.
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export type AccountDocument = HydratedDocument<IAccount>;

// What a member sees of an account.
export interface IAccountDto {
  id: string;
  type: AccountType;
  maskedNumber: string;
  status: AccountStatus;
  balanceCents: number;
  holdsCents: number;
  availableCents: number;
  interestRateBps: number | null;
  // Null on an account that can't have it.
  overdraftProtection: boolean | null;
  openedOn: string;
  // Certificates only (D60): the list shows when it matures, or closed.
  certificate: { maturesOn: string; closedOn: string | null } | null;
}

// A staff hold as its member sees it (D69): the reason in words on the
// page, never the staff note or who placed it.
export interface IMemberStaffHoldDto {
  amountCents: number;
  reason: StaffHoldReason;
  // "YYYY-MM-DD", or null: until it's released.
  releaseOn: string | null;
}
