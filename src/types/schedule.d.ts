import { Account } from "@/types/account";
import { Transfer } from "@/types/transfer";
import { ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleSkipReason, ScheduleStatus, TransferDelay, TransferKind } from "@/utils/enum";

// Day 1 to 28, or "last".
export type MonthDay = number | "last";

// Mirrors IScheduleEnd.
export interface ScheduleEnd {
  type: ScheduleEndType;
  count?: number;
  date?: string;
}

// When a schedule makes its transfers (IScheduleRule, with its first date).
export interface ScheduleRule {
  frequency: ScheduleFrequency;
  monthDay?: MonthDay;
  end: ScheduleEnd;
  startDate: string;
}

// Mirrors IScheduleTimingDto.
export interface ScheduleTiming {
  businessDate: string;
  settlesOn: string;
  availableOn: string;
  delay: TransferDelay | null;
}

// Mirrors IScheduleDto. Dates are "YYYY-MM-DD" in New York.
export interface Schedule extends ScheduleRule {
  id: string;
  kind: TransferKind;
  status: ScheduleStatus;
  amountCents: number;
  from: Pick<Account, "id" | "type" | "maskedNumber"> | null;
  to: Pick<Account, "id" | "type" | "maskedNumber"> | null;
  otherName: string | null;
  note: string | null;
  nextDate: string | null;
  upcoming: string[];
  lastDate: string | null;
  datesRun: number;
  createdAt: string;
  timing: ScheduleTiming | null;
}

// Mirrors IScheduleDateDto.
export interface ScheduleDate {
  date: string;
  result: ScheduleDateResult;
  reason: ScheduleSkipReason | null;
  reference: string | null;
}

// Mirrors IScheduleDetailsDto.
export interface ScheduleDetails extends Schedule {
  dates: ScheduleDate[];
  transfers: Transfer[];
}

// The change form, as it is typed.
export interface ScheduleChangeForm {
  amount: string;
  nextDate: string;
  monthDay: string;
  endType: ScheduleEndType;
  endCount: string;
  endDate: string;
}

export type ScheduleChangeErrors = Partial<Record<keyof ScheduleChangeForm, string>>;
