import { Types } from "mongoose";
import { ITransfer, ITransferStep, ExternalKind } from "../transfer/interface";
import { ReturnCode, TransferDelay } from "./enum";

export interface IExternalTransferBody {
  kind: ExternalKind;
  // The account here, and the linked one.
  accountId: string;
  linkedAccountId: string;
  amountCents: number;
}

// When a transfer submitted at a moment goes through its steps.
export interface IExternalDates {
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  availableOn: string;
}

// For the review step: what a transfer sent now would do.
export interface IExternalScheduleDto extends IExternalDates {
  today: string;
  cutoffAt: string;
  delay: TransferDelay | null;
  leftTodayCents: Record<ExternalKind, number>;
}

// A transfer with another bank, as it is stored.
export interface IExternalTransfer extends ITransfer {
  _id: Types.ObjectId;
  kind: ExternalKind;
  linkedAccountId: Types.ObjectId;
  bankName: string;
  otherAccount: { name: string; maskedNumber: string };
  otherBankResult: ReturnCode | null;
  history: ITransferStep[];
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  completedAt: Date | null;
}
