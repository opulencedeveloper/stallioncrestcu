import { Types } from "mongoose";
import { InterestPostingKind } from "./enum";

// One New York day of one savings account (D57). A record, not a posting.
export interface IInterestAccrual {
  accountId: Types.ObjectId;
  memberId: Types.ObjectId;
  date: string;
  month: string;
  // The end-of-day ledger balance in cents that it was worked out on.
  endOfDayCents: number;
  rateBps: number;
  daysInYear: number;
  // Millionths of a dollar.
  accruedMicros: number;
  createdAt: Date;
}

// One month of one savings account, whatever it paid (D57).
export interface IInterestPosting {
  accountId: Types.ObjectId;
  memberId: Types.ObjectId;
  month: string;
  accruedMicros: number;
  carryInMicros: number;
  paidCents: number;
  carryOutMicros: number;
  // Null when it rounded to $0.00.
  journalId: Types.ObjectId | null;
  postedOn: string;
  // Monthly, or a certificate's final one (D62), which has its term and
  // the fraction under a cent that can't be paid any more. Its month is the
  // month it closed in, and it covers every accrual not paid before.
  kind?: InterestPostingKind;
  term?: number | null;
  notPaidMicros?: number;
  createdAt: Date;
}

// A certificate's last interest, worked out the same way for the confirm
// dialog and for the close itself (D62).
export interface IFinalInterest {
  accruedMicros: number;
  carryInMicros: number;
  paidCents: number;
  notPaidMicros: number;
}

// What the savings page shows (D57).
export interface IInterestSummaryDto {
  rateBps: number;
  apyBps: number;
  // This month's accruals so far plus the carry, rounded down: what would
  // be paid if the month ended now.
  earnedThisMonthCents: number;
  paidThisYearCents: number;
  // Certificates: every interest posting since it opened (D60).
  paidSoFarCents: number;
}

// What a savings statement says about its month (D57).
export interface IStatementInterestDto {
  // Paid for this month, rounded down; 0 when less than a cent so far.
  earnedCents: number;
  // The day it was paid, or null when it isn't yet (or rounded to 0).
  paidOn: string | null;
  // Not posted yet: paid on the first of the next month.
  isPending: boolean;
}
