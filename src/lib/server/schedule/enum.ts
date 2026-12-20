// How often a schedule makes its transfer (D54).
export enum ScheduleFrequency {
  Once = "once",
  Weekly = "weekly",
  Biweekly = "biweekly",
  Monthly = "monthly",
}

export enum ScheduleEndType {
  Never = "never",
  // After a number of dates, made or skipped.
  Count = "count",
  // On or before a date.
  Date = "date",
}

export enum ScheduleStatus {
  Active = "active",
  // Its last date came.
  Finished = "finished",
  Cancelled = "cancelled",
}

// What happened on one date.
export enum ScheduleDateResult {
  Made = "made",
  Skipped = "skipped",
}

// Why a date was skipped. In the member's words on the screens.
export enum ScheduleSkipReason {
  InsufficientFunds = "insufficient_funds",
  OverLimit = "over_limit",
  AccountNotOpen = "account_not_open",
  RecipientUnavailable = "recipient_unavailable",
  LinkedAccountGone = "linked_account_gone",
  PayeeGone = "payee_gone",
  MemberNotActive = "member_not_active",
  // Phase 6A: the member's online banking is locked by staff (D72).
  MemberLocked = "member_locked",
  SkippedByMember = "skipped_by_member",
}

// What the member or the job did to a schedule, in its history.
export enum ScheduleAction {
  Created = "created",
  Changed = "changed",
  Skipped = "skipped",
  Cancelled = "cancelled",
  Made = "made",
  Missed = "missed",
  Finished = "finished",
}

// Why a request about a schedule was refused.
export enum ScheduleRefusal {
  NotFound = "not_found",
  TooMany = "too_many",
  NotActive = "not_active",
  InvalidDate = "invalid_date",
}

// The last day of the month, for monthly schedules.
export const LAST_DAY = "last";
