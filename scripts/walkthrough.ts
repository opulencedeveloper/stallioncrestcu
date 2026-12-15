// npm run walkthrough [-- --phase 1a] [-- --run dev-desktop]
//
// The phase walkthrough in Chromium (architecture.md §10): a dev server and
// a production build, each on a phone (390×844, slow 3G) and a desktop
// (1440×900), plus a tablet (820×1180) design pass on the production build.
// Every run starts from an empty walkthrough database. Results go to
// docs/qa/<timestamp>-phase-<phase>/: one results file per run (steps,
// timings, counts; never cookies, tokens, codes or emails) and a summary.
// Failed steps are counted from those files, not from the console. A single
// run (--run) is for working on the suite: it writes under test-results/,
// which git ignores, never to docs/qa/.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { assertTestDatabase } from "../tests/support/db-guard";

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const phase = (option("phase") ?? "1a").toLowerCase();
const only = option("run");
const port = Number(process.env.WALKTHROUGH_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
const walkthroughDb = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(walkthroughDb, "_walkthrough");

interface Run {
  mode: "dev" | "prod";
  project: "phone" | "desktop" | "tablet";
  network: "slow-3g" | "none";
}

const ALL_RUNS: Run[] = [
  { mode: "dev", project: "phone", network: "slow-3g" },
  { mode: "dev", project: "desktop", network: "none" },
  { mode: "prod", project: "phone", network: "slow-3g" },
  { mode: "prod", project: "desktop", network: "none" },
  { mode: "prod", project: "tablet", network: "none" },
];
const RUNS = ALL_RUNS.filter((r) => !only || `${r.mode}-${r.project}` === only);
if (!RUNS.length) throw new Error(`Unknown run "${only}". One of: ${ALL_RUNS.map((r) => `${r.mode}-${r.project}`).join(", ")}`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.join(...(only ? ["test-results", "walkthrough"] : ["docs", "qa"]), `${stamp}-phase-${phase}`);
fs.mkdirSync(outDir, { recursive: true });

const serverEnv = { ...process.env, MONGODB_DB_NAME: walkthroughDb, APP_URL: baseURL, PORT: String(port) };

function run(command: string, commandArgs: string[], env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(command, commandArgs, { stdio: "inherit", env });
  return result.status ?? 1;
}

async function waitForServer(server: ChildProcess) {
  for (let i = 0; i < 180; i++) {
    if (server.exitCode !== null) throw new Error("The app server exited before it was ready");
    try {
      const response = await fetch(baseURL, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`The app server did not answer on ${baseURL} within 180 s`);
}

function stop(server: ChildProcess) {
  if (server.pid && server.exitCode === null) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  }
}

async function main() {
  console.log(`Walkthrough phase ${phase.toUpperCase()} → ${outDir}`);
  for (const mode of ["dev", "prod"] as const) {
    const runs = RUNS.filter((r) => r.mode === mode);
    if (!runs.length) continue;
    if (mode === "prod" && run("npx", ["next", "build"]) !== 0) throw new Error("next build failed");
    const server = spawn("npx", ["next", mode === "dev" ? "dev" : "start", "-p", String(port)], {
      env: serverEnv,
      stdio: ["ignore", "ignore", "inherit"],
      detached: true,
    });
    try {
      await waitForServer(server);
      for (const r of runs) {
        const name = `${r.mode}-${r.project}`;
        console.log(`\n── ${name} (${r.network}) ──`);
        if (run("npm", ["run", "--silent", "db:reset-walkthrough"]) !== 0) throw new Error("walkthrough database reset failed");
        run("npx", ["playwright", "test", `tests/walkthrough/phase-${phase}.spec.ts`, `--project=${r.project}`], {
          ...process.env,
          WALKTHROUGH_EXTERNAL_SERVER: "1",
          WALKTHROUGH_SKIP_RESET: "1",
          WALKTHROUGH_PORT: String(port),
          WALKTHROUGH_MODE: r.mode === "dev" ? "dev server" : "production build",
          WALKTHROUGH_NETWORK: r.network,
          WALKTHROUGH_RESULTS_FILE: path.join(outDir, `${name}.json`),
        });
      }
    } finally {
      stop(server);
    }
  }
  return summarize();
}

interface Design {
  page: string;
  state: string;
  axeViolations: unknown[];
  targetsChecked: number;
  smallTargets: unknown[];
  amountsChecked: number;
  clippedAmounts: unknown[];
  fabsChecked: number;
  underFab: unknown[];
  bannerCovered: unknown[];
  safeguardProblems: unknown[];
  horizontalOverflowPx: number;
}
interface Step {
  name: string;
  status: string;
  error: string | null;
  design: Design[];
  expectedHttpErrors: string[];
}
interface RunResult {
  mode: string;
  network: string;
  viewport: { width: number; height: number };
  startedAt: string;
  endedAt: string;
  counts: Record<"planned" | "run" | "passed" | "failed" | "notRun" | "consoleErrors" | "cspViolations" | "documentsChecked", number>;
  runErrors: string[];
  steps: Step[];
}

// Everything in the report is read back from the results files.
function summarize() {
  const rows = RUNS.map((r) => {
    const name = `${r.mode}-${r.project}`;
    const file = path.join(outDir, `${name}.json`);
    return { name, data: fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as RunResult) : null };
  });
  const present = rows.flatMap((row) => (row.data ? [{ name: row.name, data: row.data }] : []));
  const lines = [
    `# Phase ${phase.toUpperCase()} walkthrough, ${stamp}`,
    "",
    "Counted from the results files in this folder (one per run). Steps that did not run count as failed. The tablet run is the design pass; it runs every step too.",
    "",
    "| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  let failed = 0;
  for (const { name, data } of rows) {
    if (!data) {
      lines.push(`| ${name} | results file missing | | | | | | | | | | | | |`);
      failed += 1;
      continue;
    }
    const c = data.counts;
    failed += c.failed + c.notRun + data.runErrors.length;
    lines.push(
      `| ${name} | ${data.mode} | ${data.network} | ${data.viewport.width}×${data.viewport.height} | ${data.startedAt} | ${data.endedAt} | ${c.planned} | ${c.run} | ${c.passed} | ${c.failed} | ${c.notRun} | ${c.consoleErrors} | ${c.cspViolations} | ${c.documentsChecked} |`,
    );
  }
  lines.push("", "## Steps", "", `| Step | ${present.map((row) => row.name).join(" | ")} |`, `|---|${present.map(() => "---").join("|")}|`);
  for (const step of present[0]?.data.steps ?? []) {
    lines.push(`| ${step.name} | ${present.map((row) => row.data.steps.find((s) => s.name === step.name)?.status ?? "not planned").join(" | ")} |`);
  }
  lines.push("", "## Design and safeguard checks per page", "");
  lines.push("| Run | Page | State | axe violations | Targets checked | Under 48 px | Amounts checked | Clipped | FABs checked | Under FAB | Banner covered | Safeguard problems | Sideways scroll |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const { name, data } of present) {
    for (const d of data.steps.flatMap((step) => step.design)) {
      lines.push(
        `| ${name} | ${d.page} | ${d.state} | ${d.axeViolations.length} | ${d.targetsChecked} | ${d.smallTargets.length} | ${d.amountsChecked} | ${d.clippedAmounts.length} | ${d.fabsChecked} | ${d.underFab.length} | ${d.bannerCovered.length} | ${d.safeguardProblems.length} | ${d.horizontalOverflowPx} px |`,
      );
    }
  }
  lines.push("", "## Expected 4xx responses per step", "", "Chrome logs these as console errors; each is what the step sets out to cause, so they are listed here and not counted above.", "");
  for (const { name, data } of present) {
    for (const step of data.steps) {
      if (!step.expectedHttpErrors.length) continue;
      const tally = new Map<string, number>();
      for (const error of step.expectedHttpErrors) {
        const key = `${error.split(" ")[0]} ${/status of (\d+)/.exec(error)?.[1] ?? ""}`;
        tally.set(key, (tally.get(key) ?? 0) + 1);
      }
      lines.push(`- ${name}: ${step.name}: ${[...tally].map(([key, n]) => `${key} ×${n}`).join(", ")}`);
    }
  }
  const failures = present.flatMap(({ name, data }) => [
    ...data.steps.filter((s) => s.status === "failed").map((s) => `- ${name}: ${s.name}: ${s.error}`),
    ...data.runErrors.map((error) => `- ${name}: ${error}`),
  ]);
  if (failures.length) lines.push("", "## Failed steps", "", ...failures);
  lines.push("", `Runs: ${rows.length}; failed or not-run steps: ${failed}.`);
  fs.writeFileSync(path.join(outDir, "README.md"), `${lines.join("\n")}\n`);
  console.log(`\n${lines.join("\n")}`);
  return failed === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`Walkthrough failed: ${error instanceof Error ? error.message : String(error)}`);
    summarize();
    process.exit(1);
  });
