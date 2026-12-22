import { afterEach, describe, expect, it, vi } from "vitest";
import config from "@/lib/server/config";
import { externalTransferSteps } from "@/lib/server/external-transfer/steps";
import { JobLock, JobRun } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { RUN_LOCK_ID, jobService } from "@/lib/server/job/service";
import { JobRunStatus, JobTrigger } from "@/lib/server/job/enum";
import { goTo, plainMonday } from "../../support/external";

// Phase 7D, task 6a: two runs never overlap. Each job already had its own
// lock (D49), but two runs could still work side by side on different jobs,
// or on the same job once its lock ran out under a slow run. The whole run
// now holds one lock, renewed while it works, given up when it ends, and
// running out by the real time if the run dies or hangs.
const ALL = Object.values(JobName);
const run = (jobs: JobName[] = ALL) => jobService.run(jobs, JobTrigger.Script);

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the run lock (Phase 7D)", () => {
  it("a second run while one works skips every job, writes each skip, and runs none of them", async () => {
    await goTo(plainMonday());
    // The first run waits inside its first job until the second has answered.
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const real = externalTransferSteps.due.bind(externalTransferSteps);
    let firstInside = () => undefined as void;
    const inside = new Promise<void>((resolve) => (firstInside = resolve));
    const due = vi.spyOn(externalTransferSteps, "due").mockImplementation(async (job, now) => {
      if (job === JobName.AchCutoff) {
        firstInside();
        await held;
      }
      return real(job, now);
    });
    const first = run();
    await inside;
    const callsBefore = due.mock.calls.length;
    const second = await run();
    expect(second).toEqual(ALL.map((job) => ({ job, status: "skipped", done: 0, failed: 0 })));
    // The second run asked nothing of any job.
    expect(due.mock.calls.length).toBe(callsBefore);
    release();
    expect((await first).every(({ status }) => status === "done")).toBe(true);
    const skipped = await JobRun.find({ status: JobRunStatus.Skipped }).lean();
    expect(skipped.map(({ job }) => job).sort()).toEqual([...ALL].sort());
    expect(await JobLock.countDocuments()).toBe(0);
  });

  it("three runs at once: exactly one does the work", async () => {
    await goTo(plainMonday());
    const results = await Promise.all([run(), run(), run()]);
    const working = results.filter((each) => each.some(({ status }) => status !== "skipped"));
    expect(working).toHaveLength(1);
    expect(await JobLock.countDocuments()).toBe(0);
  });

  it("a lock left by a run that died runs out by the real time; until then, runs skip", async () => {
    await goTo(plainMonday());
    await JobLock.create({ _id: RUN_LOCK_ID, holder: "died", expiresAt: new Date(Date.now() + 60_000) });
    expect((await run([JobName.AchCutoff]))[0].status).toBe("skipped");
    expect((await JobLock.findById(RUN_LOCK_ID).lean())!.holder).toBe("died");
    await JobLock.updateOne({ _id: RUN_LOCK_ID }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect((await run([JobName.AchCutoff]))[0].status).toBe("done");
    expect(await JobLock.countDocuments()).toBe(0);
  });

  it("a long run renews its lock while it works, and never past its longest time", () => {
    const { runLockMs, runRenewEveryMs, runLongestMs } = config.jobs;
    // Renewed well before it runs out, and a hung run lets go in the end.
    expect(runRenewEveryMs * 3).toBeLessThanOrEqual(runLockMs);
    expect(runLongestMs).toBeGreaterThan(runLockMs);
  });

  it("the renewal keeps the lock alive past its first expiry, then stops at the longest time", async () => {
    await goTo(plainMonday());
    const { runLockMs, runRenewEveryMs, runLongestMs } = config.jobs;
    const holder = "this-run";
    await JobLock.create({ _id: RUN_LOCK_ID, holder, expiresAt: new Date(Date.now() + runLockMs) });
    const startedAt = Date.now();
    // As the timer would call it: once well inside the longest time, once after it.
    expect(await jobService.renewRunLock(holder, startedAt, startedAt + runRenewEveryMs)).toBe(true);
    const renewed = (await JobLock.findById(RUN_LOCK_ID).lean())!.expiresAt.getTime();
    expect(renewed).toBeGreaterThanOrEqual(startedAt + runRenewEveryMs + runLockMs - 1_000);
    expect(await jobService.renewRunLock(holder, startedAt, startedAt + runLongestMs + 1)).toBe(false);
    expect((await JobLock.findById(RUN_LOCK_ID).lean())!.expiresAt.getTime()).toBe(renewed);
    // Somebody else's lock is never renewed.
    expect(await jobService.renewRunLock("another", startedAt, startedAt + runRenewEveryMs)).toBe(false);
  });
});
