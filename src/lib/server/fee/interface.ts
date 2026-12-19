import { Types } from "mongoose";
import { FeeResult } from "./enum";

export interface IFeeDecision {
  accountId: Types.ObjectId;
  memberId: Types.ObjectId;
  month: string;
  result: FeeResult;
  days: number;
  // Σ of the month's end-of-day ledger balances. The rule compares this,
  // not the average: no division (D58).
  balanceSumCents: number;
  // Rounded down, for display only.
  averageCents: number;
  availableCents: number;
  feeCents: number;
  journalId: Types.ObjectId | null;
  decidedOn: string;
  createdAt: Date;
}

export interface IStatementFeeDto {
  result: FeeResult;
  feeCents: number;
  averageCents: number;
  decidedOn: string;
}
