import { HydratedDocument, Types } from "mongoose";
import { AccountKind, AccountStatus, AccountType, GlCode, NormalSide } from "./enum";

export type MemberAccountType = AccountType.Checking | AccountType.Savings;
export type OpeningDeposits = Record<MemberAccountType, number>;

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
  // Calendar dates in New York (D36).
  openedOn: string;
  lastEffectiveDate: string | null;
  // D59: no posting dated on or before it can commit.
  closedThrough?: string | null;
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
}
