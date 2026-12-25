import { Types } from "mongoose";
import { TransferKind } from "../transfer/enum";
import { ITransfer, ITransferStep, ExternalKind } from "../transfer/interface";
import { IInternationalTransfer } from "../international/interface";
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
  // Bill payments have their own limit (D53).
  leftTodayCents: Record<ExternalKind | TransferKind.BillPay, number>;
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

// A payment to a payee at an invented biller (D53): the steps of money sent
// to another bank, from checking.
export interface IBillPayment extends ITransfer {
  _id: Types.ObjectId;
  kind: TransferKind.BillPay;
  payeeId: Types.ObjectId;
  billerName: string;
  payeeAccount: { category: string; maskedNumber: string; nickname: string | null };
  otherBankResult: ReturnCode | null;
  history: ITransferStep[];
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  completedAt: Date | null;
}

// Everything the ACH jobs take through steps, abroad too (owner, 2026-12-25).
export type ISteppedTransfer = IExternalTransfer | IBillPayment | IInternationalTransfer;
