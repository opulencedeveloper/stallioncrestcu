import { expect, type Page } from "@playwright/test";
import { Secret, TOTP } from "otpauth";
import { codeIn, expectHome, fillSignUp, readInbox, ready, submitCode, submitSignUp, visit, type Person } from "./actions";

// What a member or a staff person does in the Phase 1B steps. Codes are
// worked out here from the setup key on the page, like an authenticator app.

const STEP_MS = 30_000;

export class Authenticator {
  private lastStep = 0;
  private readonly secret: Secret;

  constructor(key: string) {
    this.secret = Secret.fromBase32(key.replace(/\s/g, ""));
  }

  // A code that was never used before. Each one works once, and the server
  // takes one step early, so this waits only when both are used up.
  async next(page: Page) {
    const now = () => Math.floor(Date.now() / STEP_MS);
    const step = Math.max(this.lastStep + 1, now());
    while (now() + 1 < step) await page.waitForTimeout(500);
    this.lastStep = step;
    return this.at(step);
  }

  // Six digits that fit no step around now.
  wrong() {
    const now = Math.floor(Date.now() / STEP_MS);
    const near = [-2, -1, 0, 1, 2, 3].map((offset) => this.at(now + offset));
    for (let n = 0; ; n++) {
      const code = String(n).padStart(6, "0");
      if (!near.includes(code)) return code;
    }
  }

  private at(step: number) {
    return new TOTP({ algorithm: "SHA1", digits: 6, period: 30, secret: this.secret }).generate({ timestamp: step * STEP_MS });
  }
}

// Applies and verifies in one browser, which ends on member home.
export async function joinAs(page: Page, person: Person) {
  await visit(page, "/sign-up");
  await fillSignUp(page, person);
  await submitSignUp(page, person);
  await page.getByRole("link", { name: "Open the Inbox" }).click();
  const code = codeIn((await readInbox(page))[0]);
  await page.getByRole("link", { name: "Back to email verification" }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  await submitCode(page, code);
  await expectHome(page, person);
}

// The answer to whatever `action` sends to that address.
export async function answerTo(page: Page, path: string | RegExp, action: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => {
      const { pathname } = new URL(r.url());
      return typeof path === "string" ? pathname === path : path.test(pathname);
    }),
    action(),
  ]);
  return response;
}

export async function typeDigits(page: Page, id: "mfa-code" | "mfa-setup-code", code: string) {
  await page.locator(`#${id}-1`).click();
  await page.keyboard.type(code);
  for (let i = 0; i < code.length; i++) await expect(page.locator(`#${id}-${i + 1}`)).toHaveValue(code[i]);
}

export async function enterCode(page: Page, code: string, api = "/api/v1/auth/mfa") {
  await typeDigits(page, "mfa-code", code);
  return answerTo(page, api, () => page.getByRole("button", { name: "Verify", exact: true }).click());
}

export async function enterRecoveryCode(page: Page, code: string) {
  const field = page.getByRole("textbox", { name: "Recovery code" });
  if (!(await field.isVisible())) await page.getByRole("button", { name: "Use a recovery code" }).click();
  await field.fill(code);
  return answerTo(page, "/api/v1/auth/mfa", () => page.getByRole("button", { name: "Verify", exact: true }).click());
}

export async function requestReset(page: Page, email: string) {
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByLabel("Email").fill(email);
  const response = await answerTo(page, "/api/v1/auth/forgot-password", () => page.getByRole("button", { name: "Send a code" }).click());
  expect(response.status()).toBe(200);
  await expect(page.getByTestId("forgot-sent")).toBeVisible();
  // What the visitor sees, without the countdown.
  return (await page.locator("main").innerText()).replace(/in \d+ s/, "in N s");
}

export async function submitReset(page: Page, code: string, password: string) {
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel("6-digit code").fill(code);
  await page.getByLabel(/^New password/).fill(password);
  return answerTo(page, "/api/v1/auth/reset-password", () => page.getByRole("button", { name: "Change password" }).click());
}

// The whole way, in a browser that has signed in to this account before.
export async function resetPassword(page: Page, email: string, password: string) {
  await visit(page, "/forgot-password");
  await requestReset(page, email);
  await page.locator("main").getByRole("link", { name: "Open the Inbox" }).click();
  const code = codeIn((await readInbox(page))[0]);
  await page.getByRole("link", { name: "Back to password reset" }).click();
  expect((await submitReset(page, code, password)).status()).toBe(200);
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByTestId("reset-done")).toBeVisible();
  await ready(page);
}

// Security page → two-factor, from "off" to the open setup. Returns the key.
export async function startTwoFactor(page: Page, password: string) {
  await page.getByRole("button", { name: "Turn on two-factor" }).click();
  await page.locator("#mfa-settings-password").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("mfa-qr")).toBeVisible();
  return page.getByTestId("mfa-key").innerText();
}

// Notes, in the moment the recovery codes appear, whether their heading has
// focus already. recoveryCodes() below looks at it.
export async function watchRecoveryCodes(page: Page) {
  await page.evaluate(() => {
    const note = (focus: string) => Object.assign(window, { recoveryFocus: focus });
    note("codes not shown yet");
    const observer = new MutationObserver(() => {
      if (!document.querySelector("[data-testid=recovery-codes]")) return;
      note(document.activeElement?.tagName === "H3" ? "focused" : "not focused yet");
      observer.disconnect();
    });
    observer.observe(document.body, { subtree: true, childList: true });
  });
}

export async function confirmSetup(page: Page, code: string) {
  await watchRecoveryCodes(page);
  await typeDigits(page, "mfa-setup-code", code);
  await page.getByRole("button", { name: "Turn on", exact: true }).click();
}

export async function recoveryCodes(page: Page) {
  const list = page.getByTestId("recovery-codes");
  await expect(list).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { recoveryFocus?: string }).recoveryFocus)).toBe("focused");
  const codes = await list.getByRole("listitem").allInnerTexts();
  expect(codes.map((code) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(code.trim()))).toEqual(Array(10).fill(true));
  return codes.map((code) => code.trim());
}

export async function submitStaffSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel(/^Password/).fill(password);
  return answerTo(page, "/api/v1/staff/auth/sign-in", () => page.getByRole("button", { name: "Sign in", exact: true }).click());
}

export async function expectStaffHome(page: Page, name: string, role: string) {
  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.getByTestId("staff-greeting")).toHaveText(`Welcome, ${name}`);
  await expect(page.getByTestId("staff-role")).toHaveText(role);
  await expect(page.getByTestId("staff-chip")).toHaveText("STAFF");
}
