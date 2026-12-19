// In the order in which "due" runs them (architecture.md §8).
export enum JobName {
  // First in "due": a date's transfer is made before the cut-off looks (D54).
  Schedules = "schedules",
  AchCutoff = "ach-cutoff",
  AchSettlement = "ach-settlement",
  AchReturns = "ach-returns",
  HoldRelease = "hold-release",
  // Phase 5A: savings interest (D57) and the checking monthly fee (D58).
  // Accrual first, so a month's last day is there before its posting.
  InterestAccrual = "interest-accrual",
  InterestPosting = "interest-posting",
  MonthlyFee = "monthly-fee",
}

export enum JobTrigger {
  Script = "script",
  Route = "route",
}

export enum JobRunStatus {
  Running = "running",
  Done = "done",
  // Some transfers failed; the next run tries them again.
  PartlyFailed = "partly_failed",
  // Another run of the same job was still going.
  Skipped = "skipped",
}
