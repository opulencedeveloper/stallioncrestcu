import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { BrowserContext, Page, TestInfo } from "@playwright/test";

// Shared by every phase walkthrough: a step recorder that writes the results
// file the report counts from, console and CSP capture, network throttling,
// and the design checks (architecture.md §10, design.md).
//
// The results file holds step names, timings, counts and short messages
// only: never cookies, tokens, codes, emails or session ids (the repo is
// public, owner answer Q8).

export const MIN_TARGET_PX = 48;

// Chrome DevTools' classic "Slow 3G" preset.
export const SLOW_3G = {
  name: "Slow 3G (Chrome DevTools preset: 2000 ms latency, 400 kbit/s down, 400 kbit/s up)",
  latency: 2000,
  downloadThroughput: (400 * 1000) / 8,
  uploadThroughput: (400 * 1000) / 8,
};

export interface DesignResult {
  page: string;
  axeViolations: { id: string; impact: string | null; nodes: number }[];
  smallTargets: { what: string; width: number; height: number }[];
  targetsChecked: number;
  amountsChecked: number;
  clippedAmounts: string[];
  fabsChecked: number;
  underFab: string[];
  bannerCovered: string[];
  horizontalOverflowPx: number;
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
  design: DesignResult | null;
  error: string | null;
}

interface Expected {
  path: string;
  status: number;
}

export class Walkthrough {
  readonly steps: StepResult[] = [];
  private consoleErrors: string[] = [];
  private httpErrors: { url: string; text: string }[] = [];
  private failed = false;
  private readonly startedAt = new Date().toISOString();

  constructor(
    private readonly page: Page,
    private readonly info: TestInfo,
    private readonly meta: Record<string, unknown>,
    plannedSteps: string[],
  ) {
    for (const name of plannedSteps) {
      this.steps.push({ name, status: "not run", startedAt: null, durationMs: null, consoleErrors: [], cspViolations: [], expectedHttpErrors: [], design: null, error: null });
    }
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = scrub(message.text());
      if (text.startsWith("Failed to load resource")) this.httpErrors.push({ url: message.location().url, text });
      else this.consoleErrors.push(text);
    });
    page.on("pageerror", (error) => this.consoleErrors.push(`pageerror: ${scrub(error.message)}`));
  }

  // Call once before the first navigation.
  static async installCspListener(context: BrowserContext) {
    await context.addInitScript(() => {
      const w = window as unknown as { __csp?: string[] };
      w.__csp = [];
      document.addEventListener("securitypolicyviolation", (event) => {
        w.__csp!.push(`${event.violatedDirective} ${event.blockedURI || "inline"}`);
      });
    });
  }

  // Runs one named step. A failed step stops the walkthrough; the rest stay
  // "not run" and count as failed in the report.
  async step(name: string, body: () => Promise<void>, options: { design?: boolean; expect?: Expected[] } = {}) {
    const result = this.steps.find((s) => s.name === name);
    if (!result) throw new Error(`Unplanned step: ${name}`);
    if (this.failed) return;
    result.startedAt = new Date().toISOString();
    const started = Date.now();
    this.consoleErrors = [];
    this.httpErrors = [];
    try {
      await body();
      await this.page.waitForLoadState("networkidle").catch(() => undefined);
      if (options.design) result.design = await designCheck(this.page);
      result.cspViolations = await readCsp(this.page);
      const unexpectedHttp: string[] = [];
      for (const error of this.httpErrors) {
        const pathname = safePath(error.url);
        const expected = options.expect?.some((e) => pathname === e.path && error.text.includes(`status of ${e.status}`));
        if (expected) result.expectedHttpErrors.push(`${pathname} ${error.text}`);
        else unexpectedHttp.push(`${pathname} ${error.text}`);
      }
      result.consoleErrors = [...this.consoleErrors, ...unexpectedHttp];
      const problems = [
        result.consoleErrors.length && `${result.consoleErrors.length} console errors`,
        result.cspViolations.length && `${result.cspViolations.length} CSP violations`,
        result.design && designProblems(result.design),
      ].filter(Boolean);
      if (problems.length) throw new Error(problems.join("; "));
      result.status = "passed";
    } catch (error) {
      result.status = "failed";
      result.error = scrub(error instanceof Error ? error.message : String(error)).slice(0, 500);
      this.failed = true;
    } finally {
      result.durationMs = Date.now() - started;
      this.write();
    }
    if (this.failed) throw new Error(`Step failed: ${name}: ${result.error}`);
  }

  write() {
    const file = process.env.WALKTHROUGH_RESULTS_FILE ?? path.join("test-results", "walkthrough", `${this.info.project.name}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const counts = {
      planned: this.steps.length,
      run: this.steps.filter((s) => s.status !== "not run").length,
      passed: this.steps.filter((s) => s.status === "passed").length,
      failed: this.steps.filter((s) => s.status === "failed").length,
      notRun: this.steps.filter((s) => s.status === "not run").length,
      consoleErrors: this.steps.reduce((n, s) => n + s.consoleErrors.length, 0),
      cspViolations: this.steps.reduce((n, s) => n + s.cspViolations.length, 0),
    };
    const body = { ...this.meta, project: this.info.project.name, startedAt: this.startedAt, endedAt: new Date().toISOString(), counts, steps: this.steps };
    fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  }
}

export async function throttle(page: Page, profile: typeof SLOW_3G | null) {
  if (!profile) return;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: profile.latency,
    downloadThroughput: profile.downloadThroughput,
    uploadThroughput: profile.uploadThroughput,
  });
}

async function readCsp(page: Page) {
  const list = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
  // Reset per step; the listener survives client-side navigation only.
  await page.evaluate(() => ((window as unknown as { __csp?: string[] }).__csp = []));
  return list;
}

export async function designCheck(page: Page): Promise<DesignResult> {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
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

    // The demo banner must be on top wherever it is drawn, at the top of
    // the page and after scrolling.
    const bannerCovered: string[] = [];
    const banner = document.querySelector("[data-testid=demo-banner]");
    const probe = (where: string) => {
      if (!banner) return bannerCovered.push(`${where}: banner missing`);
      const b = banner.getBoundingClientRect();
      if (b.top < -0.5 || b.height < 1) return bannerCovered.push(`${where}: banner not in view`);
      for (const x of [b.left + 4, b.left + b.width / 2, b.right - 4]) {
        const hit = document.elementFromPoint(x, b.top + b.height / 2);
        if (!hit || !banner.contains(hit)) bannerCovered.push(`${where}: covered by ${hit ? describe(hit) : "nothing"} at x=${Math.round(x)}`);
      }
    };
    const scrollY = window.scrollY;
    window.scrollTo(0, 0);
    probe("top");
    window.scrollTo(0, document.documentElement.scrollHeight);
    probe("scrolled");
    window.scrollTo(0, scrollY);

    return {
      smallTargets,
      targetsChecked: checked.length,
      amountsChecked: amounts.length,
      clippedAmounts,
      fabsChecked: fabs.length,
      underFab,
      bannerCovered,
      horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    };
  }, MIN_TARGET_PX);
  return {
    page: new URL(page.url()).pathname,
    axeViolations: axe.violations.map((v) => ({ id: v.id, impact: v.impact ?? null, nodes: v.nodes.length })),
    ...layout,
  };
}

function designProblems(d: DesignResult) {
  const problems = [
    d.axeViolations.length && `axe: ${d.axeViolations.map((v) => `${v.id} (${v.nodes})`).join(", ")}`,
    d.smallTargets.length && `targets under ${MIN_TARGET_PX} px: ${d.smallTargets.map((t) => `${t.what} ${t.width}x${t.height}`).join(", ")}`,
    d.clippedAmounts.length && `clipped amounts: ${d.clippedAmounts.join(", ")}`,
    d.underFab.length && `under the FAB: ${d.underFab.join(", ")}`,
    d.bannerCovered.length && `banner: ${d.bannerCovered.join(", ")}`,
    d.horizontalOverflowPx > 0 && `page scrolls sideways by ${d.horizontalOverflowPx} px`,
  ].filter(Boolean);
  return problems.length ? problems.join("; ") : null;
}

function safePath(url: string) {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

// Keeps codes, tokens and emails out of the results file.
function scrub(text: string) {
  return text
    .replace(/\b\d{6}\b/g, "[code]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt]")
    .replace(/nonce-[A-Za-z0-9+/=]+/g, "nonce-[…]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[token]");
}
