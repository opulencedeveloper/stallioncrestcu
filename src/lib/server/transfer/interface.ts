import { HydratedDocument, Types } from "mongoose";
import { AccountType } from "../account/enum";
import { TransferKind, TransferStatus } from "./enum";

// Written once, in the same transaction as its journals.
export interface ITransfer {
  // The same as its main journal's (D44).
  reference: string;
  kind: TransferKind;
  status: TransferStatus;
  memberId: Types.ObjectId;
  fromAccountId: Types.ObjectId;
  toAccountId: Types.ObjectId;
  // Only to another member. The name is the masked one that was shown.
  recipientMemberId?: Types.ObjectId;
  recipientName?: string;
  amountCents: number;
  // Moved from savings first (E10). Not part of amountCents' limits.
  overdraftCents: number;
  note?: string;
  // "YYYY-MM-DD" in New York (D36).
  effectiveDate: string;
  // The overdraft protection journal first, when there is one.
  journalIds: Types.ObjectId[];
  // Kept for good: a late repeat still finds its transfer (D39).
  idempotencyKey: string;
  requestHash: string;
  createdAt: Date;
}

// How much a member sent on one New York day (D40).
export interface ITransferUsage {
  memberId: Types.ObjectId;
  kind: TransferKind;
  date: string;
  sentCents: number;
  count: number;
}

// Exists once a first transfer between the two was posted (D40).
export interface IP2pRecipient {
  memberId: Types.ObjectId;
  recipientMemberId: Types.ObjectId;
  firstTransferId: Types.ObjectId;
  // Sent in the 24 hours from createdAt (D47). Missing on a record from
  // before that rule, until the next transfer in those hours: then the
  // transfers themselves are added up.
  firstDayCents?: number;
  // The time of the first transfer.
  createdAt: Date;
}

// How much can still go to someone new, and until when that limit holds.
// No end before the first transfer: it starts the 24 hours.
export interface INewRecipientDto {
  leftCents: number;
  endsAt: string | null;
}

// Who a member found and may pay, for a short time (D43).
export interface IRecipientConfirmation {
  tokenHash: string;
  memberId: Types.ObjectId;
  // Null when nobody was found: never valid, written so that both answers
  // take the same work.
  recipientMemberId: Types.ObjectId | null;
  expiresAt: Date;
}

export type TransferDocument = HydratedDocument<ITransfer>;

export interface IInternalTransferBody {
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
}

export interface IP2pTransferBody {
  fromAccountId: string;
  confirmation: string;
  amountCents: number;
  note?: string;
}

// Who asks, in which session, under which Idempotency-Key.
export interface ITransferContext {
  memberId: string;
  sessionId: string;
  key: string;
}

export interface ITransferAccountDto {
  id: string;
  type: AccountType;
  maskedNumber: string;
}

// For the sender only. Nothing of the recipient but the masked name.
export interface ITransferDto {
  reference: string;
  kind: TransferKind;
  status: TransferStatus;
  amountCents: number;
  overdraftCents: number;
  effectiveDate: string;
  from: ITransferAccountDto;
  to: ITransferAccountDto | null;
  recipientName: string | null;
  note: string | null;
}

export interface IRecipientDto {
  name: string;
  confirmation: string;
  // Null once the first 24 hours are over (D47).
  newRecipient: INewRecipientDto | null;
  leftTodayCents: number;
}
