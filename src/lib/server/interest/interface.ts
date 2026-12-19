import { Types } from "mongoose";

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
  createdAt: Date;
}

// What the savings page shows (D57).
export interface IInterestSummaryDto {
  rateBps: number;
  apyBps: number;
  // This month's accruals so far plus the carry, rounded down: what would
  // be paid if the month ended now.
  earnedThisMonthCents: number;
  paidThisYearCents: number;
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
