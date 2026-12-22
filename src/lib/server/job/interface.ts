import { JobName, JobRunStatus, JobTrigger } from "./enum";

// What ran. A record only: nothing depends on it (D49).
export interface IJobRun {
  job: JobName;
  trigger: JobTrigger;
  status: JobRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  done: number;
  failed: number;
}

export interface IJobLock {
  // A job's name, or the whole run's lock (RUN_LOCK_ID, Phase 7D).
  _id: JobName | string;
  holder: string;
  expiresAt: Date;
}

// Counts only, for the script and the route.
export interface IJobResult {
  job: JobName;
  status: JobRunStatus;
  done: number;
  failed: number;
}
