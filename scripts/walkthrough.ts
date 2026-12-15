// npm run walkthrough [-- --phase 1a] [-- --only dev|prod]
//
// The phase walkthrough in Chromium (architecture.md §10): a dev server and
// a production build, each on a phone (390×844, slow 3G) and a desktop
// (1440×900), plus a tablet (820×1180) design pass on the production build.
// Every run starts from an empty walkthrough database. Results go to
// docs/qa/<timestamp>-phase-<phase>/: one results file per run (steps,
// timings, counts; never cookies, tokens, codes or emails) and a summary.
// Failed steps are counted from those files, not from the console.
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
const only = option("only");
const port = Number(process.env.WALKTHROUGH_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
const walkthroughDb = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(walkthroughDb, "_walkthrough");

interface Run {
  mode: "dev" | "prod";
  project: "phone" | "desktop" | "tablet";
  network: "slow-3g" | "none";
  required: boolean;
}

const RUNS: Run[] = [
  { mode: "dev", project: "phone", network: "slow-3g", required: true },
  { mode: "dev", project: "desktop", network: "none", required: true },
  { mode: "prod", project: "phone", network: "slow-3g", required: true },
  { mode: "prod", project: "desktop", network: "none", required: true },
  { mode: "prod", project: "tablet", network: "none", required: false },
].filter((r) => !only || r.mode === only) as Run[];

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.join("docs", "qa", `${stamp}-phase-${phase}`);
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

function summarize() {
  const rows = RUNS.map((r) => {
    const file = path.join(outDir, `${r.mode}-${r.project}.json`);
    if (!fs.existsSync(file)) return { run: `${r.mode}-${r.project}`, required: r.required, missing: true };
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { run: `${r.mode}-${r.project}`, required: r.required, missing: false, ...data };
  });
  const lines = [
    `# Phase ${phase.toUpperCase()} walkthrough, ${stamp}`,
    "",
    "Counted from the results files in this folder (one per run). Steps that did not run count as failed.",
    "",
    "| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Failed | Not run | Console errors | CSP violations |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  let failedRequired = 0;
  for (const row of rows) {
    if (row.missing) {
      lines.push(`| ${row.run} | | | | | | | | results file missing | | | |`);
      if (row.required) failedRequired += 1;
      continue;
    }
    const c = row.counts;
    if (row.required) failedRequired += c.failed + c.notRun;
    lines.push(
      `| ${row.run}${row.required ? "" : " (design pass)"} | ${row.mode} | ${row.network} | ${row.viewport.width}×${row.viewport.height} | ${row.startedAt} | ${row.endedAt} | ${c.planned} | ${c.run} | ${c.failed} | ${c.notRun} | ${c.consoleErrors} | ${c.cspViolations} |`,
    );
  }
  lines.push("", "## Design checks per page", "");
  lines.push("| Run | Page | axe violations | Targets checked | Under 48 px | Amounts checked | Clipped | FABs checked | Under FAB | Banner covered | Sideways scroll |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const row of rows) {
    if (row.missing) continue;
    for (const step of row.steps) {
      const d = step.design;
      if (!d) continue;
      lines.push(
        `| ${row.run} | ${d.page} | ${d.axeViolations.length} | ${d.targetsChecked} | ${d.smallTargets.length} | ${d.amountsChecked} | ${d.clippedAmounts.length} | ${d.fabsChecked} | ${d.underFab.length} | ${d.bannerCovered.length} | ${d.horizontalOverflowPx} px |`,
      );
    }
  }
  const failures = rows.flatMap((row) => (row.missing ? [] : row.steps.filter((s: { status: string }) => s.status === "failed").map((s: { name: string; error: string }) => `- ${row.run}: ${s.name}: ${s.error}`)));
  if (failures.length) lines.push("", "## Failed steps", "", ...failures);
  lines.push("", `Required runs: ${rows.filter((r) => r.required).length}; failed or not-run steps in required runs: ${failedRequired}.`);
  fs.writeFileSync(path.join(outDir, "README.md"), `${lines.join("\n")}\n`);
  console.log(`\n${lines.join("\n")}`);
  return failedRequired === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`Walkthrough failed: ${error instanceof Error ? error.message : String(error)}`);
    summarize();
    process.exit(1);
  });
