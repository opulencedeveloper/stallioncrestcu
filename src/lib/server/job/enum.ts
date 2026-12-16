// In the order in which "due" runs them (architecture.md §8).
export enum JobName {
  AchCutoff = "ach-cutoff",
  AchSettlement = "ach-settlement",
  AchReturns = "ach-returns",
  HoldRelease = "hold-release",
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
