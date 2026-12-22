// npm run check:live -- https://<domain>
//
// Checks the live site from outside (Phase 7D, task 7): HTTPS, HTTP to
// HTTPS, www to the main name, every public, sign-in and not-found page
// (the footer line, the name, no old name, no banned wording, the security
// headers and noindex), robots.txt, the slash redirects, the job route
// without its secret, the icons, and that no answer shows anything of the
// server. Only GETs without cookies: it changes nothing and never signs in.
//
// Results go to docs/qa/<timestamp>-phase-7d-live/ for a hosted address,
// and to test-results/check-live/ for one on this computer (a local
// production build), each scrubbed as the walkthrough's results are and
// with no address of any computer in them. Exits 1 if any check failed.
import fs from "node:fs";
import path from "node:path";
import { countsOf, runLiveChecks, type CheckResult } from "./live-checks";

const IP = /\b\d{1,3}(\.\d{1,3}){3}\b|\b[0-9a-f]{1,4}(:[0-9a-f]{0,4}){4,7}\b/gi;
const noAddresses = (text: string) => text.replace(IP, "[address]");

async function main() {
  const given = process.argv.slice(2).filter((arg) => arg !== "--")[0];
  if (!given) throw new Error("Usage: npm run check:live -- https://<domain>");
  const base = new URL(given);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  const startedAt = new Date().toISOString();
  const results = await runLiveChecks(base.origin);
  const endedAt = new Date().toISOString();
  const counts = countsOf(results);
  const stamp = startedAt.replace(/[:.]/g, "-");
  const outDir = local ? path.join("test-results", "check-live", stamp) : path.join("docs", "qa", `${stamp}-phase-7d-live`);
  fs.mkdirSync(outDir, { recursive: true });
  const shown = local ? "a production build on this computer" : base.host;
  const clean = (result: CheckResult) => ({ ...result, problems: result.problems.map(noAddresses) });
  fs.writeFileSync(path.join(outDir, "check-live.json"), `${JSON.stringify({ site: shown, startedAt, endedAt, counts, results: results.map(clean) }, null, 2)}\n`);
  const lines = [
    `# Live check, ${startedAt}`,
    "",
    `Site: ${shown}. Only GETs without cookies; nothing changed, nobody signed in. Counted from check-live.json in this folder.`,
    "",
    `Started ${startedAt}, ended ${endedAt}. Checks: ${counts.checks}; passed ${counts.passed}; failed ${counts.failed}; not applicable ${counts.notApplicable}.`,
    "",
    "| Check | Path | Outcome | Problems |",
    "|---|---|---|---|",
    ...results.map(clean).map(({ check, path: where, outcome, problems }) => `| ${check} | \`${where}\` | ${outcome} | ${problems.join("; ").replace(/\|/g, "\\|")} |`),
    "",
  ];
  fs.writeFileSync(path.join(outDir, "SUMMARY.md"), lines.join("\n"));
  for (const { check, path: where, outcome, problems } of results.map(clean)) console.log(`${outcome === "passed" ? "✓" : outcome === "failed" ? "✗" : "-"} ${check} ${where}${problems.length ? `\n    ${problems.join("\n    ")}` : ""}`);
  console.log(`\nChecks: ${counts.checks}; passed ${counts.passed}; failed ${counts.failed}; not applicable ${counts.notApplicable}. Results: ${outDir}`);
  return counts.failed ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`check:live failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
