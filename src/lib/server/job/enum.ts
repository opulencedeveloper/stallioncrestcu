// In the order in which "due" runs them (architecture.md §8).
export enum JobName {
  // First in "due": a date's transfer is made before the cut-off looks (D54).
  Schedules = "schedules",
  AchCutoff = "ach-cutoff",
  AchSettlement = "ach-settlement",
  AchReturns = "ach-returns",
  // Phase 5B: approved checks collected, simulated (D65).
  CheckCollection = "check-collection",
  HoldRelease = "hold-release",
  // Phase 5A: savings interest (D57) and the checking monthly fee (D58).
  // Accrual first, so a month's last day is there before its posting.
  InterestAccrual = "interest-accrual",
  // Phase 5B: certificates mature after their last day is accrued and
  // before the month is posted (D61).
  CertificateMaturity = "certificate-maturity",
  CertificateNotice = "certificate-notice",
  InterestPosting = "interest-posting",
  MonthlyFee = "monthly-fee",
  // Phase 7B: checks no deposit took within 24 hours (D101).
  UnusedChecks = "unused-checks",
  // Phase 7B: applications whose email was never verified (D97).
  UnfinishedApplications = "unfinished-applications",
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
