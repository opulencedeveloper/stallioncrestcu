import crypto from "node:crypto";
import { siteNotice } from "../src/resources/layout";
import { BRAND } from "../src/constants/brand";
import { BANNED_UI_WORDS, OLD_NAME_WORDS } from "../tests/support/banned-words";
import { headerProblems, REGULATOR_TERMS, scrub } from "../tests/support/page-checks";

// The checks of `npm run check:live` (Phase 7D, task 7). Every request is a
// GET without cookies: nothing on the site changes and nobody signs in.
// Each check gives passed, failed or "not applicable" with the reason (a
// check that needs HTTPS, against a local http address), and the details
// are scrubbed as the walkthrough's results are.

export type Outcome = "passed" | "failed" | "not applicable";
export interface CheckResult {
  check: string;
  path: string;
  outcome: Outcome;
  problems: string[];
}

// Pages a visitor reaches without signing in, with the answer each gives
// a fresh browser.
export const PAGES: { path: string; kind: "public" | "sign-in" | "not found"; status: number }[] = [
  { path: "/", kind: "public", status: 200 },
  { path: "/accounts-and-rates", kind: "public", status: 200 },
  { path: "/features", kind: "public", status: 200 },
  { path: "/security-center", kind: "public", status: 200 },
  { path: "/help", kind: "public", status: 200 },
  { path: "/sign-in", kind: "sign-in", status: 200 },
  { path: "/sign-up", kind: "sign-in", status: 200 },
  { path: "/forgot-password", kind: "sign-in", status: 200 },
  { path: "/reset-password", kind: "sign-in", status: 200 },
  { path: "/verify-email", kind: "sign-in", status: 200 },
  { path: "/staff/sign-in", kind: "sign-in", status: 200 },
  { path: "/no-such-page", kind: "not found", status: 404 },
];

export const ICONS: { path: string; type: RegExp }[] = [
  { path: "/favicon.ico", type: /^image\/(x-icon|vnd\.microsoft\.icon)/ },
  { path: "/icon.svg", type: /^image\/svg\+xml/ },
  { path: "/apple-icon.png", type: /^image\/png/ },
];

// What a page or answer must never show: a path on a computer, this
// computer's name, a stack trace or a framework's internals.
const LEAKS: [string, RegExp][] = [
  ["a local path", /(\/Users\/|\/home\/[a-z]|[A-Z]:\\\\|\/var\/www\/|\/opt\/)/],
  ["localhost", /\blocalhost\b|127\.0\.0\.1/],
  ["a stack trace", /\n\s+at [^\n]+\(?[^\n]*:\d+:\d+\)?/],
  ["node_modules", /node_modules/],
  ["webpack-internal", /webpack-internal:/],
];

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

async function get(url: string, timeoutMs: number, extra: Record<string, string> = {}): Promise<Answer> {
  const response = await fetch(url, { method: "GET", redirect: "manual", headers: { "User-Agent": "Tavren Holt-check-live/1.0", Accept: "text/html,*/*", ...extra }, signal: AbortSignal.timeout(timeoutMs) });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => (headers[name] = value));
  const type = headers["content-type"] ?? "";
  const body = /^(text\/|application\/(json|javascript))/.test(type) ? await response.text() : (await response.arrayBuffer(), "");
  return { status: response.status, headers, body };
}

// The text a person sees: no scripts, styles or tags.
export function visibleText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const titleOf = (html: string) => /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ?? "";
const metaOf = (html: string, name: string) => new RegExp(`<meta[^>]+name="${name}"[^>]+content="([^"]*)"`, "i").exec(html)?.[1] ?? null;

// The page as the walkthrough's page check sees it, without a browser.
export function pageProblems(path: string, html: string): string[] {
  const problems: string[] = [];
  const text = visibleText(html);
  const title = titleOf(html);
  if (!text.includes(siteNotice)) problems.push("the footer line is missing");
  if (!title.endsWith(BRAND.NAME)) problems.push(`the title doesn't end with ${BRAND.NAME}`);
  if (!text.includes(BRAND.NAME)) problems.push(`${BRAND.NAME} isn't on the page`);
  const description = metaOf(html, "description");
  if (!description?.startsWith(siteNotice)) problems.push("the description doesn't start with the footer line");
  if (!(metaOf(html, "robots") ?? "").includes("noindex")) problems.push("no robots noindex meta");
  const shown = `${title} ${text} ${description ?? ""}`;
  const old = OLD_NAME_WORDS.exec(shown);
  if (old) problems.push(`the old name: "${old[0]}"`);
  const banned = BANNED_UI_WORDS.exec(shown.split(siteNotice).join(" "));
  if (banned) problems.push(`banned wording: "${banned[0]}"`);
  const regulator = REGULATOR_TERMS.exec(shown);
  if (regulator) problems.push(`a regulator term: "${regulator[0]}"`);
  return problems.map((problem) => `${path}: ${problem}`);
}

// Words the job route's refusal must not use.
export const JOB_WORDS = /job|secret|schedul|cron|bearer|token|authori[sz]/i;

export function jobRefusalProblems(label: string, answer: Answer, base: URL): string[] {
  return [
    ...(answer.status === 401 ? [] : [`${label}: answered ${answer.status}, expected 401`]),
    ...(JOB_WORDS.test(answer.body) ? [`${label}: the answer talks about jobs or the secret`] : []),
    ...apiHeaderProblems(label, answer.headers),
    ...leakProblems(label, answer.body, base),
  ];
}

// An API answer's headers: no page, so nothing may load at all.
export function apiHeaderProblems(label: string, headers: Record<string, string>): string[] {
  const directives = (headers["content-security-policy"] ?? "").split(";").map((part) => part.trim());
  const checks: [string, boolean][] = [
    ["default-src 'none'", directives.includes("default-src 'none'")],
    ["frame-ancestors 'none'", directives.includes("frame-ancestors 'none'")],
    ["nosniff", headers["x-content-type-options"] === "nosniff"],
    ["referrer policy", headers["referrer-policy"] === "no-referrer"],
    ["X-Robots-Tag noindex", (headers["x-robots-tag"] ?? "").includes("noindex")],
    ["no-store", (headers["cache-control"] ?? "").includes("no-store")],
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => `${label}: ${name} missing`);
}

export function leakProblems(path: string, body: string, base: URL): string[] {
  const local = ["localhost", "127.0.0.1"].includes(base.hostname);
  return LEAKS.filter(([name, pattern]) => !(local && name === "localhost") && pattern.test(body)).map(([name]) => `${path}: shows ${name}`);
}

export function robotsProblems(body: string): string[] {
  const lines = body.split(/\r?\n/).map((line) => line.trim().toLowerCase());
  const problems: string[] = [];
  if (!lines.includes("user-agent: *")) problems.push("robots.txt: no User-Agent: *");
  if (!lines.includes("disallow: /")) problems.push("robots.txt: doesn't disallow /");
  if (lines.some((line) => line.startsWith("allow:"))) problems.push("robots.txt: allows something");
  return problems;
}

const isRedirect = (status: number) => [301, 302, 307, 308].includes(status);

export interface LiveOptions {
  timeoutMs?: number;
}

export async function runLiveChecks(baseUrl: string, { timeoutMs = 20_000 }: LiveOptions = {}): Promise<CheckResult[]> {
  const base = new URL(baseUrl);
  const origin = base.origin;
  const https = base.protocol === "https:";
  const results: CheckResult[] = [];
  const record = (check: string, path: string, problems: string[], notApplicable?: string) =>
    results.push({ check, path, outcome: notApplicable ? "not applicable" : problems.length ? "failed" : "passed", problems: (notApplicable ? [notApplicable] : problems).map(scrub) });
  const attempt = async (check: string, path: string, body: () => Promise<string[]>) => {
    try {
      record(check, path, await body());
    } catch (error) {
      record(check, path, [`${path}: no answer (${error instanceof Error ? error.message : String(error)})`]);
    }
  };

  // HTTPS, HTTP to HTTPS, www to the main name, HSTS.
  const notHttps = https ? undefined : "the address checked is http, not https";
  if (https) {
    await attempt("HTTP goes to HTTPS", "/", async () => {
      const answer = await get(`http://${base.host}/`, timeoutMs);
      const to = answer.headers.location ?? "";
      return isRedirect(answer.status) && to.startsWith(`https://${base.host}/`) ? [] : [`http://${base.host}/ answered ${answer.status} to "${to}"`];
    });
    await attempt("HSTS on HTTPS", "/", async () => {
      const value = (await get(`${origin}/`, timeoutMs)).headers["strict-transport-security"] ?? "";
      const age = Number(/max-age=(\d+)/.exec(value)?.[1] ?? 0);
      return age >= 31_536_000 ? [] : [`Strict-Transport-Security is "${value}"`];
    });
  } else {
    record("HTTP goes to HTTPS", "/", [], notHttps);
    record("HSTS on HTTPS", "/", [], notHttps);
  }
  const apex = !base.hostname.startsWith("www.") && base.hostname.includes(".") && !/^\d+\.\d+\.\d+\.\d+$/.test(base.hostname);
  if (https && apex) {
    await attempt("www goes to the main name", "/", async () => {
      const answer = await get(`https://www.${base.host}/`, timeoutMs);
      const to = answer.headers.location ?? "";
      return isRedirect(answer.status) && to.startsWith(`${origin}/`) ? [] : [`https://www.${base.host}/ answered ${answer.status} to "${to}"`];
    });
  } else {
    record("www goes to the main name", "/", [], https ? "the address checked has no www form" : notHttps);
  }

  // Every page a visitor reaches without signing in.
  for (const page of PAGES) {
    await attempt(`${page.kind} page`, page.path, async () => {
      const answer = await get(`${origin}${page.path}`, timeoutMs);
      const problems = answer.status === page.status ? [] : [`${page.path}: answered ${answer.status}, expected ${page.status}`];
      return [...problems, ...headerProblems(page.path, answer.headers), ...pageProblems(page.path, answer.body), ...leakProblems(page.path, answer.body, base)];
    });
  }

  // robots.txt disallows everything.
  await attempt("robots.txt", "/robots.txt", async () => {
    const answer = await get(`${origin}/robots.txt`, timeoutMs);
    return [...(answer.status === 200 ? [] : [`/robots.txt: answered ${answer.status}`]), ...robotsProblems(answer.body), ...(answer.headers["x-robots-tag"]?.includes("noindex") ? [] : ["/robots.txt: X-Robots-Tag noindex missing"])];
  });

  // A trailing slash, and repeated slashes: a redirect that carries the
  // headers too (7A: Next.js's own answer to repeated slashes doesn't, so
  // the host adds them, task 4).
  // Repeated slashes keep a trailing one (Next.js's own redirect); either
  // way the address stays on this site.
  for (const [check, path, to] of [
    ["trailing slash", "/help/", ["/help"]],
    ["repeated slashes", "//help", ["/help"]],
    ["repeated slashes, another host's name", "//evil.example/", ["/evil.example", "/evil.example/"]],
  ] as const) {
    await attempt(check, path, async () => {
      const answer = await get(`${origin}${path}`, timeoutMs);
      const location = answer.headers.location ?? "";
      const target = location.startsWith("/") ? location : (() => {
        try {
          const url = new URL(location);
          return url.origin === origin ? url.pathname : `elsewhere: ${url.host}`;
        } catch {
          return location;
        }
      })();
      return [
        ...(isRedirect(answer.status) && (to as readonly string[]).includes(target) ? [] : [`${path}: answered ${answer.status} to "${location}", expected a redirect to ${to.join(" or ")}`]),
        ...headerProblems(path, answer.headers),
      ];
    });
  }

  // The job route without the secret, and with a made-up one: 401 that says
  // nothing about jobs or the secret (owner, 2026-12-22). The real secret is
  // never sent, so no job runs.
  const jobs = "/api/internal/jobs/due";
  for (const [label, extra] of [
    ["without the secret", {}],
    ["a wrong secret", { Authorization: `Bearer ${crypto.randomBytes(24).toString("hex")}` }],
  ] as const) {
    await attempt(`job route, ${label}`, jobs, async () => jobRefusalProblems(`${jobs} (${label})`, await get(`${origin}${jobs}`, timeoutMs, extra), base));
  }

  // The icons.
  for (const icon of ICONS) {
    await attempt("icon", icon.path, async () => {
      const answer = await get(`${origin}${icon.path}`, timeoutMs);
      const type = answer.headers["content-type"] ?? "";
      return answer.status === 200 && icon.type.test(type) ? [] : [`${icon.path}: answered ${answer.status} as "${type}"`];
    });
  }

  // Answers that go wrong without signing in: nothing about the server in them.
  // A broken address in a page and in an API route (the second is answered
  // by Next.js itself, 500, before the app's code), an API without a
  // session, a route and a file that don't exist, a GET to a POST route.
  for (const path of ["/%E0%A4%A", "/api/v1/accounts/%E0%A4%A", "/api/v1/accounts", "/api/v1/no-such-route", "/_next/static/no-such-file.js", "/api/v1/auth/sign-in"]) {
    await attempt("error answer shows nothing of the server", path, async () => {
      const answer = await get(`${origin}${path}`, timeoutMs);
      return [...(answer.status >= 400 ? [] : [`${path}: answered ${answer.status}, expected an error`]), ...leakProblems(path, answer.body, base)];
    });
  }

  return results;
}

export function countsOf(results: CheckResult[]) {
  return {
    checks: results.length,
    passed: results.filter(({ outcome }) => outcome === "passed").length,
    failed: results.filter(({ outcome }) => outcome === "failed").length,
    notApplicable: results.filter(({ outcome }) => outcome === "not applicable").length,
  };
}
