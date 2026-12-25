import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import http from "node:http";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { BRAND } from "@/constants/brand";
import { StaffRole } from "@/lib/server/staff/enum";
import type { WalkthroughHistory } from "../support/walkthrough-history";
import { cookieNames, expectAuthLayout, expectHome, expectRealPage, fillSignUp, pressContinue, focusStop, pathOf, PASSWORD, ready, signOut, submitCode, submitSignIn, submitSignUp, visit, type FocusStop, type Person } from "./actions";
import { openAccount } from "./account-actions";
import { codeSentTo } from "./mailbox";
import { Authenticator, confirmSetup, enterCode, expectStaffHome, recoveryCodes, requestReset, startTwoFactor, submitStaffSignIn } from "./security-actions";
import { REGULATOR_TERMS, settle, showBands, Walkthrough } from "./support";
import { siteNotice } from "@/resources/layout";

// Phase 7A browser walkthrough (PROJECT_SPEC.md, design.md §13, architecture.md
// D82 to D91): the public site and the sign-in pages in their new look, the
// four public pages, motion and reduced motion, the trailing-slash redirect
// and the "Manager" label. Runs last, on the clock 6B left; the money it
// looks at is Robin's, from the walkthrough history.

const S = {
  everyPage: "Every public page: the footer line in view and uncovered at the top, middle and end; no \"demo\", no regulator terms, no other brand's name, no 9-digit number; noindex in the page and the header; the title and description",
  links: "Every page link from every public page opens its page with aria-current on it, and Back returns",
  menu: "Phone: the menu button opens the drawer, every link works, focus stays in it, Escape closes it and focus returns; desktop: no menu button, every link in the header",
  footer: "Every public footer link works; no public link leads to a page that doesn't exist; no staff link anywhere public",
  rates: "Accounts and rates shows the same Interest rate and APY as a member's savings and the certificate terms, the same certificate terms, and the $5.00 fee with its $500.00 waiver",
  help: "Help: every question opens and closes by mouse and by keyboard; headings in order; no contact form or phone number, and no email address but the footer's support one",
  landing: "Landing: Open an account opens sign-up, Sign in opens sign-in; every button a pill of at least 48 px; the mockup can't be focused and has its text alternative; the hero and the mockup move once and rest, each band rises once, by transform and opacity only",
  auth: "Auth pages in the new look, sign-up to member home and two-factor through them: brand panel, labels above 56 px fields, show and hide password, errors announced once and focused (the first wrong field, or the refused answer's message), the code step's error focused",
  keyboard: "Keyboard only through the landing page and each new page: every stop shows its focus ring, in order, none hidden behind the header or the footer line",
  narrow: "320 px wide, and at 200% text size: every public and auth page with no sideways scroll, the headline whole, the rates readable, nothing clipped",
  reduced: "With reduced motion nothing animates, and without JavaScript nothing is hidden",
  slash: "A page of each kind with a trailing slash gets one redirect with CSP and X-Robots-Tag, to the same path without it; //evil.example/ and its other forms stay on our origin",
  manager: "A Manager signs in: Manager in the staff chip, home and audit log; the stored role's name on no staff page; a member's statement as staff see it; keyboard through the hold form from Skip to main content and back, nothing under the staff bar",
  signedOut: "After sign-out the public pages show nothing of the member, and the header shows Sign in and Open an account",
} as const;

const NOTICE = "Tavren Holt";
const NAV = [
  { label: "Accounts and rates", href: "/accounts-and-rates" },
  { label: "Features", href: "/features" },
  { label: "Security", href: "/security-center" },
  { label: "Help", href: "/help" },
];
const PUBLIC = ["/", ...NAV.map(({ href }) => href)];
const AUTH = ["/sign-in", "/sign-up", "/verify-email", "/forgot-password", "/reset-password", "/staff/sign-in"];
// The design reference's brand and copy (design.md §13.2, R13 and R14).
const OTHER_BRAND = /revolut|aeonik|banking & beyond|70\+ million/i;
const STORED_ROLE = /compliance[\s_-]*admin/i;
const STAFF_MFA_API = "/api/v1/staff/auth/mfa";
const api = (route: string, status: number) => ({ path: `/api/v1${route}`, status });

interface Moved {
  kind: string;
  name: string;
  ms: number;
}

test("phase 7a walkthrough", async ({ browser }, info) => {
  test.setTimeout(45 * 60_000);
  const viewport = info.project.use.viewport!;
  const isPhone = viewport.width < 840;
  const run = `${info.project.name}.${Date.now()}`;
  const history = JSON.parse(process.env.WALKTHROUGH_HISTORY!) as WalkthroughHistory;
  let lastAddress = 120;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "7A", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));

  const nova: Person = { firstName: "Nova", lastName: "Sevena", email: `nova.${run}@example.com` };
  const [mara, theo] = [
    { role: StaffRole.ComplianceAdmin, name: "Mara Sevena" },
    { role: StaffRole.Teller, name: "Theo Sevena" },
  ].map((each) => ({ ...each, email: `${each.name.split(" ")[0].toLowerCase()}.${run}@example.com`, password: randomUUID() }));
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify([mara, theo]) } });

  // ── Helpers ──────────────────────────────────────────────────────────
  const menuButton = (page: Page) => page.getByRole("button", { name: "Open menu" });
  const drawer = (page: Page) => page.getByRole("navigation", { name: "Menu" });
  // Where the page links are at this size: the header, or the opened drawer.
  const pageLinks = async (page: Page) => {
    if (!isPhone) return page.getByRole("banner").getByRole("navigation", { name: "Main" });
    if (!(await drawer(page).isVisible())) await menuButton(page).click();
    await expect(drawer(page)).toBeVisible();
    return drawer(page);
  };
  const closeMenu = async (page: Page) => {
    if (!isPhone) return;
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toBeHidden();
  };
  // Every animation over, as Walkthrough.design waits for it.
  const still = async (page: Page) => {
    await showBands(page);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))).then(() => undefined));
  };
  // Notes everything that moves from here on, with how long it takes: CSS
  // animations and transitions, and the ones a script starts.
  const watchMotion = (page: Page) =>
    page.addInitScript(() => {
      const moved: Moved[] = [];
      Object.assign(window, { moved });
      const longest = (target: EventTarget | null) =>
        Math.max(0, ...((target as Element | null)?.getAnimations?.({ subtree: false }) ?? []).map((a) => Number(a.effect?.getComputedTiming().duration) || 0));
      document.addEventListener("animationstart", (event) => void moved.push({ kind: "animation", name: event.animationName, ms: longest(event.target) }), true);
      document.addEventListener("transitionrun", (event) => void moved.push({ kind: "transition", name: event.propertyName, ms: longest(event.target) }), true);
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        moved.push({ kind: "script", name: JSON.stringify(frames), ms: typeof options === "number" ? options : Number(options?.duration ?? 0) });
        return animate.call(this, frames, options);
      };
    });
  const movedOn = (page: Page) => page.evaluate(() => [...(window as unknown as { moved: Moved[] }).moved]);
  const forget = (page: Page) => page.evaluate(() => void ((window as unknown as { moved: Moved[] }).moved.length = 0));
  // The headline's own lines, whole and inside the window.
  const headlineProblems = (page: Page) =>
    page.locator("h1").evaluate((h1) => {
      const range = document.createRange();
      range.selectNodeContents(h1);
      const lines = [...range.getClientRects()];
      return [
        lines.some((r) => r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5) && "wider than the window",
        h1.scrollWidth > h1.clientWidth + 1 && "wider than its box",
        lines.length === 0 && "no text",
      ].filter(Boolean);
    });
  const sideways = (page: Page) => page.evaluate((width) => Math.max(document.documentElement.scrollWidth, window.innerWidth) - width, page.viewportSize()!.width);

  // The new look of a sign-in page's form (design.md §8, §13.5).
  const expectAuthLook = async (page: Page) => {
    await expectAuthLayout(page, viewport);
    if (viewport.width >= 1200) {
      const panel = page.locator('aside[aria-label="Tavren Holt"]');
      await expect(panel).toHaveCSS("background-color", "rgb(0, 0, 0)");
      await expect(panel.getByRole("listitem")).toHaveCount(3);
      expect(await page.locator("main").evaluate((el) => {
        for (let at: Element | null = el; at; at = at.parentElement) {
          const color = getComputedStyle(at).backgroundColor;
          if (color !== "rgba(0, 0, 0, 0)") return color;
        }
        return "none";
      })).toBe("rgb(255, 255, 255)");
    }
    const found = await page.locator("main form").evaluate((form) => {
      const problems: string[] = [];
      const fields = [...form.querySelectorAll<HTMLElement>(".MuiOutlinedInput-root")];
      for (const field of fields) {
        const box = field.getBoundingClientRect();
        const name = field.querySelector("input, select, textarea")?.id ?? "?";
        if (Math.abs(box.height - 56) > 1) problems.push(`${name}: ${box.height} px high`);
        if (getComputedStyle(field).borderTopLeftRadius !== "12px") problems.push(`${name}: corners ${getComputedStyle(field).borderTopLeftRadius}`);
        const label = field.closest(".MuiFormControl-root")?.querySelector("label") ?? form.querySelector(`#${name.replace(/-\d$/, "")}-label`);
        if (!label) problems.push(`${name}: no label`);
        else if (label.getBoundingClientRect().bottom > box.top + 0.5) problems.push(`${name}: label not above`);
      }
      const submit = form.querySelector<HTMLElement>("button[type=submit]");
      if (submit) {
        const box = submit.getBoundingClientRect();
        if (box.height < 48 || parseFloat(getComputedStyle(submit).borderTopLeftRadius) < box.height / 2) problems.push("the main button is not a pill");
        // With Back beside it (sign-up from its second step, from 600 px),
        // the two fill the width together, and it is the wider one.
        const row = [...submit.parentElement!.querySelectorAll<HTMLElement>(":scope > button")].map((el) => el.getBoundingClientRect()).filter((each) => Math.abs(each.top - box.top) < 1);
        const width = Math.max(...row.map((each) => each.right)) - Math.min(...row.map((each) => each.left));
        if (width < form.getBoundingClientRect().width - 1 || row.some((each) => each.width > box.width)) problems.push("the main button is not full width");
      }
      return { fields: fields.length, problems };
    });
    expect(found.problems, pathOf(page)).toEqual([]);
    return found.fields;
  };
  // The refused answer's message has the focus, and is announced once: by the
  // focus, so it is no live region as well.
  const expectErrorFocused = async (message: Locator, text?: string) => {
    await expect(message).toBeFocused();
    if (text) await expect(message).toHaveText(text);
    await expect(message).toHaveAttribute("tabindex", "-1");
    expect(await message.evaluate((el) => el.closest("[aria-live], [role=alert], [role=status]") === null && el.querySelector("[aria-live], [role=alert], [role=status]") === null)).toBe(true);
    await expect(message).toHaveAccessibleName(await message.innerText());
  };
  const showsAndHides = async (page: Page, field: Locator) => {
    await field.fill("peek at this");
    await expect(field).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(field).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(field).toHaveAttribute("type", "password");
    await field.fill("");
  };

  // ── Public pages ─────────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.everyPage, async () => {
      const titles = new Set<string>();
      for (const path of PUBLIC) {
        const response = (await visit(page, path))!;
        expect(response.status(), path).toBe(200);
        expect(response.headers()["x-robots-tag"], path).toContain("noindex");
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
        const title = await page.title();
        expect(title, path).toMatch(/Tavren Holt/);
        titles.add(title);
        const description = (await page.locator('meta[name="description"]').getAttribute("content"))!;
        expect(description.startsWith(NOTICE), path).toBe(true);
        expect(description.length, path).toBeGreaterThan(NOTICE.length + 10);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await w.design(page);
        await still(page);
        // The middle of the page too: design() looks at the top and the end.
        for (const part of [0, 0.5, 1]) {
          const on = await page.evaluate((at) => {
            window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * at, behavior: "instant" });
            const line = document.querySelector("[data-testid=site-notice]")!;
            const box = line.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return box.top >= 0 && box.bottom <= window.innerHeight + 0.5 && Boolean(hit && line.contains(hit));
          }, part);
          expect(on, `${path} at ${part}`).toBe(true);
        }
        const source = await page.content();
        const shown = await page.locator("body").innerText();
        expect(OTHER_BRAND.exec(source)?.[0], path).toBeUndefined();
        expect(REGULATOR_TERMS.exec(shown)?.[0], path).toBeUndefined();
        expect(/demo/i.test(shown.split(siteNotice).join(" ")), path).toBe(false);
        // No routing number of any kind, so no real one.
        expect(/\b\d{9}\b/.test(shown), path).toBe(false);
      }
      expect(titles.size).toBe(PUBLIC.length);
    });

    await w.step(S.links, async () => {
      for (const path of PUBLIC) {
        await visit(page, path);
        for (const { label, href } of NAV) {
          await (await pageLinks(page)).getByRole("link", { name: label, exact: true }).click();
          await expectRealPage(page, href);
          await expect(drawer(page)).toBeHidden();
          await ready(page);
          const current = (await pageLinks(page)).locator("[aria-current=page]");
          await expect(current).toHaveCount(1);
          await expect(current).toHaveText(label);
          await closeMenu(page);
          if (href === path) continue;
          await page.goBack();
          await expect.poll(() => pathOf(page)).toBe(path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        }
      }
    });

    await w.step(S.menu, async () => {
      for (const path of PUBLIC) {
        await visit(page, path);
        if (!isPhone) {
          await expect(menuButton(page)).toBeHidden();
          await expect(page.getByRole("banner").getByRole("link")).toHaveText(["Tavren Holt", ...NAV.map(({ label }) => label), "Sign in", "Open an account"]);
          continue;
        }
        await menuButton(page).focus();
        await page.keyboard.press("Enter");
        await expect(drawer(page)).toBeVisible();
        const menu = page.locator("#public-menu");
        await expect(menu.getByRole("link")).toHaveText([...NAV.map(({ label }) => label), "Sign in", "Open an account"]);
        await still(page);
        // Round the drawer more than once, forwards and back: never out.
        for (const key of [...Array<string>(10).fill("Tab"), ...Array<string>(10).fill("Shift+Tab")]) {
          await page.keyboard.press(key);
          expect(await menu.evaluate((el) => el.contains(document.activeElement)), `${path}: ${key}`).toBe(true);
        }
        // Its last link is clear of the footer line.
        const last = (await menu.getByRole("link").last().boundingBox())!;
        const line = (await page.getByTestId("site-notice").boundingBox())!;
        expect(last.y + last.height).toBeLessThanOrEqual(line.y);
        await page.keyboard.press("Escape");
        await expect(drawer(page)).toBeHidden();
        await expect(menuButton(page)).toBeFocused();
      }
      if (!isPhone) return;
      for (const { label, href } of [...NAV, { label: "Sign in", href: "/sign-in" }, { label: "Open an account", href: "/sign-up" }]) {
        await visit(page, "/");
        await menuButton(page).click();
        await page.locator("#public-menu").getByRole("link", { name: label, exact: true }).click();
        await expectRealPage(page, href);
      }
    });

    await w.step(S.footer, async () => {
      const everywhere = new Set<string>();
      for (const path of [...PUBLIC, ...AUTH.filter((each) => !each.startsWith("/staff"))]) {
        await visit(page, path);
        // The public footer is on the landing pages only (owner, 2026-12-25).
        if (PUBLIC.includes(path)) await expect(page.getByRole("contentinfo").getByRole("link")).toHaveText([BRAND.SUPPORT_EMAIL, "Home", ...NAV.map(({ label }) => label), "Sign in", "Open an account"]);
        else await expect(page.locator("footer")).toHaveCount(0);
        for (const href of await page.locator("a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href")!))) everywhere.add(href);
      }
      expect([...everywhere].filter((href) => /staff/i.test(href) || (!/^[/#]/.test(href) && href !== `mailto:${BRAND.SUPPORT_EMAIL}`) || href.startsWith("//"))).toEqual([]);
      for (const href of everywhere) if (href.startsWith("/")) expect((await page.request.get(href, { maxRedirects: 0 })).status(), href).toBe(200);
      for (const href of ["/", ...NAV.map((each) => each.href), "/sign-in", "/sign-up"]) {
        await visit(page, "/features");
        await page.getByRole("contentinfo").locator(`a[href="${href}"]`).click();
        await expectRealPage(page, href);
      }
    });

    await w.step(S.help, async () => {
      await visit(page, "/help");
      const questions = page.locator("main details");
      const count = await questions.count();
      expect(count).toBeGreaterThanOrEqual(10);
      const isOpen = (at: Locator) => at.evaluate((el: HTMLDetailsElement) => el.open);
      for (let i = 0; i < count; i++) {
        const question = questions.nth(i);
        const summary = question.locator("summary");
        const answer = question.locator("p");
        await expect(answer).toBeHidden();
        for (const open of [() => summary.click(), () => summary.press("Enter")]) {
          await open();
          await expect.poll(() => isOpen(question)).toBe(true);
          await expect(answer).toBeVisible();
          expect((await answer.innerText()).length).toBeGreaterThan(20);
          await still(page);
          await (open.toString().includes("click") ? summary.click() : summary.press("Space"));
          await expect.poll(() => isOpen(question)).toBe(false);
          await expect(answer).toBeHidden();
        }
      }
      for (let i = 0; i < count; i++) await questions.nth(i).locator("summary").click();
      await expect(page.locator("main details[open]")).toHaveCount(count);
      await w.design(page, "questions open");
      // The footer's support email is the only address (owner, 2026-12-25).
      const shown = (await page.locator("body").innerText()).split(BRAND.SUPPORT_EMAIL).join(" ");
      expect(/[\w.+-]+@[\w-]+\.\w+/.test(shown)).toBe(false);
      expect(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}|1-8\d\d/.test(shown)).toBe(false);
      await expect(page.locator('form, input, textarea, a[href^="tel:"]')).toHaveCount(0);
      await expect(page.locator('a[href^="mailto:"]')).toHaveAttribute("href", `mailto:${BRAND.SUPPORT_EMAIL}`);
      await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);
      // On every public page: one h1 first, and no level skipped.
      for (const path of PUBLIC) {
        await visit(page, path);
        const levels = await page.locator("h1, h2, h3, h4, h5, h6").filter({ visible: true }).evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
        expect(levels.filter((level) => level === 1), path).toHaveLength(1);
        expect(levels[0], path).toBe(1);
        expect(levels.filter((level, i) => i > 0 && level > levels[i - 1] + 1), path).toEqual([]);
      }
    });
  });

  // ── The landing page and motion ──────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await watchMotion(page);

    await w.step(S.landing, async () => {
      await page.addInitScript(() => {
        const shifts: number[] = [];
        Object.assign(window, { shifts });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!entry.hadRecentInput) shifts.push(entry.value);
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto("/");
      // What moves on load: transform and opacity only, nothing endless, and
      // nothing that goes on by itself for more than 5 seconds.
      const running = await page.evaluate(() =>
        document.getAnimations().map((a) => {
          const effect = a.effect as KeyframeEffect;
          const timing = effect.getComputedTiming();
          return {
            properties: [...new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)))].filter((key) => !["offset", "easing", "composite", "computedOffset"].includes(key)),
            activeMs: Number(timing.activeDuration),
            inMockup: Boolean(effect.target?.closest("[data-mockup]")),
            inFooterLine: Boolean(effect.target?.closest("[data-testid=site-notice]")),
          };
        }),
      );
      expect(running.filter(({ inMockup }) => inMockup).length, "mockup animations").toBe(3);
      expect(running.filter(({ inMockup }) => !inMockup).length, "hero animations").toBeGreaterThanOrEqual(4);
      expect(running.filter(({ properties, activeMs, inFooterLine }) => inFooterLine || !(activeMs <= 5_000) || properties.some((name) => !["opacity", "transform"].includes(name)))).toEqual([]);
      await ready(page);
      // Each Tavren Holt the window waits, rises the first time it is
      // reached, and never again.
      const waiting = await page.locator("[data-reveal=pending]").count();
      expect(waiting).toBeGreaterThanOrEqual(3);
      await still(page);
      await expect(page.locator("[data-reveal=pending]")).toHaveCount(0);
      const rose = (await movedOn(page)).filter(({ kind, ms }) => kind === "transition" && ms === 500);
      expect([...new Set(rose.map(({ name }) => name))].sort()).toEqual(["opacity", "transform"]);
      expect(rose.length).toBe(waiting * 2);
      // Nothing left moving, and nothing starts by itself or when scrolled past again.
      await forget(page);
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(1_000);
      expect(await movedOn(page)).toEqual([]);
      expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
      expect(await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0))).toBe(0);

      const mockup = page.getByRole("img", { name: "A phone showing the Tavren Holt app: a checking balance, a savings balance and recent activity" });
      await expect(mockup).toBeVisible();
      expect(
        await mockup.evaluate((el) => {
          const inside = [...el.querySelectorAll<HTMLElement>("*")];
          for (const each of [el as HTMLElement, ...inside]) {
            each.focus();
            if (document.activeElement === each) return "takes focus";
          }
          if (el.querySelector("a, button, input, [tabindex]")) return "has a control";
          return el.firstElementChild?.hasAttribute("inert") ? "inert" : "not inert";
        }),
      ).toBe("inert");
      // Masked numbers only, no Member number or routing number.
      const drawn = await mockup.innerText();
      expect(drawn).toMatch(/Checking ••••\d{4}/);
      expect(/\b[A-Z2-9]{4}-[A-Z2-9]{4}\b|\d{5,}/.test(drawn)).toBe(false);

      const pills = await page.locator("main a, main button").evaluateAll((els) =>
        els.map((el) => ({ what: (el as HTMLElement).innerText, height: el.getBoundingClientRect().height, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) })),
      );
      // Eight pills, and the support email as a plain text link (48 px tall).
      expect(pills).toHaveLength(9);
      expect(pills.filter(({ what }) => what === BRAND.SUPPORT_EMAIL).map(({ height }) => height >= 48)).toEqual([true]);
      expect(pills.filter(({ what }) => what !== BRAND.SUPPORT_EMAIL).filter(({ height, radius }) => height < 48 || radius < height / 2)).toEqual([]);
      for (const [name, href, title] of [["Open an account", "/sign-up", "Open a membership"], ["Sign in", "/sign-in", "Sign in"]]) {
        for (const place of ["first", "last"] as const) {
          await visit(page, "/");
          await page.locator("main").getByRole("link", { name, exact: true })[place]().click();
          await expectRealPage(page, href);
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
        }
      }
    });

    await w.step(S.reduced, async () => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      // Under a hundredth of a millisecond is the app's "at once".
      const slow = async () => (await movedOn(page)).filter(({ ms }) => ms > 1);
      for (const path of PUBLIC) {
        await visit(page, path);
        await expect(page.locator("[data-reveal]")).toHaveCount(0);
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
            window.scrollTo({ top: y, behavior: "instant" });
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          }
        });
        const pill = page.locator("main a").last();
        await pill.scrollIntoViewIfNeeded();
        await pill.hover();
        await page.mouse.down();
        await page.mouse.move(1, 200);
        await page.mouse.up();
        if (path === "/help") {
          const question = page.locator("main details").first();
          for (const open of [true, false]) {
            await question.locator("summary").click();
            await expect.poll(() => question.evaluate((el: HTMLDetailsElement) => el.open)).toBe(open);
          }
        }
        if (isPhone) {
          await menuButton(page).click();
          await expect(drawer(page)).toBeVisible();
          await closeMenu(page);
        }
        expect(await slow(), path).toEqual([]);
      }
      // The sign-in forms are still in either case: only MUI's 10 ms autofill
      // marker, which moves nothing.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      for (const path of ["/sign-in", "/sign-up"]) {
        await visit(page, path);
        await page.locator("form input").first().click();
        await page.keyboard.type("a");
        await page.keyboard.press("Tab");
        const moved = (await movedOn(page)).filter(({ kind, name, ms }) => ms > 10 && (kind !== "transition" || ["transform", "opacity", "top", "left", "max-width"].includes(name)));
        expect(moved, path).toEqual([]);
      }
      // As served, before or without any script: nothing is hidden.
      const plain = await w.openTab(await w.openBrowser(nextAddress(), { javaScriptEnabled: false }));
      for (const path of PUBLIC) {
        await plain.goto(path);
        await settle(plain);
        await expect(plain.locator("[data-reveal]")).toHaveCount(0);
        await plain.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)).then(() => undefined));
        const hidden = await plain.locator("main h1, main h2, main h3, main summary, main a, [data-band]").evaluateAll((els) =>
          els.filter((el) => !el.closest("[inert]") && getComputedStyle(el).display !== "none" && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })).filter((el) => !el.closest("[role=img], .MuiTable-root") && el.getClientRects().length > 0).map((el) => el.textContent),
        );
        expect(hidden, path).toEqual([]);
      }
      await plain.goto("/help");
      await plain.locator("summary").first().click();
      await expect(plain.locator("details p").first()).toBeVisible();
    });
  });

  // ── Keyboard ─────────────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.keyboard, async () => {
      const problems: string[] = [];
      for (const path of PUBLIC) {
        await visit(page, path);
        // Every control a person can reach, in the page's own order.
        const expected = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("a[href], button, summary, input")]
            .filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
            .map((el) => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.innerText || el.id).trim().replace(/\s+/g, " ").slice(0, 40)}"`),
        );
        const stops: FocusStop[] = [];
        for (let i = 0; i < expected.length; i++) {
          await page.keyboard.press("Tab");
          stops.push((await focusStop(page))!);
        }
        expect(stops.map((stop) => stop?.what), path).toEqual(expected);
        for (let i = 1; i < expected.length; i++) {
          await page.keyboard.press("Shift+Tab");
          stops.push((await focusStop(page))!);
        }
        problems.push(...stops.filter(({ problem }) => problem).map(({ what, problem }) => `${path} ${what}: ${problem}`));
      }
      expect(problems).toEqual([]);
    });
  });

  // ── Rates, compared with what a member sees ──────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.rates, async () => {
      await visit(page, "/accounts-and-rates");
      const rowOf = async (account: string) =>
        isPhone
          ? page.getByRole("list", { name: "Rates for Tavren Holt accounts" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: account }) }).locator("dd").allInnerTexts()
          : page.getByRole("table", { name: "Rates for Tavren Holt accounts" }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: account }) }).getByRole("cell").allInnerTexts();
      const [checking, savings, certificate] = [await rowOf("Checking"), await rowOf("Savings"), await rowOf("Share certificate")];
      expect(checking[2]).toBe("$5.00, waived at an average daily balance of $500.00");
      const about = async (id: string) => page.locator(`#${id}`).innerText();
      const [checkingText, savingsText, certificateText] = [await about("checking"), await about("savings"), await about("certificate")];
      expect(checkingText).toContain("Monthly service fee: $5.00.");
      expect(checkingText).toContain("average daily balance is $500.00 or more");
      expect(savingsText).toContain(`Interest rate ${savings[0]}, annual percentage yield (APY) ${savings[1]}.`);
      await expect(page.locator("main")).not.toContainText("APR");

      const robin = { ...history.robin };
      await visit(page, "/sign-in");
      expect((await submitSignIn(page, robin.email, robin.password)).status()).toBe(200);
      await expectHome(page, robin);
      await openAccount(page, "savings");
      expect([await page.getByTestId("interest-rate").innerText(), await page.getByTestId("interest-apy").innerText()]).toEqual(savings.slice(0, 2));
      await visit(page, "/accounts/certificates/terms");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Certificate terms");
      const terms = page.locator("main");
      await expect(terms).toContainText(`${certificate[0]}, fixed for the term. Annual percentage yield (APY) ${certificate[1]}.`);
      const text = await terms.innerText();
      const [, min, max, open] = /From (\$[\d,.]+) to (\$[\d,.]+), .* Up to (\d+) open certificates/.exec(text)!;
      const [, penalty] = /(\d+) days of interest on the amount/.exec(text)!;
      const [, grace] = /you have (\d+) days to close it/.exec(text)!;
      const [, months] = /same day number (\d+) months later/.exec(text)!;
      expect(certificate[3]).toBe(`${months} months`);
      expect(certificateText).toContain(`Open one with ${min} up to ${max}, from checking or savings. Up to ${open} open at once.`);
      expect(certificateText).toContain(`grace period of ${grace} days`);
      expect(certificateText).toContain(`Closing early costs ${penalty} days of interest`);
      await signOut(page);
    });
  });

  // ── Auth pages ───────────────────────────────────────────────────────
  let novaKey: Authenticator | undefined;
  let novaNumber = "";
  const staffApps = new Map<string, Authenticator>();
  const setUpStaff = async (page: Page, who: typeof mara, role: string) => {
    await page.getByRole("button", { name: "Show the QR code" }).click();
    await expect(page.getByTestId("mfa-qr")).toBeVisible();
    const app = new Authenticator(await page.getByTestId("mfa-key").innerText());
    staffApps.set(who.email, app);
    await confirmSetup(page, await app.next(page));
    await recoveryCodes(page);
    await page.getByRole("button", { name: "Continue to staff home" }).click();
    await expectStaffHome(page, who.name, role);
    await ready(page);
  };

  await w.group([], async () => {
    const page = await newTab();
    const staffPage = await newTab();
    await w.step(
      S.auth,
      async () => {
        // Sign-up, its errors, the code, member home.
        await visit(page, "/sign-up");
        expect(await expectAuthLook(page)).toBeGreaterThanOrEqual(4);
        await pressContinue(page);
        // The first field with an error has the focus.
        const first = page.locator("#sign-up-firstName");
        await expect(first).toBeFocused();
        await expect(first).toHaveAttribute("aria-invalid", "true");
        await expect(first).toHaveAccessibleDescription("First name is required");
        expect(await expectAuthLook(page)).toBeGreaterThanOrEqual(4);
        await fillSignUp(page, nova);
        // Back from the review, the password step is as it was.
        await page.getByRole("button", { name: "Edit password" }).click();
        await showsAndHides(page, page.locator("#sign-up-password"));
        expect(await expectAuthLook(page)).toBe(1);
        await page.locator("#sign-up-password").fill(PASSWORD);
        await pressContinue(page);
        await submitSignUp(page, nova);
        await ready(page);
        expect(await expectAuthLook(page)).toBe(1);
        await submitCode(page, await codeSentTo(nova.email, "verification_code"));
        await expectHome(page, nova);
        novaNumber = await page.getByTestId("member-number").innerText();
        // Two-factor on, so sign-in has its code step.
        await visit(page, "/security");
        const app = (novaKey = new Authenticator(await startTwoFactor(page, PASSWORD)));
        await confirmSetup(page, await app.next(page));
        await recoveryCodes(page);
        await page.getByRole("button", { name: "I saved these codes" }).click();
        await expect(page.getByTestId("mfa-status")).toHaveText("On");
        await signOut(page);

        expect(await expectAuthLook(page)).toBe(2);
        await showsAndHides(page, page.locator("#sign-in-password"));
        expect((await submitSignIn(page, nova.email, "not the right password")).status()).toBe(401);
        await expectErrorFocused(page.getByTestId("sign-in-error"), "Email or password is incorrect.");
        expect((await submitSignIn(page, nova.email, PASSWORD)).status()).toBe(200);
        await expect(page).toHaveURL(/\/mfa(\?|$)/);
        await ready(page);
        expect(await expectAuthLook(page)).toBe(6);
        expect((await enterCode(page, app.wrong())).status()).toBe(400);
        await expect(page.locator("main").getByRole("alert")).toContainText("That code didn't work.");
        await expect(page.locator("#mfa-code-1")).toBeFocused();
        expect((await enterCode(page, await app.next(page))).status()).toBe(200);
        await expectHome(page, nova);
        await signOut(page);

        await visit(page, "/forgot-password");
        expect(await expectAuthLook(page)).toBe(1);
        await page.getByRole("button", { name: "Send a code" }).click();
        await expect(page.locator("#forgot-email")).toBeFocused();
        await requestReset(page, nova.email);
        await page.locator("main").getByRole("link", { name: "Enter the code" }).click();
        await expect(page).toHaveURL(/\/reset-password$/);
        await ready(page);
        expect(await expectAuthLook(page)).toBe(2);
        await showsAndHides(page, page.locator('main input[autocomplete="new-password"]'));
        await page.getByRole("button", { name: "Change password" }).click();
        await expect(page.locator("#reset-code")).toBeFocused();
        await page.locator("#reset-code").fill("000000");
        await page.locator("#reset-password").fill("another harbor lantern 7");
        await page.getByRole("button", { name: "Change password" }).click();
        await expectErrorFocused(page.getByTestId("reset-error"));

        // The staff steps: the same look, their own marking.
        await visit(staffPage, "/staff/sign-in");
        expect(await expectAuthLook(staffPage)).toBe(2);
        await expect(staffPage.locator("main")).toContainText(/staff/i);
        await showsAndHides(staffPage, staffPage.getByLabel(/^Password/));
        expect((await submitStaffSignIn(staffPage, mara.email, "not the right password")).status()).toBe(401);
        await expectErrorFocused(staffPage.getByTestId("sign-in-error"), "Email or password is incorrect.");
        expect((await submitStaffSignIn(staffPage, mara.email, mara.password)).status()).toBe(200);
        await expect(staffPage).toHaveURL(/\/staff\/setup-mfa$/);
        await ready(staffPage);
        await setUpStaff(staffPage, mara, "Manager");
        await staffPage.getByRole("button", { name: "Sign out" }).click();
        await expect(staffPage).toHaveURL(/\/staff\/sign-in$/);
        await ready(staffPage);
        expect((await submitStaffSignIn(staffPage, mara.email, mara.password)).status()).toBe(200);
        await expect(staffPage).toHaveURL(/\/staff\/mfa$/);
        await ready(staffPage);
        expect(await expectAuthLook(staffPage)).toBe(6);
      },
      { expect: [api("/auth/sign-in", 401), api("/auth/mfa", 400), api("/auth/reset-password", 400), api("/staff/auth/sign-in", 401)] },
    );
  });

  // ── 320 px and 200% text ─────────────────────────────────────────────
  await w.group([S.auth], async () => {
    const page = await newTab();
    const staffPage = await newTab();
    await w.step(S.narrow, async () => {
      const problems: string[] = [];
      const look = async (on: Page, state: string) => {
        await w.design(on, state);
        const name = `${pathOf(on)} ${state}`;
        problems.push(...(await headlineProblems(on)).map((problem) => `${name}: headline ${problem}`));
        const over = await sideways(on);
        if (over > 0) problems.push(`${name}: ${over} px sideways`);
        // Text cut off by its own box, wherever something hides what is outside it.
        const cut = await on.locator("main :is(p, li, dd, dt, td, th, h1, h2, h3, a, button, label, summary)").evaluateAll((els) =>
          els.filter((el) => el.getClientRects().length > 0 && !el.closest("[inert]")).filter((el) => {
            const box = el.getBoundingClientRect();
            return el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline" || box.right > document.documentElement.clientWidth + 0.5 || box.left < -0.5;
          }).map((el) => (el.textContent ?? "").trim().slice(0, 40)),
        );
        problems.push(...cut.map((text) => `${name}: cut off "${text}"`));
      };
      for (const each of [page, staffPage]) await each.setViewportSize({ width: 320, height: 640 });
      for (const path of [...PUBLIC, ...AUTH]) {
        await visit(page, path);
        await look(page, "320 px");
      }
      // The rates on the narrow page: stacked cards, every value in view.
      await visit(page, "/accounts-and-rates");
      const values = page.getByRole("list", { name: "Rates for Tavren Holt accounts" }).locator("dd");
      await expect(values).toHaveCount(12);
      for (const value of await values.all()) await expect(value).toBeVisible();
      // The pages behind the password.
      await visit(page, "/sign-in");
      await submitSignIn(page, nova.email, PASSWORD);
      await expect(page).toHaveURL(/\/mfa(\?|$)/);
      await ready(page);
      await look(page, "320 px");
      await visit(staffPage, "/staff/sign-in");
      await submitStaffSignIn(staffPage, theo.email, theo.password);
      await expect(staffPage).toHaveURL(/\/staff\/setup-mfa$/);
      await ready(staffPage);
      await look(staffPage, "320 px");
      await setUpStaff(staffPage, theo, "Teller");
      await staffPage.getByRole("button", { name: "Sign out" }).click();
      await expect(staffPage).toHaveURL(/\/staff\/sign-in$/);
      await ready(staffPage);
      await submitStaffSignIn(staffPage, theo.email, theo.password);
      await expect(staffPage).toHaveURL(/\/staff\/mfa$/);
      await ready(staffPage);
      await look(staffPage, "320 px");
      // Text at 200% in the run's own window.
      await page.setViewportSize(viewport);
      for (const path of [...PUBLIC, ...AUTH]) {
        await visit(page, path);
        await page.evaluate(() => void (document.documentElement.style.fontSize = "200%"));
        await look(page, "200% text");
      }
      expect(problems).toEqual([]);
    });
  });

  // ── Trailing slash ───────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.slash, async () => {
      const base = new URL(info.project.use.baseURL!);
      // The path exactly as written: a browser and fetch would tidy it first.
      const ask = (path: string) =>
        new Promise<http.IncomingMessage>((resolve, reject) => {
          http.get({ host: base.hostname, port: base.port, path }, (answer) => (answer.resume(), resolve(answer))).on("error", reject);
        });
      const locationOf = (answer: http.IncomingMessage) => {
        const to = new URL(answer.headers.location!, base);
        return to.origin === base.origin ? `${to.pathname}${to.search}` : `another origin: ${to.origin}`;
      };
      const kinds = ["/help/", "/sign-in/", "/dashboard/", "/staff/members/", "/no-such-page/", "/api/v1/members/me/", "/accounts-and-rates/?from=here&next=%2Fhelp"];
      for (const path of kinds) {
        const answer = await ask(path);
        expect(answer.statusCode, path).toBe(308);
        const to = locationOf(answer);
        expect(to, path).toBe(path.replace(/\/(?=\?|$)/, ""));
        expect(answer.headers["x-robots-tag"], path).toContain("noindex");
        expect(answer.headers["content-security-policy"], path).toMatch(/frame-ancestors 'none'/);
        expect(answer.headers["x-content-type-options"], path).toBe("nosniff");
        // One redirect: what comes next isn't another for the slash.
        const next = await ask(to);
        expect(next.statusCode, to).not.toBe(308);
      }
      for (const path of ["//evil.example/", "///evil.example/", "/\\evil.example/", "/%2F%2Fevil.example/", "/%5Cevil.example/", "/%5C%5Cevil.example/", "//evil.example/?next=//evil.example"]) {
        let at = path;
        let answer = await ask(at);
        for (let hop = 0; answer.headers.location && hop < 5; hop++) {
          at = locationOf(answer);
          expect(at, path).toMatch(/^\/(?![/\\])/);
          answer = await ask(at);
        }
        expect(answer.statusCode, path).toBe(404);
      }
      // And in the browser.
      const response = (await visit(page, "/help/"))!;
      expect(response.status()).toBe(200);
      expect(pathOf(page)).toBe("/help");
    });
  });

  // ── Manager ──────────────────────────────────────────────────────────
  await w.group([S.auth], async () => {
    const page = await newTab();
    await w.step(S.manager, async () => {
      await visit(page, "/staff/sign-in");
      expect((await submitStaffSignIn(page, mara.email, mara.password)).status()).toBe(200);
      await expect(page).toHaveURL(/\/staff\/mfa$/);
      await ready(page);
      expect((await enterCode(page, await staffApps.get(mara.email)!.next(page), STAFF_MFA_API)).status()).toBe(200);
      await expectStaffHome(page, mara.name, "Manager");
      const seen = async () => {
        await expect(page.locator("main .MuiSkeleton-root")).toHaveCount(0);
        await settle(page);
        await expect(page.getByTestId("staff-chip")).toHaveText("STAFF · Manager");
        const words = await page.evaluate(() => [document.body.innerText, document.title, ...[...document.querySelectorAll("[aria-label], [title], option")].map((el) => `${el.getAttribute("aria-label")} ${el.getAttribute("title")} ${el.textContent}`)].join("\n"));
        expect(STORED_ROLE.exec(words)?.[0], pathOf(page)).toBeUndefined();
      };
      await seen();
      await visit(page, `/staff/members?q=${encodeURIComponent(history.robin.email)}`);
      await seen();
      await page.locator('main a[href^="/staff/members/"]').first().click();
      await expect(page).toHaveURL(/\/staff\/members\/[^/?]+$/);
      await seen();
      const member = new URL(page.url()).pathname;
      await page.getByTestId("member-history").first().click();
      await expect(page).toHaveURL(/\/accounts\/[^/]+$/);
      await expect(page.getByTestId("transactions-shown")).toBeVisible();
      await seen();
      // A monthly statement of the member's, as staff see it.
      await page.getByTestId("statements").getByRole("link").first().click();
      await expect(page).toHaveURL(/\/statements\/\d{4}-\d{2}$/);
      await expect(page.locator("[data-printable]")).toBeVisible();
      await expect(page.locator("main")).toContainText("Robin");
      await seen();
      await w.design(page, "member statement");
      for (const path of [`${member}/holds/new`, "/staff/check-deposits", "/staff/reversals", "/staff/reversals?view=all", "/staff/disputes"]) {
        await visit(page, path);
        await seen();
      }
      // The staff bar is several rows high on a phone (OPS-005's look at the
      // sticky bars, 2026-12-21): "Skip to main content" and the keyboard
      // must stop below all of it, forward and back.
      await visit(page, `${member}/holds/new`);
      await seen();
      await page.keyboard.press("Tab");
      expect((await focusStop(page))?.what).toBe('a "Skip to main content"');
      await page.keyboard.press("Enter");
      const stops: FocusStop[] = [];
      for (const key of ["Tab", "Shift+Tab"]) {
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press(key);
          const stop = await focusStop(page);
          if (!stop?.insideMain) break;
          stops.push(stop);
        }
      }
      expect(stops.length).toBeGreaterThanOrEqual(16);
      expect(stops.filter((stop) => stop.problem).map((stop) => `${stop.what}: ${stop.problem}`)).toEqual([]);
      await visit(page, "/staff/audit");
      await expect(page.getByTestId("audit-list")).toBeVisible();
      await seen();
      await expect(page.getByTestId("audit-row").filter({ hasText: "Mara S." }).first().getByTestId("audit-actor")).toContainText("Manager");
      await w.design(page, "audit log, Manager");
    });
  });

  // ── Signed out ───────────────────────────────────────────────────────
  await w.group([S.auth], async () => {
    const context = await w.openBrowser(nextAddress());
    const page = await w.openTab(context);
    await w.step(S.signedOut, async () => {
      await visit(page, "/sign-in");
      await submitSignIn(page, nova.email, PASSWORD);
      await expect(page).toHaveURL(/\/mfa(\?|$)/);
      await ready(page);
      expect((await enterCode(page, await novaKey!.next(page))).status()).toBe(200);
      await expectHome(page, nova);
      expect(novaNumber).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      await signOut(page);
      expect((await cookieNames(context)).filter((name) => /sc_(at|rt|signed_in)$/.test(name))).toEqual([]);
      for (const path of PUBLIC) {
        await visit(page, path);
        const kept = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, document.cookie]));
        const all = `${await page.content()}\n${kept}`;
        expect([nova.firstName, nova.lastName, nova.email, novaNumber].filter((text) => all.includes(text)), path).toEqual([]);
        if (isPhone) {
          await menuButton(page).click();
          await expect(drawer(page)).toBeVisible();
        }
        const place = isPhone ? page.locator("#public-menu") : page.getByRole("banner");
        await expect(place.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
        await expect(place.getByRole("link", { name: "Open an account", exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
      }
    });
  });

  w.finish();
});
