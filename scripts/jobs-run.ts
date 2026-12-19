// npm run jobs:run -- due [--database walkthrough]
// npm run jobs:run -- <job> [<job> ...] [--database walkthrough]
// npm run jobs:watch
//
// The scheduled jobs (architecture.md §8), on the laptop: whatever is due,
// the jobs named (in the order of "due"), or what is due every minute until it is stopped
// (Ctrl+C). The development database, unless the walkthrough asks for its
// own. Prints counts only, and exits 1 when a step failed. Emails about
// transfers that came back are printed here (README.md).
export {};

const args = process.argv.slice(2);
const database = args.includes("--database") ? args[args.indexOf("--database") + 1] : null;
if (database) {
  const name = { walkthrough: process.env.MONGODB_WALKTHROUGH_DB_NAME }[database];
  if (!name) throw new Error("Usage: jobs:run -- due [--database walkthrough]");
  process.env.MONGODB_DB_NAME = name;
}

async function main() {
  const { default: config } = await import("../src/lib/server/config");
  const { JobName, JobTrigger, JobRunStatus } = await import("../src/lib/server/job/enum");
  const { jobService } = await import("../src/lib/server/job/service");
  const { emailSettingsProblem } = await import("../src/lib/server/email/settings");
  const { disconnectDB } = await import("../src/lib/server/utils/db");

  const all = Object.values(JobName);
  const isWatching = args[0] === "watch";
  const names = args.filter((arg, index) => !arg.startsWith("--") && args[index - 1] !== "--database");
  const jobs = isWatching || names[0] === "due" ? all : all.filter((job) => names.includes(job));
  if (names.some((name) => name !== "due" && name !== "watch" && !all.includes(name as never))) throw new Error(`Name a job: due, ${all.join(", ")}`);
  if (!jobs.length) throw new Error(`Name a job: due, ${all.join(", ")}`);
  const problem = emailSettingsProblem();
  if (problem) throw new Error(problem);

  let isStopped = false;
  let wake = () => {};
  const stop = () => {
    isStopped = true;
    wake();
  };
  process.on("SIGINT", stop).on("SIGTERM", stop);

  const once = async () => {
    const results = await jobService.run(jobs, JobTrigger.Script);
    const summary = results.map(({ job, status, done, failed }) => `${job} ${status === JobRunStatus.Skipped ? "skipped" : `${done} done${failed ? `, ${failed} FAILED` : ""}`}`);
    const isQuiet = isWatching && results.every(({ done, failed }) => !done && !failed);
    if (!isQuiet) console.log(`jobs ${config.db.name}, ${new Date().toISOString()}: ${summary.join("; ")}`);
    return results.some(({ failed }) => failed > 0);
  };

  try {
    if (!isWatching) return (await once()) ? 1 : 0;
    console.log(`Running what is due every ${config.jobs.watchEveryMs / 1000} seconds on ${config.db.name}. Ctrl+C stops it.`);
    while (!isStopped) {
      // A database that is away for a moment doesn't end the watch.
      await once().catch((error) => console.error(`jobs: ${error instanceof Error ? error.message : String(error)}`));
      if (isStopped) break;
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, config.jobs.watchEveryMs);
      });
    }
    return 0;
  } finally {
    await disconnectDB();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`jobs failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
