import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { settle, type Walkthrough } from "./support";
import { numberedSsn } from "../support/ssn";

// What a real visitor does, shared by the walkthrough steps: opening pages,
// following links, filling in the forms. Emails: mailbox.ts.

export const PASSWORD = "violet harbor lantern 42";

export interface Person {
  firstName: string;
  lastName: string;
  email: string;
}

export const pathOf = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}${url.hash}`;
};

// Opens a page from the address bar and waits until it can be used: the
// markup is there before React has taken over the form.
export async function visit(page: Page, path: string) {
  const response = await page.goto(path);
  await ready(page);
  return response;
}

export async function ready(page: Page) {
  await page.waitForFunction(
    () => {
      const hydrated = (el: Element | null) => Boolean(el) && Object.keys(el!).some((key) => key.startsWith("__reactProps"));
      // The footer line is the last thing in the page, so React has reached it last.
      return hydrated(document.querySelector("[data-testid=site-notice]")) && [...document.querySelectorAll("form, main button, header button")].every(hydrated);
    },
    undefined,
    { timeout: 60_000 },
  );
  await settle(page);
}

// A link's destination is a real page: the address the link promised, a
// main heading, not the not-found page, and a 200 from the server. Anchor
// links must bring their section into view, below the sticky bars.
export async function expectRealPage(page: Page, href: string) {
  await expect.poll(() => pathOf(page)).toBe(href);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("not-found")).toHaveCount(0);
  expect((await page.request.get(href, { maxRedirects: 0 })).status()).toBe(200);
  const hash = new URL(page.url()).hash;
  if (!hash) return;
  await expect
    .poll(() =>
      page.evaluate((id) => {
        const heading = document.querySelector(`${id} h2`)!.getBoundingClientRect();
        const header = document.querySelector("header")!.getBoundingClientRect();
        return heading.top >= header.bottom - 1 && heading.bottom <= window.innerHeight;
      }, hash),
    )
    .toBe(true);
}

// Follows every link `links` finds, one at a time, and comes back with the
// browser's Back button. `open` runs before each one (the mobile menu closes
// when a link is followed). Returns the addresses followed.
export async function followEach(w: Walkthrough, page: Page, links: Locator, open: () => Promise<void> = async () => undefined) {
  await open();
  const start = pathOf(page);
  const hrefs: string[] = [];
  const count = await links.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    if (i > 0) await open();
    const link = links.nth(i);
    const href = (await link.getAttribute("href"))!;
    hrefs.push(href);
    await link.click();
    await expectRealPage(page, href);
    await w.design(page, new URL(page.url()).hash ? "anchor" : "default");
    if (href === start) continue;
    await page.goBack();
    await expect.poll(() => pathOf(page)).toBe(start);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("not-found")).toHaveCount(0);
  }
  return hrefs;
}

// Every address the page requests while `body` runs that matches `path`.
export async function requestsDuring(page: Page, path: RegExp, body: () => Promise<void>) {
  const seen: string[] = [];
  const onRequest = (request: { url(): string; method(): string }) => {
    if (path.test(request.url())) seen.push(`${request.method()} ${new URL(request.url()).pathname}`);
  };
  page.on("request", onRequest);
  try {
    await body();
  } finally {
    page.off("request", onRequest);
  }
  return seen;
}

// Identity numbers no other member of any run has: one per second since
// 2026, from pairs the phone and desktop runs don't share, and none of the
// seed's (pair 24).
let lastNumber = 0;
export function newSsn(page: Page) {
  lastNumber = Math.max(lastNumber + 1, Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 1000));
  const perPair = 999_800;
  const n = lastNumber % (3 * perPair);
  return numberedSsn(n % perPair, ((page.viewportSize()?.width ?? 0) < 600 ? 20 : 25) + Math.floor(n / perPair));
}

export interface Application {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  ssn: string;
  citizenship: string;
  email: string;
  phone: string;
  line2: string;
  employment: string;
  occupation: string;
  eligibility: string;
  password: string;
}

export const ssnField = (page: Page) => page.getByRole("textbox", { name: "Social Security number" });
export const SIGN_UP_STEPS = ["About you", "Contact", "Work and membership", "Password", "Review and agree"];

export async function expectSignUpStep(page: Page, step: number) {
  await expect(page.getByRole("heading", { level: 2, name: SIGN_UP_STEPS[step - 1], exact: true })).toBeVisible();
  await expect(page.getByTestId("sign-up-step")).toHaveText(`Step ${step} of 5`);
}

export const pressContinue = (page: Page) => page.getByRole("button", { name: "Continue", exact: true }).click();

// One step of the application (Phase 7B, D95), as far as `answers` say.
export async function fillSignUpStep(page: Page, step: number, answers: Partial<Application>) {
  if (step === 1) {
    if (answers.firstName !== undefined) await page.getByLabel("First name").fill(answers.firstName);
    if (answers.lastName !== undefined) await page.getByLabel("Last name").fill(answers.lastName);
    if (answers.dateOfBirth !== undefined) await page.getByLabel("Date of birth").fill(answers.dateOfBirth);
    if (answers.ssn !== undefined) await ssnField(page).fill(answers.ssn);
    if (answers.citizenship) await page.getByRole("radio", { name: answers.citizenship, exact: true }).check();
  }
  if (step === 2) {
    if (answers.email !== undefined) await page.getByRole("textbox", { name: "Email" }).fill(answers.email);
    if (answers.phone !== undefined) await page.getByLabel("Phone").fill(answers.phone);
    await page.getByLabel("Address line 1").fill("100 Example Street");
    if (answers.line2 !== undefined) await page.getByLabel("Address line 2 (optional)").fill(answers.line2);
    await page.getByLabel("City").fill("Springfield");
    await page.getByLabel("State").selectOption("IL");
    await page.getByLabel("ZIP code").fill("62701");
  }
  if (step === 3) {
    if (answers.employment) await page.getByRole("radio", { name: answers.employment, exact: true }).check();
    if (answers.occupation !== undefined) await page.getByRole("textbox", { name: "Occupation" }).fill(answers.occupation);
    if (answers.eligibility) await page.getByRole("radio", { name: answers.eligibility }).check();
  }
  if (step === 4 && answers.password !== undefined) await page.getByLabel(/^Password/).fill(answers.password);
}

export async function tickConsents(page: Page) {
  await page.getByLabel("I confirm the details I've entered are correct.").check();
  await page.getByLabel("I agree to receive documents electronically.").check();
}

// The whole application, from its first step to the review with both boxes
// ticked, and the answers it gave.
export async function fillSignUp(page: Page, person: Person, overrides: Partial<Application> = {}): Promise<Application> {
  const answers: Application = {
    ...person,
    dateOfBirth: "1990-04-12",
    ssn: newSsn(page),
    citizenship: "US citizen",
    phone: "212-555-0142",
    line2: "",
    employment: "Employed",
    occupation: "Carpenter",
    eligibility: "I live, work or study in the community",
    password: PASSWORD,
    ...overrides,
  };
  if (!["Employed", "Self-employed"].includes(answers.employment)) delete (answers as Partial<Application>).occupation;
  for (const step of [1, 2, 3, 4]) {
    await expectSignUpStep(page, step);
    await fillSignUpStep(page, step, answers);
    await pressContinue(page);
  }
  await expectSignUpStep(page, 5);
  await tickConsents(page);
  return answers;
}

export const openMembership = (page: Page) => page.getByRole("button", { name: "Open my membership" }).click();

// Submits the filled-in application and returns what the visitor then sees,
// without the parts that always differ (their email, the countdown).
export async function submitSignUp(page: Page, person: Person) {
  await openMembership(page);
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  // Where the code went, without the whole address.
  await expect(page.getByTestId("verify-sent-to")).toHaveText(`We sent a code to ${masked(person.email)}. It can take a minute to arrive.`);
  await expect(page.locator("main")).not.toContainText(person.email);
  const text = await page.locator("main").innerText();
  return text.replaceAll(masked(person.email), "[email]").replace(/in \d+ s/, "in N s");
}

export const masked = (email: string) => `${email[0]}•••${email.slice(email.indexOf("@"))}`;

export async function submitCode(page: Page, code: string) {
  await page.getByLabel("6-digit code").fill(code);
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/verify-email"),
    page.getByRole("button", { name: "Verify and continue" }).click(),
  ]);
}

export async function expectHome(page: Page, person: Person) {
  await expect(page).toHaveURL(/\/dashboard(\?|$)/);
  await expect(page.getByTestId("member-greeting")).toHaveText(`Welcome, ${person.firstName}`);
  await expect(page.locator("main")).not.toContainText(/Member (number|since)/);
}

// The signed-in member's number, from the API: member home doesn't show it.
export async function memberNumberOf(page: Page): Promise<string> {
  const number = await page.evaluate(async () => (await (await fetch("/api/v1/members/me")).json()).data.memberNumber);
  expect(number).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  return number;
}

// The member's navigation: at the bottom, a rail or a sidebar, by width.
export const memberNav = (page: Page) => page.getByRole("navigation", { name: "Main", exact: true });

// Available and current balance on the account cards (nothing on hold).
export async function expectBalances(page: Page, balances: Record<"checking" | "savings", string>) {
  for (const [type, amount] of Object.entries(balances)) {
    const card = page.getByTestId(`account-${type}`);
    await expect(card.getByTestId("available")).toHaveText(amount);
    await expect(card.getByTestId("current")).toHaveText(amount);
  }
}

// Split-screen auth layout (MEM-009, design.md §8): brand panel beside the
// form from 1200 px, a compact strip above it from 600 px, and on phones
// the form only, with the logo.
export async function expectAuthLayout(page: Page, viewport: { width: number; height: number }) {
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    if (!found) throw new Error("not on screen");
    return found;
  };
  const panel = page.locator('aside[aria-label="Tavren Holt"]');
  const logo = page.locator('a[aria-label="Tavren Holt home"]:visible');
  const form = await box(page.locator("main form"));
  await expect(logo).toHaveCount(1);
  if (viewport.width >= 1200) {
    const beside = await box(panel);
    expect(beside.x + beside.width).toBeLessThanOrEqual(form.x);
    expect(beside.width).toBeGreaterThan(viewport.width / 3);
    return;
  }
  await expect(panel).toBeHidden();
  const mark = await box(logo);
  expect(mark.y + mark.height).toBeLessThanOrEqual(form.y);
  // In the page twice (panel and strip); only what is on screen counts.
  const promise = page.getByText("Banking that counts every cent.", { exact: true }).filter({ visible: true });
  await expect(promise).toHaveCount(viewport.width < 600 ? 0 : 1);
  if (viewport.width < 600) return;
  const strip = await box(promise);
  expect(strip.y + strip.height).toBeLessThanOrEqual(form.y);
}

export async function submitSignIn(page: Page, email: string, password: string) {
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel(/^Password/).fill(password);
  const [response] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/sign-in"),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  return response;
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // Signing out is a full page load: the form can be used once React has it.
  await ready(page);
}

export async function cookieNames(context: BrowserContext) {
  return (await context.cookies()).map((cookie) => cookie.name);
}

export interface FocusStop {
  what: string;
  id: string;
  insideMain: boolean;
  problem: string | null;
}

// What has keyboard focus, and whether a person can see that it has: a ring
// at least 2 px thick, on screen, and not hidden under the sticky bars.
export async function focusStop(page: Page): Promise<FocusStop | null> {
  // Focus styles may fade in (150-250 ms, design.md §11).
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    // The page itself, or Next.js's dev tools button (development only).
    if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL") return null;
    const label = (el.getAttribute("aria-label") || el.innerText || el.id).trim().replace(/\s+/g, " ").slice(0, 40);
    const ringOn = (target: Element | null | undefined) => {
      if (!target) return false;
      const style = getComputedStyle(target);
      return style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
    };
    // MUI's outlined inputs show focus as a 2 px border on their frame.
    const frame = el.closest(".MuiOutlinedInput-root")?.querySelector("fieldset");
    // Its hidden input has focus; the round control around it shows it.
    const control = el.matches("input[type=checkbox], input[type=radio]") ? el.closest(".MuiButtonBase-root") : null;
    const hasRing = ringOn(el) || ringOn(control) || (el.matches("input, select, textarea") && Boolean(frame) && parseFloat(getComputedStyle(frame!).borderTopWidth) >= 2);
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 24));
    const onTop = Boolean(hit) && (el.contains(hit) || Boolean(control?.contains(hit)) || Boolean(hit!.contains(el) && hit !== document.body && hit !== document.documentElement) || Boolean(el.closest(".MuiOutlinedInput-root")?.contains(hit!)));
    // Fully clear of the sticky bars (WCAG 2.4.11; owner, 2026-12-19): the
    // top bar, the footer line and the phone's bottom navigation. What is
    // measured is what is seen: the round control of a radio, the frame of
    // an outlined field. Inside a dialog only the footer line is above it.
    const box = (control ?? el.closest(".MuiOutlinedInput-root") ?? el).getBoundingClientRect();
    const inDialog = Boolean(el.closest('[role="dialog"]'));
    const showing = (bar: Element) => {
      const style = getComputedStyle(bar);
      const r = bar.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
    };
    // A bar covers only where it is drawn over the element: the skip link,
    // for one, is shown above the top bar on purpose.
    const drawnOver = (bar: Element, r: DOMRect) => {
      const y = (Math.max(box.top, r.top) + Math.min(box.bottom, r.bottom)) / 2;
      return [box.left + 2, box.left + box.width / 2, box.right - 2].some((x) => {
        const hit = document.elementFromPoint(x, y);
        return Boolean(hit && bar.contains(hit));
      });
    };
    const covered: string[] = [];
    if (!inDialog) {
      for (const bar of document.querySelectorAll(".MuiAppBar-root")) {
        if (bar.contains(el) || !showing(bar) || !["sticky", "fixed"].includes(getComputedStyle(bar).position)) continue;
        const r = bar.getBoundingClientRect();
        if (r.top <= 1 && box.top < r.bottom - 0.5 && box.bottom > r.top && drawnOver(bar, r)) covered.push("under the top bar");
      }
    }
    const notice = document.querySelector("[data-testid=site-notice]");
    const nav = document.querySelector("[data-member-nav]");
    const bottomBars: [Element | null, string][] = [[notice, "under the footer line"], [inDialog ? null : nav, "under the bottom navigation"]];
    for (const [bar, name] of bottomBars) {
      if (!bar || bar.contains(el) || !showing(bar)) continue;
      const r = bar.getBoundingClientRect();
      // A desktop side nav runs from the top of the window: beside the page, not over it.
      if (r.top <= 0) continue;
      if (box.bottom > r.top + 0.5 && box.top < r.bottom && drawnOver(bar, r)) covered.push(name);
    }
    const problems = [!hasRing && "no visible focus ring", !onTop && `hidden or off screen (${Math.round(rect.top)} to ${Math.round(rect.bottom)} px of ${window.innerHeight}, page at ${Math.round(window.scrollY)}, over it: ${hit?.tagName.toLowerCase() ?? "nothing"})`, ...covered].filter(Boolean);
    return {
      what: `${el.tagName.toLowerCase()} "${label}"`,
      id: el.id,
      insideMain: Boolean(el.closest("main")),
      problem: problems.length ? problems.join(", ") : null,
    };
  });
}

// A person who only has a keyboard: Tab until the thing has the focus, with
// every stop on the way checked.
export function keyboardOn(page: Page) {
  const stops: FocusStop[] = [];
  const record = async () => {
    const stop = await focusStop(page);
    if (stop) stops.push(stop);
  };
  const isOn = (target: Locator) => target.evaluate((el) => el === document.activeElement);
  const to = async (target: Locator) => {
    for (let i = 0; i < 80; i++) {
      if (await isOn(target)) return;
      await page.keyboard.press("Tab");
      await record();
    }
    throw new Error(`Not reached with Tab: ${target}; the last stops: ${stops.slice(-15).map(({ what }) => what).join(", ")}`);
  };
  return {
    to,
    press: async (target: Locator, key = "Enter") => {
      await to(target);
      await page.keyboard.press(key);
    },
    type: async (target: Locator, text: string) => {
      await to(target);
      await page.keyboard.type(text);
    },
    // Into the group, then with the arrows to the one that is meant.
    pick: async (radio: Locator) => {
      const inGroup = () => radio.evaluate((el: HTMLInputElement) => (document.activeElement as HTMLInputElement | null)?.type === "radio" && (document.activeElement as HTMLInputElement).name === el.name);
      for (let i = 0; i < 40 && !(await inGroup()); i++) {
        await page.keyboard.press("Tab");
        await record();
      }
      for (let i = 0; i < 12 && !(await isOn(radio)); i++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
      await expect(radio).toBeChecked();
      await record();
    },
    problems: () => stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`),
  };
}
