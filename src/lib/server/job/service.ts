import crypto from "node:crypto";
import mongoose from "mongoose";
import { certificateService } from "../certificate/service";
import { checkDepositService } from "../check-deposit/service";
import { clock } from "../clock/service";
import config from "../config";
import { externalTransferSteps } from "../external-transfer/steps";
import { feeService } from "../fee/service";
import { staffHoldService } from "../hold/staff";
import { interestService } from "../interest/service";
import { memberApplicationService } from "../member/application";
import { notificationService } from "../notification/service";
import { scheduleSteps } from "../schedule/steps";
import { connectDB } from "../utils/db";
import { logger } from "../utils/logger";
import { JobLock, JobRun } from "./entity";
import { JobName, JobRunStatus, JobTrigger } from "./enum";
import { IJobResult } from "./interface";

const DUPLICATE_KEY = 11000;

// Runs the scheduled jobs (architecture.md §8, D49). What is due and what a
// step does belongs to the feature; this repeats it over everything due,
// keeps going after a failure and writes down what ran.
class JobService {
  // Every job in order, or one of them. After days without a run, one
  // "due" takes each transfer through all the steps it missed.
  public async run(jobs: JobName[], trigger: JobTrigger): Promise<IJobResult[]> {
    await connectDB();
    const results: IJobResult[] = [];
    for (const job of jobs) results.push(await this.runOne(job, trigger));
    // Also those of a run that stopped before it got here, and those that
    // couldn't be sent before (at most 3 tries).
    await notificationService.sendDueEmails().catch((error) => logger.error("Emails about money could not be sent", error));
    return results;
  }

  private async runOne(job: JobName, trigger: JobTrigger): Promise<IJobResult> {
    const startedAt = clock.now();
    const holder = crypto.randomUUID();
    if (!(await this.lock(job, holder))) {
      await JobRun.create({ job, trigger, status: JobRunStatus.Skipped, startedAt, finishedAt: startedAt });
      return { job, status: JobRunStatus.Skipped, done: 0, failed: 0 };
    }
    try {
      const record = await JobRun.create({ job, trigger, status: JobRunStatus.Running, startedAt });
      let [done, failed] = [0, 0];
      const steps = this.stepsOf(job, startedAt);
      for (const id of await steps.due()) {
        try {
          if (await steps.run(id)) done += 1;
        } catch (error) {
          // Nothing of it was kept. The next run tries it again.
          failed += 1;
          logger.error("A job step failed", error, { job, id });
        }
      }
      const status = failed ? JobRunStatus.PartlyFailed : JobRunStatus.Done;
      await JobRun.updateOne({ _id: record._id }, { $set: { status, done, failed, finishedAt: clock.now() } });
      return { job, status, done, failed };
    } finally {
      await JobLock.deleteOne({ _id: job, holder });
    }
  }

  // What is due for a job, and the step that does one of them.
  private stepsOf(job: JobName, now: Date): { due: () => Promise<string[]>; run: (id: string) => Promise<boolean> } {
    switch (job) {
      case JobName.Schedules:
        return { due: () => scheduleSteps.due(now), run: (id) => scheduleSteps.run(id) };
      case JobName.InterestAccrual:
        return { due: () => interestService.dueAccruals(now), run: (id) => interestService.accrue(id) };
      case JobName.InterestPosting:
        return { due: () => interestService.duePostings(now), run: (id) => interestService.post(id) };
      case JobName.MonthlyFee:
        return { due: () => feeService.due(now), run: (id) => feeService.run(id) };
      case JobName.CertificateMaturity:
        return { due: () => certificateService.dueMaturities(now), run: (id) => certificateService.mature(id) };
      case JobName.CheckCollection:
        return { due: () => checkDepositService.dueCollections(now), run: (id) => checkDepositService.collect(id) };
      case JobName.UnusedChecks:
        return { due: () => checkDepositService.dueUnusedChecks(now), run: (id) => checkDepositService.deleteUnusedCheck(id) };
      // Transfers with other banks, check deposits' holds (D64), then staff
      // holds on their until date (D70).
      case JobName.HoldRelease:
        return {
          due: async () => [
            ...(await externalTransferSteps.due(job, now)),
            ...(await checkDepositService.dueHoldReleases(now)).map((id) => `check-hold:${id}`),
            ...(await staffHoldService.dueReleases(now)).map((id) => `staff-hold:${id}`),
          ],
          run: (id) => {
            if (id.startsWith("check-hold:")) return checkDepositService.releaseHold(id.slice("check-hold:".length));
            if (id.startsWith("staff-hold:")) return staffHoldService.releaseOnDate(id.slice("staff-hold:".length));
            return externalTransferSteps.run(job, id);
          },
        };
      case JobName.CertificateNotice:
        return { due: () => certificateService.dueNotices(now), run: (id) => certificateService.notice(id) };
      case JobName.UnfinishedApplications:
        return { due: () => memberApplicationService.due(), run: (id) => memberApplicationService.deleteUnfinished(id) };
      default:
        return { due: () => externalTransferSteps.due(job, now), run: (id) => externalTransferSteps.run(job, id) };
    }
  }

  // Saves overlapping runs the work of finding nothing to do. Correctness
  // never depends on it: it expires, by the real time, and a slow run goes on.
  private async lock(job: JobName, holder: string): Promise<boolean> {
    const now = Date.now();
    try {
      await JobLock.updateOne(
        { _id: job, expiresAt: mongoose.trusted({ $lte: new Date(now) }) },
        { $set: { holder, expiresAt: new Date(now + config.jobs.lockMs) } },
        { upsert: true },
      );
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
      throw error;
    }
  }
}

export const jobService = new JobService();
