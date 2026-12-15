// npm run speed [-- --out <dir>]   (after `npx next build`)
//
// Speed numbers for the report (architecture.md §10):
//  1. Lighthouse, production build, phone first visit (fresh profile,
//     390×844), Lighthouse's default mobile profile (slow 4G, 4× CPU; the
//     exact values are read from the result), both simulated (Lighthouse's
//     default estimate) and applied to a real load. Three runs per page
//     and method; medians reported. Target: LCP under 2.5 s.
//  2. API latency: p50/p95/p99 of GET /api/v1/members/me for a signed-in
//     demo member (autocannon), kept under that endpoint's rate limit.
// Runs `next start` against the walkthrough database. Writes speed.json and
// speed.md (numbers only: no cookies, tokens, codes or emails).
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import autocannon from "autocannon";
import { chromium } from "@playwright/test";
import { assertTestDatabase } from "../tests/support/db-guard";

const PAGES = ["/", "/sign-in"];
// "simulate" is Lighthouse's default: one unthrottled load, then a model
// estimates the throttled timings. "devtools" applies the same latency,
// bandwidth and CPU slowdown to a real load and measures it.
const METHODS = ["simulate", "devtools"] as const;
type Method = (typeof METHODS)[number];
const RUNS_PER_PAGE = 3;
const API_REQUESTS = 400; // the endpoint allows 600 per 15 min per client
const LCP_TARGET_MS = 2500;

const port = Number(process.env.SPEED_PORT ?? 3101);
const base = `http://localhost:${port}`;
const walkthroughDb = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(walkthroughDb, "_walkthrough");
const outIndex = process.argv.indexOf("--out");
const outDir = outIndex >= 0 ? process.argv[outIndex + 1] : path.join("docs", "qa", `${new Date().toISOString().replace(/[:.]/g, "-")}-speed`);

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function startServer() {
  const server = spawn("npx", ["next", "start", "-p", String(port)], {
    env: { ...process.env, MONGODB_DB_NAME: walkthroughDb, APP_URL: base, PORT: String(port) },
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base, { redirect: "manual" })).status < 500) return server;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("next start did not answer");
}

function stop(server: ChildProcess) {
  try {
    process.kill(-server.pid!, "SIGTERM");
  } catch {
    server.kill("SIGTERM");
  }
}

// Lighthouse runs as its own CLI process: loaded through tsx, its page
// functions pick up helpers the browser doesn't have.
async function lighthouseRun(url: string, method: Method) {
  const { stdout } = await promisify(execFile)(
    "npx",
    [
      "lighthouse",
      url,
      "--quiet",
      "--output=json",
      "--output-path=stdout",
      "--only-categories=performance",
      "--form-factor=mobile",
      `--throttling-method=${method}`,
      "--screenEmulation.mobile",
      "--screenEmulation.width=390",
      "--screenEmulation.height=844",
      "--screenEmulation.deviceScaleFactor=3",
      '--chrome-flags=--headless=new --no-first-run',
    ],
    { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(stdout);
}

async function measurePages() {
  const results: Record<string, unknown>[] = [];
  let profile: Record<string, unknown> = {};
  {
    // One warm-up load so the server's first-request work isn't measured.
    await fetch(`${base}/`);
    await fetch(`${base}/sign-in`);
    for (const method of METHODS) for (const page of PAGES) {
      const runs: { lcp: number; fcp: number; tbt: number; cls: number; ttfb: number; bytes: number; score: number }[] = [];
      for (let i = 0; i < RUNS_PER_PAGE; i++) {
        const lhr = await lighthouseRun(`${base}${page}`, method);
        const a = lhr.audits;
        profile = {
          name: "Lighthouse default mobile profile (slow 4G, 4× CPU slowdown)",
          lighthouseVersion: lhr.lighthouseVersion,
          throttling: lhr.configSettings.throttling,
          screen: "390×844 at 3×",
          userAgent: lhr.environment.networkUserAgent,
        };
        runs.push({
          lcp: a["largest-contentful-paint"].numericValue,
          fcp: a["first-contentful-paint"].numericValue,
          tbt: a["total-blocking-time"].numericValue,
          cls: a["cumulative-layout-shift"].numericValue,
          ttfb: a["server-response-time"].numericValue,
          bytes: a["total-byte-weight"].numericValue,
          score: Math.round((lhr.categories.performance.score ?? 0) * 100),
        });
      }
      const pick = (key: keyof (typeof runs)[number]) => median(runs.map((r) => r[key]));
      results.push({
        method,
        page,
        runs: runs.length,
        lcpMs: Math.round(pick("lcp")),
        fcpMs: Math.round(pick("fcp")),
        tbtMs: Math.round(pick("tbt")),
        cls: Number(pick("cls").toFixed(3)),
        ttfbMs: Math.round(pick("ttfb")),
        transferKb: Math.round(pick("bytes") / 1024),
        performanceScore: pick("score"),
        lcpRunsMs: runs.map((r) => Math.round(r.lcp)),
        meetsTarget: pick("lcp") < LCP_TARGET_MS,
      });
    }
  }
  return { profile, results };
}

// A fresh demo member through the real API, as the browser would do it.
async function signedInCookies() {
  const jar = new Map<string, string>();
  const keep = (response: Response) => {
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const [name, ...value] = pair.split("=");
      jar.set(name.trim(), value.join("="));
    }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const send = async (url: string, method = "GET", body?: unknown) => {
    const response = await fetch(`${base}${url}`, {
      method,
      redirect: "manual",
      headers: {
        cookie: cookie(),
        origin: base,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
        "x-csrf-token": jar.get("sc_csrf") ?? "",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    keep(response);
    return response;
  };
  await send("/");
  const email = `speed.${Date.now()}@example.com`;
  const signUp = await send("/api/v1/auth/sign-up", "POST", {
    firstName: "Speed",
    lastName: "Demo",
    email,
    password: "violet harbor lantern 42",
    dateOfBirth: "1990-04-12",
    address: { line1: "100 Demo Street", city: "Springfield", state: "IL", zip: "62701" },
    phone: "212-555-0142",
    acceptTerms: true,
  });
  if (signUp.status !== 201) throw new Error(`sign-up answered ${signUp.status}`);
  const inbox = (await (await send("/api/v1/demo-inbox")).json()) as { data: { messages: { text: string }[] } };
  const code = inbox.data.messages.map((m) => /code is (\d{6})/.exec(m.text)?.[1]).find(Boolean);
  const verified = await send("/api/v1/auth/verify-email", "POST", { email, code });
  if (verified.status !== 200) throw new Error(`verify answered ${verified.status}`);
  return cookie();
}

async function measureApi() {
  const cookie = await signedInCookies();
  // Every response time, so p95 is exact (autocannon's summary has p90
  // and p97.5 but no p95).
  const times: number[] = [];
  const result = await new Promise<autocannon.Result>((resolve, reject) => {
    const instance = autocannon(
      { url: `${base}/api/v1/members/me`, connections: 10, amount: API_REQUESTS, headers: { cookie } },
      (error, done) => (error ? reject(error) : resolve(done)),
    );
    instance.on("response", (_client, _status, _bytes, responseTime) => times.push(responseTime));
  });
  // A 429 means the endpoint's rate limit (600 per 15 min per client) was
  // hit, usually by a run less than 15 minutes ago: the numbers would mix
  // in refusals, so none are reported.
  if (result.non2xx > 0) throw new Error(`${result.non2xx} of ${times.length} API responses were not 2xx (rate limit?): wait 15 minutes and run again`);
  const sorted = [...times].sort((a, b) => a - b);
  const percentile = (p: number) => Number(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)].toFixed(1));
  return {
    endpoint: "GET /api/v1/members/me (signed in: JWT check + session lookup + member read)",
    requests: sorted.length,
    non2xx: result.non2xx,
    connections: 10,
    p50Ms: percentile(50),
    p95Ms: percentile(95),
    p99Ms: percentile(99),
    maxMs: Number(sorted[sorted.length - 1].toFixed(1)),
  };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const server = await startServer();
  try {
    const startedAt = new Date().toISOString();
    const pages = await measurePages();
    const api = await measureApi();
    const report = { startedAt, endedAt: new Date().toISOString(), build: "production (next build + next start)", machine: `${process.platform} ${process.arch}, Node ${process.version}`, pages, api };
    fs.writeFileSync(path.join(outDir, "speed.json"), `${JSON.stringify(report, null, 2)}\n`);
    const lines = [
      `# Speed, ${startedAt}`,
      "",
      `Production build on this machine (${report.machine}), server on localhost. Lighthouse ${String(pages.profile.lighthouseVersion)}: ${String(pages.profile.name)}, values ${JSON.stringify(pages.profile.throttling)}, screen ${String(pages.profile.screen)}. First visit (storage reset), median of ${RUNS_PER_PAGE} runs.`,
      "",
      "| Throttling | Page | LCP (ms) | Target < 2500 | FCP (ms) | TBT (ms) | CLS | Server response (ms) | Transfer (KB) | Score | LCP per run |",
      "|---|---|---|---|---|---|---|---|---|---|---|",
      ...pages.results.map((r) => `| ${r.method === "simulate" ? "simulated (Lighthouse default)" : "applied (devtools)"} | ${r.page} | ${r.lcpMs} | ${r.meetsTarget ? "met" : "**missed**"} | ${r.fcpMs} | ${r.tbtMs} | ${r.cls} | ${r.ttfbMs} | ${r.transferKb} | ${r.performanceScore} | ${(r.lcpRunsMs as number[]).join(", ")} |`),
      "",
      `API: ${api.endpoint}: ${api.requests} requests, ${api.connections} connections, ${api.non2xx} non-2xx. p50 ${api.p50Ms} ms, p95 ${api.p95Ms} ms, p99 ${api.p99Ms} ms, max ${api.maxMs} ms.`,
    ];
    fs.writeFileSync(path.join(outDir, "speed.md"), `${lines.join("\n")}\n`);
    console.log(lines.join("\n"));
  } finally {
    stop(server);
  }
}

main().catch((error) => {
  console.error(`Speed run failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
