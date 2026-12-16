import mongoose, { Schema } from "mongoose";
import config from "../config";
import { JobName, JobRunStatus, JobTrigger } from "./enum";
import { IJobLock, IJobRun } from "./interface";

const jobRunSchema = new Schema<IJobRun>(
  {
    job: { type: String, enum: Object.values(JobName), required: true },
    trigger: { type: String, enum: Object.values(JobTrigger), required: true },
    status: { type: String, enum: Object.values(JobRunStatus), required: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    done: { type: Number, required: true, default: 0 },
    failed: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, collection: "job_runs" },
);
// jobs:watch writes one for every job every minute.
jobRunSchema.index({ startedAt: 1 }, { expireAfterSeconds: config.jobs.keepRunsDays * 24 * 60 * 60 });

const jobLockSchema = new Schema<IJobLock>(
  { _id: { type: String, required: true }, holder: { type: String, required: true }, expiresAt: { type: Date, required: true } },
  { versionKey: false, collection: "job_locks" },
);

export const JobRun = (mongoose.models.JobRun as mongoose.Model<IJobRun>) || mongoose.model<IJobRun>("JobRun", jobRunSchema);
export const JobLock = (mongoose.models.JobLock as mongoose.Model<IJobLock>) || mongoose.model<IJobLock>("JobLock", jobLockSchema);
