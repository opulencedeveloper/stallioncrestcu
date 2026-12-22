// npm run walkthrough [-- --phase 7d] [-- --run prod-desktop] [-- --spec 5a]
//
// The phase walkthrough in Chromium (architecture.md §10): the production
// build only, on a phone (390×844) and a desktop (1440×900). No dev-mode
// run and no tablet run (owner decision 2026-12-18).
// All at full network speed.
// Every run starts from an empty walkthrough database and goes through the
// specs of this phase and of every earlier one (regression). Results go to
// docs/qa/<timestamp>-phase-<phase>/: one results file per run and spec
// (steps, timings, counts; never cookies, tokens, codes or emails) and a
// summary. Each run ends with ledger:verify on the walkthrough database, and
// a problem there fails the run.
// The two runs share one build and go side by side: each is this script again
// with --run, its own server, port and walkthrough database, so neither can
// touch the other's data. They only write their files; the summary is made
// here, from both.
// Failed steps are counted from those files, not from the console. A single
// run or spec (--run, --spec) is for working on the suite: it writes under test-results/,
// which git ignores, never to docs/qa/.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { assertTestDatabase } from "../tests/support/db-guard";
import { checkedStates, neverChecked, pageRoutes, SPECIAL_PAGES, UNREACHABLE } from "../tests/support/route-coverage";
import { createWalkthroughHistory } from "../tests/support/walkthrough-history";
import { createWalkthroughStaff } from "../tests/support/walkthrough-staff";

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const ALL_SPECS = ["1a", "1b", "2", "3", "4a", "4b", "5a", "5b", "6a", "6b", "7a", "7b", "7c", "7d"];
const phase = (option("phase") ?? "7d").toLowerCase();
if (!ALL_SPECS.includes(phase)) throw new Error(`Unknown phase "${phase}". One of: ${ALL_SPECS.join(", ")}`);
const only = option("run");
const onlySpec = option("spec")?.toLowerCase();
const SPECS = ALL_SPECS.slice(0, ALL_SPECS.indexOf(phase) + 1).filter((spec) => !onlySpec || spec === onlySpec);
if (!SPECS.length) throw new Error(`Unknown spec "${onlySpec}" for phase ${phase}`);
const resultsFile = (run: string, spec: string) => path.join(outDir, `${run}.phase-${spec}.json`);
const port = Number(process.env.WALKTHROUGH_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
const walkthroughDb = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(walkthroughDb, "_walkthrough");

interface Run {
  mode: "dev" | "prod";
  project: "phone" | "desktop";
}

const ALL_RUNS: Run[] = [
  { mode: "prod", project: "phone" },
  { mode: "prod", project: "desktop" },
];
const RUNS = ALL_RUNS.filter((r) => !only || `${r.mode}-${r.project}` === only);
if (!RUNS.length) throw new Error(`Unknown run "${only}". One of: ${ALL_RUNS.map((r) => `${r.mode}-${r.project}`).join(", ")}`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
// Set for a run started by this script itself: where the whole set goes.
const partOf = process.env.WALKTHROUGH_PART_OF;
const outDir = partOf ?? path.join(...(only || onlySpec ? ["test-results", "walkthrough"] : ["docs", "qa"]), `${stamp}-phase-${phase}`);
fs.mkdirSync(outDir, { recursive: true });

// The job route only runs with this; a new one each time, never printed.
const jobsSecret = randomBytes(24).toString("hex");
const serverEnv = { ...process.env, JOBS_SECRET: jobsSecret, MONGODB_DB_NAME: walkthroughDb, APP_URL: baseURL, PORT: String(port) };

function run(command: string, commandArgs: string[], env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(command, commandArgs, { stdio: "inherit", env });
  return result.status ?? 1;
}

function resetDatabase() {
  if (run("npm", ["run", "--silent", "db:reset-walkthrough"]) !== 0) throw new Error("walkthrough database reset failed");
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

// A Mac left alone goes to sleep in the middle of a run, and every wait in it
// times out. Held off until this process ends; a closed lid still sleeps.
function keepAwake() {
  if (process.platform !== "darwin") return;
  spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" })
    .on("error", (error) => console.warn(`Could not keep the Mac awake: ${error.message}`))
    .unref();
}

// ledger:verify after the run's last spec; its answer goes to a file.
const verifyFile = (name: string) => path.join(outDir, `${name}.ledger-verify.json`);
function verifyLedger(name: string) {
  const startedAt = new Date().toISOString();
  const result = spawnSync("npm", ["run", "--silent", "ledger:verify", "--", "--database", "walkthrough"], { encoding: "utf8", env: process.env });
  const output = `${result.stdout}${result.stderr}`.trim().split("\n").filter((line) => /ledger:verify|✗/.test(line));
  console.log(output.join("\n"));
  fs.writeFileSync(verifyFile(name), `${JSON.stringify({ startedAt, ok: result.status === 0, output }, null, 2)}\n`);
}

// Each run in a process of its own, with its own port and database.
function sideBySide() {
  return Promise.all(
    RUNS.map((r, i) => {
      const name = `${r.mode}-${r.project}`;
      const database = i === 0 ? walkthroughDb! : walkthroughDb!.replace(/_walkthrough$/, `_${r.project}_walkthrough`);
      const child = spawn(process.execPath, [...process.execArgv, "scripts/walkthrough.ts", ...args, "--run", name], {
        env: { ...process.env, WALKTHROUGH_PART_OF: outDir, WALKTHROUGH_PORT: String(port + i), MONGODB_WALKTHROUGH_DB_NAME: database },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const log = fs.createWriteStream(path.join("test-results", `${name}.log`));
      child.stdout.pipe(log);
      child.stderr.pipe(log);
      console.log(`${name}: running, output in test-results/${name}.log`);
      return new Promise<void>((resolve) => child.on("close", () => resolve()));
    }),
  );
}

async function main() {
  console.log(`Walkthrough phase ${phase.toUpperCase()} → ${outDir}`);
  keepAwake();
  if (RUNS.length > 1) {
    fs.mkdirSync("test-results", { recursive: true });
    if (run("npx", ["next", "build"]) !== 0) throw new Error("next build failed");
    // A run that dies leaves its files short, and the summary counts that.
    await sideBySide();
    return summarize();
  }
  for (const mode of ["dev", "prod"] as const) {
    const runs = RUNS.filter((r) => r.mode === mode);
    if (!runs.length) continue;
    if (mode === "prod" && !partOf && run("npx", ["next", "build"]) !== 0) throw new Error("next build failed");
    // Before the server starts, so that the app never opens on what an earlier
    // set left behind.
    resetDatabase();
    const server = spawn("npx", ["next", mode === "dev" ? "dev" : "start", "-p", String(port)], {
      env: serverEnv,
      stdio: ["ignore", "ignore", "inherit"],
      detached: true,
    });
    try {
      await waitForServer(server);
      for (const r of runs) {
        const name = `${r.mode}-${r.project}`;
        console.log(`\n── ${name} ──`);
        // The first run's reset is done above, before the server started.
        if (r !== runs[0]) resetDatabase();
        const staff = createWalkthroughStaff();
        const history = createWalkthroughHistory();
        for (const spec of SPECS) {
          run("npx", ["playwright", "test", `tests/walkthrough/phase-${spec}.spec.ts`, `--project=${r.project}`], {
            ...process.env,
            WALKTHROUGH_EXTERNAL_SERVER: "1",
            WALKTHROUGH_SKIP_RESET: "1",
            WALKTHROUGH_PORT: String(port),
            WALKTHROUGH_MODE: r.mode === "dev" ? "dev server" : "production build",
            WALKTHROUGH_STAFF: staff,
            WALKTHROUGH_HISTORY: history,
            WALKTHROUGH_JOBS_SECRET: jobsSecret,
            WALKTHROUGH_RESULTS_FILE: resultsFile(name, spec),
          });
        }
        verifyLedger(name);
      }
    } finally {
      stop(server);
    }
  }
  return partOf ? 0 : summarize();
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
  noticeCovered: unknown[];
  behindBottomNav: unknown[];
  safeguardProblems: string[];
  horizontalOverflowPx: number;
}
interface Step {
  name: string;
  status: string;
  error: string | null;
  design: Design[];
  expectedHttpErrors: string[];
  expectedConsoleErrors: string[];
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
  const rows = RUNS.flatMap((r) => SPECS.map((spec) => ({ run: `${r.mode}-${r.project}`, spec }))).map(({ run, spec }) => {
    const name = `${run} ${spec.toUpperCase()}`;
    const file = resultsFile(run, spec);
    return { name, run, spec, data: fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as RunResult) : null };
  });
  const present = rows.flatMap((row) => (row.data ? [{ ...row, data: row.data }] : []));
  const lines = [
    `# Phase ${phase.toUpperCase()} walkthrough, ${stamp}`,
    "",
    "Counted from the results files in this folder (one per run and spec). Steps that did not run count as failed. The production build only, phone and desktop (owner decision 2026-12-18).",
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
  lines.push("", "## ledger:verify after each run", "");
  for (const run of RUNS.map((r) => `${r.mode}-${r.project}`)) {
    const file = verifyFile(run);
    const check = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { ok: boolean; output: string[] }) : null;
    if (!check?.ok) failed += 1;
    lines.push(`- ${run}: ${check ? check.output.join("; ") : "did not run"}`);
  }
  for (const spec of SPECS) {
    const columns = present.filter((row) => row.spec === spec);
    lines.push("", `## Steps of phase ${spec.toUpperCase()}`, "", `| Step | ${columns.map((row) => row.run).join(" | ")} |`, `|---|${columns.map(() => "---").join("|")}|`);
    for (const step of columns[0]?.data.steps ?? []) {
      lines.push(`| ${step.name} | ${columns.map((row) => row.data.steps.find((s) => s.name === step.name)?.status ?? "not planned").join(" | ")} |`);
    }
  }
  lines.push("", "## Design and safeguard checks per page", "");
  lines.push("| Run | Page | State | axe violations | Targets checked | Under 48 px | Amounts checked | Clipped | FABs checked | Under FAB | Footer line covered | Behind bottom navigation | Safeguard problems | Sideways scroll |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const { name, data } of present) {
    for (const d of data.steps.flatMap((step) => step.design)) {
      lines.push(
        `| ${name} | ${d.page} | ${d.state} | ${d.axeViolations.length} | ${d.targetsChecked} | ${d.smallTargets.length} | ${d.amountsChecked} | ${d.clippedAmounts.length} | ${d.fabsChecked} | ${d.underFab.length} | ${d.noticeCovered.length} | ${d.behindBottomNav.length} | ${d.safeguardProblems.length} | ${d.horizontalOverflowPx} px |`,
      );
    }
  }
  // The owner's banned wording (D91), counted on its own: every check above
  // looked for it in the text, title, description and accessible names.
  const checks = present.flatMap(({ data }) => data.steps.flatMap((step) => step.design));
  const banned = checks.filter((d) => d.safeguardProblems.some((problem) => problem.startsWith("banned wording"))).length;
  lines.push("", `Banned wording (D91: test, sample, simulated, fake and the rest of the owner's list, the footer line excepted): found in ${banned} of ${checks.length} checks.`);
  // Every page of the app, at both sizes (OPS-005, D90). Only a full set can
  // have seen them all.
  if (!only && !onlySpec && phase === ALL_SPECS.at(-1)) {
    const missing = neverChecked(checkedStates(outDir));
    failed += missing.length;
    lines.push("", "## Page coverage", "", `${pageRoutes().length} page routes and ${SPECIAL_PAGES.length} special pages (not found, error), each at phone and desktop: ${missing.length ? `never checked: ${missing.join(", ")}` : "every one checked"}. Not reachable from a browser: ${UNREACHABLE.join(", ")} (only when the root layout itself fails).`);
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
  const broken = present.flatMap(({ name, data }) => data.steps.filter((s) => s.expectedConsoleErrors?.length).map((s) => `- ${name}: ${s.name}: ${s.expectedConsoleErrors.length}`));
  if (broken.length) lines.push("", "## Console errors of a page broken on purpose", "", "One step sends a page data it can't draw, to see the error page. Listed here and not counted above.", "", ...broken);
  const failures = present.flatMap(({ name, data }) => [
    ...data.steps.filter((s) => s.status === "failed").map((s) => `- ${name}: ${s.name}: ${s.error}`),
    ...data.runErrors.map((error) => `- ${name}: ${error}`),
  ]);
  if (failures.length) lines.push("", "## Failed steps", "", ...failures);
  lines.push("", `Runs: ${RUNS.length}, each with ${SPECS.length} results file(s); failed or not-run steps and failed ledger checks: ${failed}.`);
  fs.writeFileSync(path.join(outDir, "README.md"), `${lines.join("\n")}\n`);
  console.log(`\n${lines.join("\n")}`);
  return failed === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`Walkthrough failed: ${error instanceof Error ? error.message : String(error)}`);
    if (!partOf) summarize();
    process.exit(1);
  });
