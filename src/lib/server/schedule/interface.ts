import { HydratedDocument, Types } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { TransferDelay } from "../external-transfer/enum";
import { TransferKind } from "../transfer/enum";
import { ITransferAccountDto, ITransferRecordDto } from "../transfer/interface";
import { LAST_DAY, ScheduleAction, ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleSkipReason, ScheduleStatus } from "./enum";

export type MonthDay = number | typeof LAST_DAY;

export interface IScheduleEnd {
  type: ScheduleEndType;
  // 1 to 120 dates, made or skipped.
  count?: number;
  // The last date it may make a transfer on.
  date?: string;
}

// When it makes its transfers.
export interface IScheduleRule {
  frequency: ScheduleFrequency;
  // Monthly only.
  monthDay?: MonthDay;
  end: IScheduleEnd;
}

// A scheduled or recurring transfer (D54): what it moves as it was set up,
// and when.
export interface ISchedule extends IScheduleRule {
  publicId: string;
  memberId: Types.ObjectId;
  kind: TransferKind;
  fromAccountId?: Types.ObjectId;
  toAccountId?: Types.ObjectId;
  // To another member: who was confirmed when it was set up (D43), and the
  // masked name that was shown.
  recipientMemberId?: Types.ObjectId;
  recipientName?: string;
  note?: string;
  linkedAccountId?: Types.ObjectId;
  payeeId?: Types.ObjectId;
  // The other side as it was shown when it was set up: the member's masked
  // name, the bank account, or the payee. Null between own accounts.
  otherName: string | null;
  amountCents: number;
  startDate: string;
  // Null once it is finished or cancelled.
  nextDate: string | null;
  datesRun: number;
  status: ScheduleStatus;
  // 1 to 25 while active, then removed (D54).
  slot?: number;
  revision: number;
  idempotencyKey: string;
  requestHash: string;
  // The keys of its changes, skips and cancel, for a late repeat.
  changeKeys: string[];
  history: { action: ScheduleAction; at: Date; by: { type: AuditActorType; id: string | null }; date?: string }[];
  createdAt: Date;
}

export type ScheduleDocument = HydratedDocument<ISchedule>;
export type StoredSchedule = ISchedule & { _id: Types.ObjectId };

// One date of a schedule that came: written with its transfer or its skip.
export interface IScheduleDate {
  scheduleId: Types.ObjectId;
  memberId: Types.ObjectId;
  date: string;
  ranAt: Date;
  result: ScheduleDateResult;
  reason?: ScheduleSkipReason;
  transferId?: Types.ObjectId;
  idempotencyKey: string;
}

// What the member sends to set one up. The fields of the kind's own
// transfer, and when.
export interface IScheduleBody extends IScheduleRule {
  kind: TransferKind;
  fromAccountId?: string;
  toAccountId?: string;
  confirmation?: string;
  note?: string;
  accountId?: string;
  linkedAccountId?: string;
  payeeId?: string;
  amountCents: number;
  startDate: string;
}

// What can be changed: the amount, the next date (and with it a monthly
// schedule's day) and the end.
export interface IScheduleChangeBody {
  amountCents?: number;
  nextDate?: string;
  monthDay?: MonthDay;
  end?: IScheduleEnd;
}

export interface IScheduleDateDto {
  date: string;
  result: ScheduleDateResult;
  reason: ScheduleSkipReason | null;
  // The transfer it made.
  reference: string | null;
}

export interface IScheduleDto extends IScheduleRule {
  id: string;
  kind: TransferKind;
  status: ScheduleStatus;
  amountCents: number;
  from: ITransferAccountDto | null;
  to: ITransferAccountDto | null;
  // The other side in words: a member's masked name, a bank account or a
  // payee.
  otherName: string | null;
  note: string | null;
  startDate: string;
  nextDate: string | null;
  // The next few dates, from nextDate on.
  upcoming: string[];
  lastDate: string | null;
  datesRun: number;
  createdAt: string;
  // With another bank or a payee: when the next date's transfer leaves and
  // arrives. A date that isn't a business day belongs to the next one.
  timing: IScheduleTimingDto | null;
}

export interface IScheduleTimingDto {
  businessDate: string;
  settlesOn: string;
  availableOn: string;
  delay: TransferDelay | null;
}

export interface IScheduleDetailsDto extends IScheduleDto {
  // Newest first.
  dates: IScheduleDateDto[];
  transfers: ITransferRecordDto[];
}
