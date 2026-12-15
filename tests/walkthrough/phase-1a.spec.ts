import { expect, test, type Page } from "@playwright/test";
import { SLOW_3G, throttle, Walkthrough } from "./support";

// Phase 1A walkthrough (PROJECT_SPEC.md, architecture.md §10): a visitor
// reads the landing and about pages, opens a demo membership with fake
// data, reads the code in the demo inbox, verifies, reaches member home,
// signs out, fails a sign-in with the generic message, signs in, survives a
// reload after the access token expired (silent refresh), and signs out.
// Every step: zero console errors, zero CSP violations; pages get the design
// checks. Results go to WALKTHROUGH_RESULTS_FILE.

const BANNER = "Demo project. Not a real bank. No real money.";
const REGULATOR_TERMS = /\b(FDIC|NCUA)\b|Equal Housing|federally insured|insured by|NCUSIF/i;
const SIGN_IN_FAILURE = "Email or password is incorrect.";
const PASSWORD = "violet harbor lantern 42";

const STEPS = [
  "Landing page: banner, footer notice, no regulator terms, noindex",
  "About this demo page",
  "Open the sign-up page",
  "Sign up with demo data",
  "Read the code in the demo inbox",
  "Verify the email and reach member home",
  "Sign out",
  "Signed-out member home redirects to sign-in",
  "Wrong password and unknown email show the same generic message",
  "Sign in",
  "Reload after the access token expired keeps the session",
  "Sign out again",
] as const;

const slow = process.env.WALKTHROUGH_NETWORK === "slow-3g";

test("phase 1A walkthrough", async ({ page, context }, info) => {
  await Walkthrough.installCspListener(context);
  await throttle(page, slow ? SLOW_3G : null);
  const w = new Walkthrough(
    page,
    info,
    {
      phase: "1A",
      mode: process.env.WALKTHROUGH_MODE ?? "dev",
      network: slow ? SLOW_3G.name : "no throttling",
      viewport: page.viewportSize(),
    },
    [...STEPS],
  );
  const email = `walkthrough.${info.project.name}.${Date.now()}@example.com`;
  const isPhoneLayout = (page.viewportSize()?.width ?? 1440) < 900;
  let code = "";

  await w.step(STEPS[0], async () => {
    const response = await page.goto("/");
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
    const banner = page.getByRole("region", { name: "Demo notice" });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(BANNER);
    await expect(page.getByTestId("footer-demo-notice")).toContainText("Not a real bank");
    await expect(page).toHaveTitle(/ · Demo$/);
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
    expect(REGULATOR_TERMS.exec(await page.locator("body").innerText())?.[0] ?? null).toBeNull();
  }, { design: true });

  await w.step(STEPS[1], async () => {
    if (isPhoneLayout) {
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "About this demo" }).click();
    } else {
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "About this demo" }).click();
    }
    await expect(page).toHaveURL(/\/about-this-demo$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Demo notice" })).toBeVisible();
    expect(REGULATOR_TERMS.exec(await page.locator("body").innerText())?.[0] ?? null).toBeNull();
  }, { design: true });

  await w.step(STEPS[2], async () => {
    await page.locator('a[href="/sign-up"]:visible').first().click();
    await expect(page).toHaveURL(/\/sign-up$/);
    await expect(page.getByRole("heading", { name: "Open a demo membership" })).toBeVisible();
    // No SSN field anywhere; the Demo ID replaces it.
    expect(/social security number/i.test(await page.locator("form").innerText())).toBe(false);
  }, { design: true });

  await w.step(STEPS[3], async () => {
    await page.getByLabel("First name").fill("Avery");
    await page.getByLabel("Last name").fill("Walkthrough");
    await page.getByLabel("Date of birth").fill("1990-04-12");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Phone").fill("212-555-0142");
    await page.getByLabel("Street address").fill("100 Demo Street");
    await page.getByLabel("City").fill("Springfield");
    await page.getByLabel("State").selectOption("IL");
    await page.getByLabel("ZIP code").fill("62701");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByLabel(/I understand this is a demo/).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/verify-email$/);
    await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  }, { design: true });

  await w.step(STEPS[4], async () => {
    await page.getByRole("link", { name: "Open the demo inbox" }).click();
    await expect(page).toHaveURL(/\/demo-inbox$/);
    const text = page.getByTestId("demo-inbox-text").first();
    await expect(text).toContainText(/code is \d{6}/);
    code = /code is (\d{6})/.exec(await text.innerText())![1];
  }, { design: true });

  await w.step(STEPS[5], async () => {
    await page.getByRole("link", { name: "Back to email verification" }).click();
    await expect(page).toHaveURL(/\/verify-email$/);
    const emailField = page.getByLabel("Email");
    if (!(await emailField.inputValue())) await emailField.fill(email);
    await page.getByLabel("6-digit code").fill(code);
    await page.getByRole("button", { name: "Verify and continue" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId("member-greeting")).toContainText("Welcome, Avery");
    await expect(page.getByTestId("member-demo-id")).toHaveText(/^DEMO-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await expect(page.getByTestId("accounts-pending")).toBeVisible();
    // No fake balances before Phase 2.
    expect(/\$\s?\d/.test(await page.locator("main").innerText())).toBe(false);
  }, { design: true });

  await w.step(STEPS[6], async () => {
    await signOut(page);
  }, { design: true });

  await w.step(STEPS[7], async () => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?redirectTo=%2Fdashboard$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  await w.step(STEPS[8], async () => {
    await signIn(page, email, "not the right password");
    const wrong = page.getByTestId("sign-in-error");
    await expect(wrong).toHaveText(SIGN_IN_FAILURE);
    await signIn(page, `nobody.${Date.now()}@example.com`, PASSWORD);
    await expect(wrong).toHaveText(SIGN_IN_FAILURE);
    await expect(page).toHaveURL(/\/sign-in/);
  }, { expect: [{ path: "/api/v1/auth/sign-in", status: 401 }] });

  await w.step(STEPS[9], async () => {
    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId("member-greeting")).toContainText("Welcome, Avery");
  }, { design: true });

  await w.step(STEPS[10], async () => {
    // The 10-minute access token runs out: drop it, as the browser would.
    await context.clearCookies({ name: "sc_at" });
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId("member-greeting")).toContainText("Welcome, Avery");
    const names = (await context.cookies()).map((c) => c.name);
    expect(names).toContain("sc_at");
  }, { expect: [{ path: "/api/v1/members/me", status: 401 }] });

  await w.step(STEPS[11], async () => {
    await signOut(page);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in/);
    const names = (await context.cookies()).map((c) => c.name);
    expect(names).not.toContain("sc_at");
    expect(names).not.toContain("sc_rt");
  });
});

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/sign-in"),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
}
