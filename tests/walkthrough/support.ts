import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { Browser, BrowserContext, BrowserContextOptions, Page, Request, TestInfo } from "@playwright/test";
import { siteNotice } from "@/resources/layout";
import { withoutIds } from "../support/address-names";
import { BANNED_UI_WORDS, OLD_NAME_WORDS } from "../support/banned-words";

// Shared by every phase walkthrough: a step recorder that writes the results
// file the report counts from, console and CSP capture,
// and the design checks (architecture.md §10, design.md).
//
// The results file holds step names, timings, counts and short messages
// only: never cookies, tokens, codes, emails or session ids (the repo is
// public, owner answer Q8).

export const MIN_TARGET_PX = 48;

export interface DesignResult {
  page: string;
  state: string;
  axeViolations: { id: string; impact: string | null; nodes: number; where: string[] }[];
  smallTargets: { what: string; width: number; height: number }[];
  targetsChecked: number;
  amountsChecked: number;
  clippedAmounts: string[];
  fabsChecked: number;
  underFab: string[];
  // The footer line, at the top of the page and after scrolling.
  noticeCovered: string[];
  // What the phone's bottom navigation would hide at the end of the page.
  behindBottomNav: string[];
  horizontalOverflowPx: number;
  // Safeguards on the same page: the footer line present and visible, the
  // same sentence in the description, noindex, and neither "demo" nor a
  // regulator term in the text, title, description or accessible names.
  safeguardProblems: string[];
}

export interface StepResult {
  name: string;
  status: "passed" | "failed" | "not run";
  startedAt: string | null;
  durationMs: number | null;
  consoleErrors: string[];
  cspViolations: string[];
  // Chrome logs "Failed to load resource" for every 4xx; these are the
  // responses the step itself expects (a wrong password's 401, an expired
  // access token's 401 before the silent refresh). Listed, not hidden.
  expectedHttpErrors: string[];
  expectedConsoleErrors: string[];
  // Page (document) responses whose security headers were checked.
  documentsChecked: number;
  headerProblems: string[];
  design: DesignResult[];
  error: string | null;
}

interface Expected {
  path: string;
  // A status, or the browser's own network error (net::ERR_...).
  status: number | string;
}

interface StepOptions {
  expect?: Expected[];
  // Only for a step that breaks a page on purpose to see the error page.
  expectConsole?: RegExp;
}

class StepFailed extends Error {}

const QUIET_TIMEOUT_MS = 30_000;
const openRequests = new WeakMap<Page, Map<Request, number>>();

function trackRequests(page: Page) {
  const open = new Map<Request, number>();
  openRequests.set(page, open);
  page.on("request", (request) => void open.set(request, Date.now()));
  page.on("requestfinished", (request) => void open.delete(request));
  page.on("requestfailed", (request) => void open.delete(request));
}

// Waits until the page has stopped loading. "networkidle" happens once per
// page load, so requests sent later (a list refreshed after a change) are
// followed here: none open for a moment, and what came back drawn. A request that never ends fails
// the step and is named (path only), so a hang can be told from a slow page.
export async function settle(page: Page) {
  const deadline = Date.now() + QUIET_TIMEOUT_MS;
  const open = () => openRequests.get(page)?.size ?? 0;
  try {
    await page.waitForLoadState("networkidle", { timeout: QUIET_TIMEOUT_MS });
    for (let quiet = 0; quiet < 3 && !page.isClosed(); quiet = open() ? 0 : quiet + 1) {
      if (Date.now() > deadline) throw new Error("requests still open");
      await page.waitForTimeout(50);
    }
  } catch (error) {
    if (page.isClosed()) return;
    const now = Date.now();
    const requests = [...(openRequests.get(page) ?? [])].map(
      ([request, since]) => `${request.method()} ${request.resourceType()} ${safePath(request.url())} (${Math.round((now - since) / 1000)} s)`,
    );
    throw new Error(`${safePath(page.url())} still loading: ${requests.join(", ") || "no open request"}`, { cause: error });
  }
}

// Records one walkthrough run. It watches every page opened through it, in
// any number of browser contexts ("browsers"), so a step that uses two
// members or two tabs is held to the same zero-error rule as any other.
export class Walkthrough {
  readonly steps: StepResult[] = [];
  private readonly pages = new Set<Page>();
  private readonly contexts = new Set<BrowserContext>();
  private readonly designed = new Set<string>();
  private readonly runErrors: string[] = [];
  private consoleErrors: string[] = [];
  private httpErrors: { url: string; text: string }[] = [];
  private cspViolations: string[] = [];
  private headerProblems: string[] = [];
  private documentsChecked = 0;
  private current: StepResult | null = null;
  private readonly startedAt = new Date().toISOString();

  constructor(
    private readonly browser: Browser,
    private readonly info: TestInfo,
    private readonly meta: Record<string, unknown>,
    plannedSteps: readonly string[],
  ) {
    for (const name of plannedSteps) {
      this.steps.push({ name, status: "not run", startedAt: null, durationMs: null, consoleErrors: [], cspViolations: [], expectedHttpErrors: [], expectedConsoleErrors: [], documentsChecked: 0, headerProblems: [], design: [], error: null });
    }
    // On disk before the first step: a run that dies still lists every step.
    this.write();
  }

  // A separate browser profile: its own cookies and storage.
  // `address` is the client address it comes from (D32): different people
  // have different ones, and limits count per address. Documentation range.
  async openBrowser(address?: string, options: BrowserContextOptions = {}): Promise<BrowserContext> {
    const context = await this.browser.newContext({ ...options, ...(address ? { extraHTTPHeaders: { "X-Forwarded-For": address } } : {}) });
    this.contexts.add(context);
    // Reported as they happen, so violations survive page navigations.
    await context.exposeBinding("__reportCsp", (_source, text: string) => void this.cspViolations.push(scrub(text)));
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        (window as unknown as { __reportCsp: (text: string) => void }).__reportCsp(
          `${location.pathname}: ${event.violatedDirective} ${event.blockedURI || "inline"}`,
        );
      });
    });
    return context;
  }

  // A tab in that browser, watched.
  async openTab(context: BrowserContext): Promise<Page> {
    const page = await context.newPage();
    trackRequests(page);
    this.pages.add(page);
    page.on("close", () => this.pages.delete(page));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = scrub(message.text());
      if (text.startsWith("Failed to load resource")) this.httpErrors.push({ url: message.location().url, text });
      else this.consoleErrors.push(text);
    });
    page.on("pageerror", (error) => this.consoleErrors.push(`pageerror: ${scrub(error.message)}`));
    page.on("response", (response) => {
      const request = response.request();
      if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
      const url = new URL(response.url());
      if (url.origin !== new URL(this.baseURL()).origin || url.pathname.startsWith("/api/")) return;
      this.documentsChecked += 1;
      this.headerProblems.push(...headerProblems(url.pathname, response.headers()));
    });
    return page;
  }

  async closeBrowser(context: BrowserContext) {
    this.contexts.delete(context);
    await context.close();
  }

  // Steps that depend on each other. A failed step ends its group (the rest
  // of the group stays "not run" and counts as failed); other groups still
  // run unless they need a step that did not pass.
  async group(needs: readonly string[], body: () => Promise<void>) {
    const missing = needs.filter((name) => this.steps.find((s) => s.name === name)?.status !== "passed");
    if (missing.length) return;
    try {
      await body();
    } catch (error) {
      if (!(error instanceof StepFailed)) this.runErrors.push(clean(error));
    } finally {
      for (const context of [...this.contexts]) await this.closeBrowser(context).catch(() => undefined);
      this.write();
    }
  }

  async step(name: string, body: () => Promise<void>, options: StepOptions = {}) {
    const result = this.steps.find((s) => s.name === name);
    if (!result) throw new Error(`Unplanned step: ${name}`);
    if (result.status !== "not run") throw new Error(`Step run twice: ${name}`);
    result.startedAt = new Date().toISOString();
    const started = Date.now();
    this.current = result;
    this.consoleErrors = [];
    this.httpErrors = [];
    this.cspViolations = [];
    this.headerProblems = [];
    this.documentsChecked = 0;
    let bodyError: string | null = null;
    try {
      await body();
      for (const page of this.pages) await settle(page);
    } catch (error) {
      bodyError = clean(error);
      await this.screenshots(name);
    }
    // Collected for failed steps too, so a failure shows everything it saw.
    const unexpectedHttp: string[] = [];
    for (const error of this.httpErrors) {
      const pathname = safePath(error.url);
      const expected = options.expect?.some((e) => pathname === e.path && error.text.includes(typeof e.status === "number" ? `status of ${e.status}` : e.status));
      (expected ? result.expectedHttpErrors : unexpectedHttp).push(`${pathname} ${error.text}`);
    }
    const isExpected = (text: string) => Boolean(options.expectConsole?.test(text));
    result.expectedConsoleErrors = this.consoleErrors.filter(isExpected);
    result.consoleErrors = [...this.consoleErrors.filter((text) => !isExpected(text)), ...unexpectedHttp];
    result.cspViolations = [...this.cspViolations];
    result.headerProblems = [...this.headerProblems];
    result.documentsChecked = this.documentsChecked;
    const problems = [
      bodyError,
      result.consoleErrors.length && `${result.consoleErrors.length} console errors`,
      result.cspViolations.length && `${result.cspViolations.length} CSP violations`,
      result.headerProblems.length && `headers: ${result.headerProblems.join(", ")}`,
      ...result.design.map(designProblems),
    ].filter(Boolean);
    result.status = problems.length ? "failed" : "passed";
    result.error = problems.length ? problems.join("; ").slice(0, 1500) : null;
    result.durationMs = Date.now() - started;
    this.current = null;
    this.write();
    console.log(`  ${result.status === "passed" ? "✓" : "✗"} ${name} (${(result.durationMs / 1000).toFixed(1)} s)${result.error ? `\n      ${result.error}` : ""}`);
    if (problems.length) throw new StepFailed(name);
  }

  // Design and safeguard checks for the page as it is now, counted in the
  // current step. `state` names what is on screen when a page is checked in
  // more than one state (form errors, open menu).
  async design(page: Page, state = "default") {
    if (!this.current) throw new Error("design() is only for use inside a step");
    const key = `${designName(page)} ${state}`;
    if (this.designed.has(key)) return;
    this.designed.add(key);
    // While loading, the network is busy on purpose (see designWhileLoading).
    if (state !== "loading") await settle(page);
    await showBands(page);
    // Colours are measured once transitions are over (a button fading from
    // disabled to enabled takes 250 ms). Endless ones, like a skeleton's
    // pulse, have no end to wait for.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
          .map((a) => a.finished.catch(() => undefined)),
      ).then(() => undefined),
    );
    this.current.design.push(await designCheck(page, state));
    if (process.env.WALKTHROUGH_SCREENSHOTS === "1") await this.screenshot(page, path.join("walkthrough-pages", `${this.info.project.name}-${key.replace(/[^a-z0-9]+/gi, "-")}.png`), true);
  }

  // Opens a page with its data held back, checks what a visitor sees while
  // waiting, then lets the data through.
  async designWhileLoading(page: Page, path: string, api: string, loadingLabel: string) {
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**${api}`, async (route) => {
      await held;
      await route.continue();
    });
    try {
      await page.goto(path);
      await page.getByLabel(loadingLabel).waitFor();
      await this.design(page, "loading");
    } finally {
      release();
      await page.getByLabel(loadingLabel).waitFor({ state: "hidden" });
      await page.unroute(`**${api}`);
    }
  }

  finish() {
    this.write();
    const bad = this.steps.filter((s) => s.status !== "passed");
    if (bad.length || this.runErrors.length) {
      throw new Error([...bad.map((s) => `${s.status}: ${s.name}${s.error ? `: ${s.error}` : ""}`), ...this.runErrors].join("\n"));
    }
  }

  private baseURL() {
    return this.info.project.use.baseURL!;
  }

  // For debugging only, under test-results/ (git-ignored).
  private async screenshots(name: string) {
    let index = 0;
    for (const page of this.pages) {
      await this.screenshot(page, path.join("walkthrough-failures", `${this.info.project.name}-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}-${index++}.png`));
    }
  }

  // Never shows a QR code, setup key, recovery code or typed-in code.
  private async screenshot(page: Page, file: string, fullPage = false) {
    const mask = [...["mfa-qr", "mfa-key", "recovery-codes"].map((id) => page.getByTestId(id)), page.locator("form input")];
    await page.screenshot({ path: path.join("test-results", file), timeout: 15_000, fullPage, mask }).catch(() => undefined);
  }

  private write() {
    const file = process.env.WALKTHROUGH_RESULTS_FILE ?? path.join("test-results", "walkthrough", `${this.info.project.name}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const count = (status: StepResult["status"]) => this.steps.filter((s) => s.status === status).length;
    const counts = {
      planned: this.steps.length,
      run: this.steps.length - count("not run"),
      passed: count("passed"),
      failed: count("failed"),
      notRun: count("not run"),
      consoleErrors: this.steps.reduce((n, s) => n + s.consoleErrors.length, 0),
      cspViolations: this.steps.reduce((n, s) => n + s.cspViolations.length, 0),
      documentsChecked: this.steps.reduce((n, s) => n + s.documentsChecked, 0),
    };
    const body = { ...this.meta, project: this.info.project.name, startedAt: this.startedAt, endedAt: new Date().toISOString(), counts, runErrors: this.runErrors, steps: this.steps };
    fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  }
}

// Security headers every page must carry (SEC-010, SAFE-005).
function headerProblems(pathname: string, headers: Record<string, string>): string[] {
  const csp = headers["content-security-policy"] ?? "";
  const directive = (name: string) => csp.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) ?? "";
  const checks: [string, boolean][] = [
    ["script-src nonce", /'nonce-[A-Za-z0-9+/=]{16,}'/.test(directive("script-src"))],
    ["script-src strict-dynamic", directive("script-src").includes("'strict-dynamic'")],
    ["no script unsafe-inline", !directive("script-src").includes("'unsafe-inline'")],
    ["frame-ancestors 'none'", directive("frame-ancestors") === "frame-ancestors 'none'"],
    ["object-src 'none'", directive("object-src") === "object-src 'none'"],
    ["nosniff", headers["x-content-type-options"] === "nosniff"],
    ["referrer policy", headers["referrer-policy"] === "no-referrer"],
    ["X-Robots-Tag noindex", (headers["x-robots-tag"] ?? "").includes("noindex")],
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => `${pathname}: ${name} missing`);
}

export const REGULATOR_TERMS = /\b(FDIC|NCUA)\b|Equal Housing|federally insured|insured by|NCUSIF/i;

// Also for pages outside the design checks (printed ones).
export async function safeguardProblems(page: Page) {
  const seen = await page.evaluate(() => {
    const line = document.querySelector<HTMLElement>("[data-testid=site-notice]");
    const style = line && getComputedStyle(line);
    const names = [...document.querySelectorAll("*")].flatMap((el) =>
      ["aria-label", "aria-description", "aria-roledescription", "alt", "title", "placeholder"].map((name) => el.getAttribute(name) ?? ""),
    );
    return {
      line: line?.innerText ?? "",
      lineVisible: Boolean(line?.checkVisibility({ opacityProperty: true, visibilityProperty: true })),
      linePx: style ? parseFloat(style.fontSize) : 0,
      lineButtons: line?.querySelectorAll("button").length ?? 0,
      robots: [...document.querySelectorAll('meta[name="robots"]')].map((m) => m.getAttribute("content") ?? ""),
      description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
      title: document.title,
      // textContent too: visually hidden text is read out.
      text: `${document.body.innerText}\n${[...document.querySelectorAll("main, header, footer, nav, [role=dialog], [role=status], [role=alert]")].map((el) => el.textContent).join("\n")}`,
      names: names.filter(Boolean),
      uploads: document.querySelectorAll("input[type=file], [capture], video").length,
    };
  });
  const words = [seen.text, seen.title, seen.description, ...seen.names];
  const found = (pattern: RegExp) => words.map((text) => pattern.exec(text)?.[0]).find(Boolean);
  const term = found(REGULATOR_TERMS);
  const oldName = words.map((text) => new RegExp(`.{0,20}(${OLD_NAME_WORDS.source}).{0,20}`, "i").exec(text)?.[0]).find(Boolean);
  const demo = words.map((text) => /.{0,20}demo.{0,20}/i.exec(text)?.[0]).find(Boolean);
  // The owner's list of 2026-12-21, with the footer line taken out first.
  const banned = words.map((text) => new RegExp(`.{0,20}(${BANNED_UI_WORDS.source}).{0,20}`, "i").exec(text.split(siteNotice).join(" "))?.[0]).find(Boolean);
  return [
    seen.line.trim() !== siteNotice && `footer line wording "${seen.line}"`,
    !seen.lineVisible && "footer line not visible",
    seen.linePx < 12 && `footer line ${seen.linePx} px`,
    seen.lineButtons > 0 && "footer line has a button",
    !(seen.robots.length && seen.robots.every((r) => r.includes("noindex"))) && "noindex meta",
    !seen.title.includes("Tavrenholt") && `title "${seen.title}"`,
    !seen.description.startsWith(siteNotice) && "meta description",
    demo && `the word "demo": "${demo}"`,
    banned && `banned wording: "${banned}"`,
    term && `regulator term "${term}"`,
    oldName && `the old name or mark: "${oldName}"`,
    seen.uploads > 0 && "something that takes a file or a camera (SAFE-006)",
  ].filter((p): p is string => Boolean(p));
}

// The public pages' bands fade in the first time they scroll into view
// (design.md §13.8): each one still waiting is scrolled to, as a reader
// would, and the page put back where it was. The caller then waits for every
// animation to end; nothing here sleeps for a fixed time.
export async function showBands(page: Page) {
  const from = await page.evaluate(() => (document.querySelector("[data-reveal=pending]") ? window.scrollY : null));
  if (from === null) return;
  const pending = page.locator("[data-reveal=pending]");
  while (await pending.count()) {
    const band = await pending.first().elementHandle();
    if (!band) continue;
    await band.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
    await page.waitForFunction((el) => (el as HTMLElement).dataset.reveal === "shown", band, { timeout: 5_000 });
  }
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), from);
}

async function designCheck(page: Page, state: string): Promise<DesignResult> {
  // The field that has focus is where the browser keeps it for a keyboard
  // user: in view, clear of the sticky bars through the page's scroll
  // padding. Playwright scrolls a field it fills only just into view, which
  // can leave it under a bar; axe then checks the page as left (owner,
  // 2026-12-19). Every rule still applies to everything on screen.
  await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (el && el !== document.body && !el.closest('[role="dialog"]')) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  // Then no target is left with only a sliver showing beside a sticky bar:
  // the page scrolls by the smallest amount that leaves every target on
  // screen usable (at least 24 px showing) or out of sight, as a person would
  // scroll to use it (owner, 2026-12-19). If no such position is found, the
  // page stays and axe reports what it sees.
  const scrolled = await page.evaluate(() => {
    const showing = (bar: Element) => {
      const style = getComputedStyle(bar);
      const r = bar.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && r.height > 0;
    };
    const bars = () => {
      const top = [...document.querySelectorAll(".MuiAppBar-root")].filter((bar) => showing(bar) && ["sticky", "fixed"].includes(getComputedStyle(bar).position) && bar.getBoundingClientRect().top <= 1);
      const bottom = [document.querySelector("[data-testid=site-notice]"), document.querySelector("[data-member-nav]")].filter((bar): bar is Element => Boolean(bar) && showing(bar!) && bar!.getBoundingClientRect().top > 0);
      return {
        all: [...top, ...bottom],
        topEdge: Math.max(0, ...top.map((bar) => bar.getBoundingClientRect().bottom)),
        bottomEdge: Math.min(window.innerHeight, ...bottom.map((bar) => bar.getBoundingClientRect().top)),
      };
    };
    const targets = () => {
      const { all } = bars();
      return [...document.querySelectorAll<HTMLElement>("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [tabindex]:not([tabindex='-1'])")]
        .map((el) => (el.matches("input[type=checkbox], input[type=radio]") ? (el.closest(".MuiButtonBase-root") as HTMLElement | null) ?? el : el))
        .filter((el) => !el.closest('[role="dialog"]') && !all.some((bar) => bar.contains(el)) && el.getClientRects().length > 0);
    };
    // Targets half under a bar at this scroll position, with the two ways out.
    // Targets on screen with only a sliver showing: a part axe counts as
    // uncovered (between the bars, or beyond the window's edge, which axe
    // counts too) that is more than nothing but under 24 px, or under the
    // target's own height when it is smaller (owner, 2026-12-19: each target
    // usable or out of sight). A row with 30 px showing is fine.
    const straddling = () => {
      const { topEdge, bottomEdge, all } = bars();
      const barTargets = all.flatMap((bar) => [...bar.querySelectorAll("a[href], button, [role=button], [tabindex]:not([tabindex='-1'])")]);
      const slivers: Element[] = [];
      for (const el of targets()) {
        const r = el.getBoundingClientRect();
        if (r.height < 1 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
        const enough = Math.min(24, r.height) - 0.5;
        const parts = [Math.min(r.bottom, 0) - r.top, Math.min(r.bottom, bottomEdge) - Math.max(r.top, topEdge), r.bottom - Math.max(r.top, window.innerHeight)];
        if (parts.some((part) => part > 0.5 && part < enough)) {
          slivers.push(el);
          continue;
        }
        // As axe measures it: only the bars' own links and buttons cover a
        // target, not their background, so a target behind a bar is "partly
        // covered" by them. The largest strip they leave must reach 24 px.
        const covers = barTargets.map((bar) => bar.getBoundingClientRect()).filter((b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
        if (!covers.length) continue;
        const cuts = [r.top, r.bottom, ...covers.flatMap((b) => [Math.max(r.top, b.top), Math.min(r.bottom, b.bottom)])].sort((a, b) => a - b);
        let free = 0;
        for (let i = 0; i < cuts.length - 1; i++) {
          const mid = (cuts[i] + cuts[i + 1]) / 2;
          if (!covers.some((b) => b.top <= mid && b.bottom >= mid)) free = Math.max(free, cuts[i + 1] - cuts[i]);
        }
        if (free < enough) slivers.push(el);
      }
      return slivers;
    };
    // The nearest position, up or down, 2 px at a time within one window.
    const start = window.scrollY;
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${(el.textContent ?? "").trim().slice(0, 20)}"`;
    const first = straddling();
    const { topEdge, bottomEdge } = bars();
    const seen = `at ${start}, bars ${Math.round(topEdge)}/${Math.round(bottomEdge)}, slivers: ${first.map(name).join(", ") || "none"}`;
    if (!first.length) return seen;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    for (let d = 2; d <= window.innerHeight; d += 2) {
      for (const y of [start - d, start + d]) {
        if (y < 0 || y > max) continue;
        window.scrollTo(0, y);
        if (!straddling().length) return `${seen}; clear at ${window.scrollY}`;
      }
    }
    window.scrollTo(0, start);
    return `${seen}; no position found`;
  });
  if (process.env.WALKTHROUGH_AXE_DETAIL === "1") console.log(`  scroll @ ${state}: ${scrolled}`);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // Next.js's own dev tools button (development only), not our page.
    .exclude("nextjs-portal")
    .analyze();
  // While working on a finding: axe's own words, in the terminal only, never
  // in a results file (they can hold what the page shows).
  if (process.env.WALKTHROUGH_AXE_DETAIL === "1") {
    for (const v of axe.violations) {
      for (const n of v.nodes) {
        const related = [...n.any, ...n.all, ...n.none].flatMap((check) => check.relatedNodes?.map((node) => node.html.slice(0, 160)) ?? []);
        console.log(`  axe ${v.id} @ ${state}: ${n.html.slice(0, 200)}\n    ${(n.failureSummary ?? "").replace(/\s+/g, " ")}\n    related: ${related.join(" || ")}\n    scrollY ${await page.evaluate(() => window.scrollY)}`);
      }
    }
  }
  const layout = await page.evaluate((min) => {
    const visible = (el: Element) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.visibility !== "hidden" && style.display !== "none" && rect.width > 1 && rect.height > 1;
    };
    const describe = (el: Element) => {
      const label = (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.getAttribute("name") || el.id || "").trim().replace(/\s+/g, " ");
      return `${el.tagName.toLowerCase()}${label ? ` "${label.slice(0, 40)}"` : ""}`;
    };
    // The box a person actually taps: MUI's visually hidden native inputs
    // (checkbox, radio) are measured by their visible control.
    const tapBox = (el: Element) => {
      const input = el as HTMLInputElement;
      if (el.tagName === "INPUT" && (input.type === "checkbox" || input.type === "radio")) {
        return (el.closest(".MuiButtonBase-root") ?? el.parentElement ?? el).getBoundingClientRect();
      }
      return el.getBoundingClientRect();
    };
    const interactive = [
      ...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [tabindex]:not([tabindex="-1"])'),
    ].filter((el) => !el.closest('[aria-hidden="true"]') && !el.hasAttribute("disabled"));
    const checked = interactive.filter((el) => {
      const input = el as HTMLInputElement;
      return visible(el) || (el.tagName === "INPUT" && (input.type === "checkbox" || input.type === "radio"));
    });
    const smallTargets = checked
      .map((el) => ({ el, rect: tapBox(el) }))
      .filter(({ rect }) => rect.width + 0.5 < min || rect.height + 0.5 < min)
      .map(({ el, rect }) => ({ what: describe(el), width: Math.round(rect.width), height: Math.round(rect.height) }));

    const amounts = [...document.querySelectorAll("[data-amount]")];
    const clippedAmounts = amounts
      .filter((el) => {
        const html = el as HTMLElement;
        const rect = html.getBoundingClientRect();
        return html.scrollWidth > html.clientWidth + 1 || rect.right > window.innerWidth + 0.5 || rect.left < -0.5 || getComputedStyle(html).textOverflow === "ellipsis";
      })
      .map(describe);

    const fabs = [...document.querySelectorAll(".MuiFab-root, [data-fab]")].filter(visible);
    const underFab: string[] = [];
    for (const fab of fabs) {
      const f = fab.getBoundingClientRect();
      for (const el of [...checked, ...amounts]) {
        if (fab.contains(el) || el.contains(fab)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top) underFab.push(describe(el));
      }
    }

    // The footer line must be in view and on top, at the top of the page
    // and after scrolling, also above the phone's bottom navigation.
    const noticeCovered: string[] = [];
    const behindBottomNav: string[] = [];
    const notice = document.querySelector("[data-testid=site-notice]");
    // A bar at the bottom on phones only; beside the page otherwise.
    const memberNav = document.querySelector("[data-member-nav]");
    const bottomNav = memberNav && memberNav.getBoundingClientRect().top > 0 ? memberNav : null;
    const probe = (where: string) => {
      if (!notice) return noticeCovered.push(`${where}: footer line missing`);
      const b = notice.getBoundingClientRect();
      if (b.height < 1 || b.top < -0.5 || b.bottom > window.innerHeight + 0.5) return noticeCovered.push(`${where}: footer line not in view`);
      const range = document.createRange();
      range.selectNodeContents(notice);
      const text = range.getBoundingClientRect();
      if (text.left < 0 || text.right > window.innerWidth) noticeCovered.push(`${where}: footer line cut off`);
      for (const x of [text.left + 2, text.left + text.width / 2, text.right - 2]) {
        const hit = document.elementFromPoint(x, b.top + b.height / 2);
        if (!hit || !notice.contains(hit)) noticeCovered.push(`${where}: covered by ${hit ? describe(hit) : "nothing"} at x=${Math.round(x)}`);
      }
    };
    const scrollY = window.scrollY;
    window.scrollTo(0, 0);
    probe("top");
    window.scrollTo(0, document.documentElement.scrollHeight);
    probe("scrolled");
    if (bottomNav && visible(bottomNav) && notice) {
      // Scrolled to the end, the last of the page ends above the footer
      // line, and the line above the navigation.
      const nav = bottomNav.getBoundingClientRect();
      const line = notice.getBoundingClientRect();
      if (line.bottom > nav.top + 0.5) behindBottomNav.push("footer line");
      for (const el of [...checked, ...amounts]) {
        if (bottomNav.contains(el) || el.closest('[role="dialog"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom > line.top + 0.5 && r.top < window.innerHeight) behindBottomNav.push(describe(el));
      }
    }
    window.scrollTo(0, scrollY);

    return {
      smallTargets,
      targetsChecked: checked.length,
      amountsChecked: amounts.length,
      clippedAmounts,
      fabsChecked: fabs.length,
      underFab,
      noticeCovered,
      behindBottomNav,
      horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    };
  }, MIN_TARGET_PX);
  // A phone widens its window when the page can't fit the screen, which
  // hides the overflow from scrollWidth: counted as the same overflow
  // (Phase 6B, found on a dispute heading at 320 px).
  const screenWidth = page.viewportSize()?.width;
  const windowWidth = await page.evaluate(() => window.innerWidth);
  if (screenWidth && windowWidth > screenWidth) layout.horizontalOverflowPx = Math.max(layout.horizontalOverflowPx, windowWidth - screenWidth);
  return {
    page: designName(page),
    state,
    safeguardProblems: await safeguardProblems(page),
    axeViolations: axe.violations.map((v) => ({ id: v.id, impact: v.impact ?? null, nodes: v.nodes.length, where: v.nodes.slice(0, 3).map((n) => scrub(n.target.join(" "))) })),
    ...layout,
  };
}

function designProblems(d: DesignResult) {
  const problems = [
    d.axeViolations.length && `axe: ${d.axeViolations.map((v) => `${v.id} (${v.nodes}: ${v.where.join(" | ")})`).join(", ")}`,
    d.smallTargets.length && `targets under ${MIN_TARGET_PX} px: ${d.smallTargets.map((t) => `${t.what} ${t.width}x${t.height}`).join(", ")}`,
    d.clippedAmounts.length && `clipped amounts: ${d.clippedAmounts.join(", ")}`,
    d.underFab.length && `under the FAB: ${d.underFab.join(", ")}`,
    d.noticeCovered.length && `footer line: ${d.noticeCovered.join(", ")}`,
    d.behindBottomNav.length && `behind the bottom navigation: ${d.behindBottomNav.join(", ")}`,
    d.safeguardProblems.length && `safeguards: ${d.safeguardProblems.join(", ")}`,
    d.horizontalOverflowPx > 0 && `page scrolls sideways by ${d.horizontalOverflowPx} px`,
  ].filter(Boolean);
  return problems.length ? `${d.page} (${d.state}): ${problems.join("; ")}` : null;
}

const designName = (page: Page) => withoutIds(new URL(page.url()).pathname);

function safePath(url: string) {
  try {
    return withoutIds(new URL(url).pathname);
  } catch {
    return url;
  }
}

function clean(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return scrub(text.replace(/\u001b\[[0-9;]*m/g, "")).replace(/\s+/g, " ").slice(0, 900);
}

// Keeps codes, keys, tokens and emails out of the results file.
export function scrub(text: string) {
  return text
    // Identity and account numbers, the ones this app accepts included.
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[number]")
    .replace(/\b\d{9,17}\b/g, "[number]")
    .replace(/\b\d{6}\b/g, "[code]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt]")
    // TOTP keys as shown (groups of four) and recovery codes.
    .replace(/\b(?:[A-Z2-7]{4} ){3,}[A-Z2-7]{1,4}\b/g, "[key]")
    .replace(/\b[A-Z2-9]{5}-[A-Z2-9]{5}\b/g, "[recovery code]")
    .replace(/\b\d{3} \d{3}\b/g, "[code]")
    .replace(/nonce-[A-Za-z0-9+/=]+/g, "nonce-[…]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[token]");
}
