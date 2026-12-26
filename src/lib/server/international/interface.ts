import { Types } from "mongoose";
import { ReturnCode } from "../external-transfer/enum";
import { TransferKind } from "../transfer/enum";
import { IForeignDetails, ITransfer, ITransferStep } from "../transfer/interface";

export interface IForeignCountry {
  // ISO 3166 two letters, also the first two of its IBANs.
  code: string;
  name: string;
  // ISO 4217.
  currency: string;
  // Null: no IBANs there, an account number instead.
  ibanLength: number | null;
  // What one US dollar buys, in millionths.
  rateMicros: number;
}

// The bank and the recipient as the member typed them (owner, 2026-12-25).
export interface IInternationalTransferBody {
  accountId: string;
  country: string;
  bankName: string;
  // 8 or 11 characters, upper case.
  swift: string;
  recipientName: string;
  // The IBAN, or the account number where there are no IBANs; without
  // spaces, upper case (the validator makes it so).
  iban: string;
  amountCents: number;
}

// Sent abroad, as it is stored: the steps of money sent to another bank,
// with the recipient kept as it was entered.
export interface IInternationalTransfer extends ITransfer {
  _id: Types.ObjectId;
  kind: TransferKind.International;
  bankName: string;
  otherAccount: { name: string; maskedNumber: string };
  foreign: IForeignDetails;
  otherBankResult: ReturnCode | null;
  history: ITransferStep[];
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  completedAt: Date | null;
}

// For the form: where money can go, at which rate, and how much is left.
export interface IInternationalOptionsDto {
  countries: { code: string; name: string; currency: string; ibanLength: number | null; rate: string }[];
  perTransferCents: number;
  perDayCents: number;
  leftTodayCents: number;
}
