import { ClientSession, HydratedDocument, Types } from "mongoose";
import { AccountType } from "../account/enum";
import { AuditActorType } from "../audit/enum";
import { ReturnCode, TransferDelay, TransferFailure } from "../external-transfer/enum";
import { TransferKind, TransferStatus, UsageKind } from "./enum";

// One state a transfer with another bank reached, and who or what did it.
export interface ITransferStep {
  status: TransferStatus;
  at: Date;
  by: { type: AuditActorType; id: string | null };
}

// Between accounts here: written once, in the same transaction as its
// journals. With another bank: changed by its own steps only (D50).
export interface ITransfer {
  // The same as its main journal's (D44), which for a transfer with another
  // bank is the one at its cut-off.
  reference: string;
  kind: TransferKind;
  status: TransferStatus;
  memberId: Types.ObjectId;
  // Accounts here only: one of the two is missing with another bank.
  fromAccountId?: Types.ObjectId;
  toAccountId?: Types.ObjectId;
  // Only to another member. The name is the masked one that was shown.
  recipientMemberId?: Types.ObjectId;
  recipientName?: string;
  amountCents: number;
  // Moved from savings first (E10). Not part of amountCents' limits.
  overdraftCents: number;
  note?: string;
  // "YYYY-MM-DD" in New York (D36). With another bank: the day it was
  // submitted, which its limit counts on.
  effectiveDate: string;
  // The overdraft protection journal first, when there is one. With another
  // bank: cut-off, settlement and return, as far as it got.
  journalIds: Types.ObjectId[];
  // Kept for good: a late repeat still finds its transfer (D39).
  idempotencyKey: string;
  requestHash: string;
  createdAt: Date;

  // From here on only with another bank (D50).
  linkedAccountId?: Types.ObjectId;
  // As they were: the link can be removed later.
  bankName?: string;
  otherAccount?: { name: string; maskedNumber: string };
  // The New York dates of its steps, fixed when it was submitted.
  businessDate?: string;
  settlesOn?: string;
  returnsOn?: string;
  // Incoming only: when the hold ends.
  availableOn?: string;
  // How the invented bank will answer. Never leaves the server.
  otherBankResult?: ReturnCode | null;
  returnCode?: ReturnCode;
  failure?: TransferFailure;
  holdId?: Types.ObjectId | null;
  history?: ITransferStep[];
  // Null while a step is still to come.
  completedAt?: Date | null;
  // The Idempotency-Key it was cancelled with.
  cancelKey?: string;

  // To a payee (D53), as it was when the payment was made.
  payeeId?: Types.ObjectId;
  billerName?: string;
  payeeAccount?: { category: string; maskedNumber: string; nickname: string | null };

  // Made by a schedule, for that date of it (D54).
  scheduleId?: Types.ObjectId;
  scheduledFor?: string;

  // Abroad only (owner, 2026-12-25), as it was when it was sent.
  foreign?: IForeignDetails;
}

// A transfer abroad: where it went, and what the recipient gets at the rate
// of the moment it was sent. The amount here stays in US dollars.
export interface IForeignDetails {
  country: string;
  currency: string;
  swift: string;
  rateMicros: number;
  // In the currency's smallest unit (all of them have two decimals here).
  recipientAmountMinor: number;
}

// How much a member sent on one New York day (D40).
export interface ITransferUsage {
  memberId: Types.ObjectId;
  kind: TransferKind | UsageKind;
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

export type ExternalKind = TransferKind.ExternalOut | TransferKind.ExternalIn;

// Who asks, in which session, under which Idempotency-Key. On a schedule's
// date the schedules job asks instead, with no session (D54).
export interface ITransferContext {
  memberId: string;
  sessionId?: string;
  key: string;
  schedule?: IScheduledRun;
}

// A schedule's date being made through the same service as the member's
// own submit (D54). The key is `schedule:<id>:<date>`.
export interface IScheduledRun {
  scheduleId: Types.ObjectId;
  date: string;
  // To another member: who the schedule was set up for, instead of a
  // confirmation from a search (D43 was done when it was created).
  recipientMemberId?: string;
  // In the same transaction, once the transfer is written: the date's
  // record and the schedule's next date.
  record: (transfer: ITransfer & { _id: Types.ObjectId }, session: ClientSession) => Promise<void>;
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

// A transfer read back, of any kind.
export interface ITransferRecordDto extends Omit<ITransferDto, "from"> {
  // Null when the money comes from another bank.
  from: ITransferAccountDto | null;
  // With another bank, and the steps of a bill payment.
  external: IExternalDetailsDto | null;
  // A bill payment's payee, as it was when the payment was made (D53).
  payee: IPayeeDetailsDto | null;
  // Made by a schedule (D54): which one, and for which of its dates.
  schedule: { id: string | null; date: string } | null;
  // Abroad only: the country, currency, rate and what the recipient gets.
  foreign: IForeignDetailsDto | null;
}

export interface IForeignDetailsDto {
  country: string;
  countryName: string;
  currency: string;
  swift: string;
  // "0.920000": what one US dollar bought.
  rate: string;
  recipientAmountMinor: number;
}

export interface IPayeeDetailsDto {
  billerName: string;
  category: string;
  maskedNumber: string;
  nickname: string | null;
}

// Dates are "YYYY-MM-DD" in New York.
export interface IExternalDetailsDto {
  bankName: string;
  accountName: string;
  maskedNumber: string;
  // When it starts, when the other bank has it, and the last day on which it
  // can come back.
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  // Incoming only.
  availableOn: string | null;
  delay: TransferDelay | null;
  cutoffAt: string;
  canCancel: boolean;
  onHoldCents: number;
  returnCode: ReturnCode | null;
  failure: TransferFailure | null;
  steps: { status: TransferStatus; date: string }[];
  // The last step is over.
  finishedOn: string | null;
}

export interface ITransferQuery {
  kind?: TransferKind;
  status?: TransferStatus;
  // `nextCursor` of the page before.
  cursor?: string;
}

export interface ITransferPageDto {
  transfers: ITransferRecordDto[];
  nextCursor: string | null;
}

export interface IRecipientDto {
  name: string;
  confirmation: string;
  // Null once the first 24 hours are over (D47).
  newRecipient: INewRecipientDto | null;
  leftTodayCents: number;
}
