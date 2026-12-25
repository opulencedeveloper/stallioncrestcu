import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiHeaderProblems, countsOf, ICONS, JOB_WORDS, leakProblems, PAGES, pageProblems, robotsProblems, runLiveChecks, visibleText } from "../../../scripts/live-checks";
import { siteNotice } from "@/resources/layout";

// npm run check:live (Phase 7D, task 7). The page rules on their own, then
// the whole check against a small server on this computer that answers like
// the app, with one thing broken on purpose per path. The check was also run
// against a local production build (the Phase 7D report).
const NONCE = "abcdefghijklmnopqrstuv";
const GOOD_HEADERS = {
  "content-security-policy": `default-src 'self'; script-src 'self' 'nonce-${NONCE}' 'strict-dynamic'; frame-ancestors 'none'; object-src 'none'`,
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};
const page = (title: string, body: string, description = `${siteNotice} Checking and savings.`) =>
  `<!DOCTYPE html><html><head><title>${title}</title><meta name="description" content="${description}"/><meta name="robots" content="noindex, nofollow"/></head><body><main>${body}</main><footer>${siteNotice}</footer><script>self.__x="testing"</script></body></html>`;
const GOOD = page("Help · Tavren Holt", "<h1>Tavren Holt help</h1>");

describe("the page rules", () => {
  it("visible text leaves scripts, styles and tags out", () => {
    expect(visibleText(`<p>A&nbsp;b</p><script>var test=1</script><style>.x{}</style>`)).toBe("A b");
  });

  it("a good page has no problems; each broken thing is named", () => {
    expect(pageProblems("/help", GOOD)).toEqual([]);
    expect(pageProblems("/help", GOOD.replace(`<footer>${siteNotice}</footer>`, ""))).toEqual(["/help: the footer line is missing"]);
    expect(pageProblems("/help", page("Help", "<h1>Tavren Holt</h1>"))).toEqual(["/help: the title doesn't end with Tavren Holt"]);
    expect(pageProblems("/help", page("Help · Tavren Holt", "<h1>Stallion Crest help</h1>"))).toEqual(['/help: the old name: "Stallion"']);
    expect(pageProblems("/help", page("Help · Tavren Holt", "<p>Use a sample check</p>"))).toEqual(['/help: banned wording: "sample"']);
    expect(pageProblems("/help", page("Help · Tavren Holt", "<p>Member FDIC</p>"))).toEqual(['/help: a regulator term: "FDIC"']);
    expect(pageProblems("/help", page("Help · Tavren Holt", "<p>x</p>", "Checking and savings."))).toEqual(["/help: the description doesn't start with the footer line"]);
    expect(pageProblems("/help", GOOD.replace('<meta name="robots" content="noindex, nofollow"/>', ""))).toEqual(["/help: no robots noindex meta"]);
  });

  it("robots.txt must disallow everything and allow nothing", () => {
    expect(robotsProblems("User-Agent: *\nDisallow: /\n")).toEqual([]);
    expect(robotsProblems("User-Agent: *\nAllow: /\n")).toEqual(["robots.txt: doesn't disallow /", "robots.txt: allows something"]);
  });

  it("an answer shows no path, computer name or stack trace (localhost allowed only when checking localhost)", () => {
    const live = new URL("https://Tavren Holt.example");
    expect(leakProblems("/x", "Not found", live)).toEqual([]);
    expect(leakProblems("/x", "at /Users/someone/app/server.js", live)).toEqual(["/x: shows a local path"]);
    expect(leakProblems("/x", "http://localhost:3000/", live)).toEqual(["/x: shows localhost"]);
    expect(leakProblems("/x", "http://localhost:3000/", new URL("http://localhost:3200"))).toEqual([]);
    expect(leakProblems("/x", "Error: boom\n    at handler (server.js:10:5)", live)).toEqual(["/x: shows a stack trace"]);
    expect(leakProblems("/x", "/app/node_modules/next/dist", live)).toEqual(["/x: shows node_modules"]);
  });
});

describe("the job route's refusal", () => {
  it("has an API answer's headers", () => {
    const good = { "content-security-policy": "default-src 'none'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "cache-control": "no-store" };
    expect(apiHeaderProblems("/j", good)).toEqual([]);
    expect(apiHeaderProblems("/j", { ...good, "content-security-policy": "default-src 'self'", "cache-control": "public" })).toEqual(["/j: default-src 'none' missing", "/j: frame-ancestors 'none' missing", "/j: no-store missing"]);
  });

  it("may say nothing about jobs or the secret", () => {
    for (const text of ["This address is for the scheduler only.", "Run the jobs", "a cron call", "Wrong secret", "Bearer missing", "bad token", "Authorization required"]) expect(text, text).toMatch(JOB_WORDS);
    for (const text of ["Not allowed.", '{"message":"error","description":"You can\'t use this address.","data":null}']) expect(text, text).not.toMatch(JOB_WORDS);
  });
});

describe("the whole check against a server on this computer", () => {
  let server: http.Server;
  let base = "";
  const seen: { method: string; cookie: string | undefined }[] = [];
  const jobAuthorizations: (string | undefined)[] = [];
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      seen.push({ method: req.method ?? "", cookie: req.headers.cookie });
      const url = req.url ?? "/";
      const send = (status: number, body: string, headers: Record<string, string> = {}, type = "text/html; charset=utf-8") => {
        res.writeHead(status, { ...GOOD_HEADERS, "content-type": type, ...headers });
        res.end(body);
      };
      const listed = PAGES.find((each) => each.path === url);
      if (listed) {
        // Broken on purpose: /features without the footer line, /staff/sign-in without CSP.
        if (url === "/features") return send(200, page("Features · Tavren Holt", "<h1>Tavren Holt</h1>").replace(`<footer>${siteNotice}</footer>`, ""));
        if (url === "/staff/sign-in") return send(200, GOOD, { "content-security-policy": "" });
        return send(listed.status, GOOD);
      }
      if (url === "/robots.txt") return send(200, "User-Agent: *\nDisallow: /\n", {}, "text/plain");
      if (url === "/help/") return send(308, "", { location: "/help" });
      // Like Next.js's own answer: no headers.
      if (url.startsWith("//")) {
        res.writeHead(308, { location: url.replace(/^\/+/, "/") });
        return res.end();
      }
      // A secret is set: 401 with nothing about jobs, but broken on purpose for a wrong secret.
      if (url === "/api/internal/jobs/due") {
        jobAuthorizations.push(req.headers.authorization);
        const api = { "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'", "cache-control": "no-store" };
        return req.headers.authorization
          ? send(401, '{"message":"error","description":"This address is for the scheduler only.","data":null}', api, "application/json")
          : send(401, '{"message":"error","description":"Not allowed.","data":null}', api, "application/json");
      }
      const icon = ICONS.find((each) => each.path === url);
      if (icon) return send(200, "", {}, url.endsWith(".svg") ? "image/svg+xml" : url.endsWith(".png") ? "image/png" : "image/x-icon");
      // An error answer that gives the server away.
      if (url === "/api/v1/accounts") return send(401, '{"error":"at /home/app/server.js:1:1"}', {}, "application/json");
      return send(404, "Not found", {}, "text/plain");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("finds exactly what was broken, says why HTTPS checks don't apply, and only ever GETs without cookies", async () => {
    const results = await runLiveChecks(base, { timeoutMs: 5_000 });
    const failed = results.filter(({ outcome }) => outcome === "failed").map(({ path, problems }) => [path, problems]);
    expect(failed).toEqual([
      ["/features", ["/features: the footer line is missing"]],
      ["/staff/sign-in", ["/staff/sign-in: script-src nonce missing", "/staff/sign-in: script-src strict-dynamic missing", "/staff/sign-in: frame-ancestors 'none' missing", "/staff/sign-in: object-src 'none' missing"]],
      ["//help", expect.arrayContaining(["//help: X-Robots-Tag noindex missing"])],
      ["//evil.example/", expect.arrayContaining(["//evil.example/: nosniff missing"])],
      ["/api/internal/jobs/due", ["/api/internal/jobs/due (a wrong secret): the answer talks about jobs or the secret"]],
      ["/api/v1/accounts", ["/api/v1/accounts: shows a local path"]],
    ]);
    // Once without the secret, once with a made-up one, never anything else.
    expect(jobAuthorizations).toHaveLength(2);
    expect(jobAuthorizations[0]).toBeUndefined();
    expect(jobAuthorizations[1]).toMatch(/^Bearer [0-9a-f]{48}$/);
    expect(results.filter(({ outcome }) => outcome === "not applicable").map(({ check, problems }) => [check, problems])).toEqual([
      ["HTTP goes to HTTPS", ["the address checked is http, not https"]],
      ["HSTS on HTTPS", ["the address checked is http, not https"]],
      ["www goes to the main name", ["the address checked is http, not https"]],
    ]);
    expect(countsOf(results)).toEqual({ checks: results.length, passed: results.length - 9, failed: 6, notApplicable: 3 });
    expect(new Set(seen.map(({ method }) => method))).toEqual(new Set(["GET"]));
    expect(seen.every(({ cookie }) => cookie === undefined)).toBe(true);
  });
});
