import { expect, test, type Page } from "@playwright/test";
import type { WalkthroughStaff } from "../support/walkthrough-staff";
import {
  codeIn, cookieNames, expectAuthLayout, expectHome, focusStop, memberNav, pathOf, PASSWORD, readInbox, ready, requestsDuring, signOut, submitSignIn, visit,
  type FocusStop, type Person,
} from "./actions";
import {
  answerTo, Authenticator, confirmSetup, enterCode, enterRecoveryCode, expectStaffHome, joinAs, recoveryCodes, requestReset, resetPassword, startTwoFactor, watchRecoveryCodes,
  submitReset, submitStaffSignIn,
} from "./security-actions";
import { settle, Walkthrough } from "./support";

// Phase 1B browser walkthrough (PROJECT_SPEC.md, architecture.md §10): the
// rest of sign-in security and staff sign-in, like real members and staff in
// several browsers. Runs after phase-1a.spec.ts on the same database. Each
// browser comes from its own address (D32). The staff accounts are made for
// this run (scripts/create-walkthrough-staff.ts).
//
// What can't be waited for here (code expiry, the 15-minute lock running
// out, staff's 15-minute and 8-hour limits, parallel use of one code) is
// covered by the API tests.

const S = {
  reset: "Forgot password from sign-in in a known browser: code in the Inbox, reset, the old password fails, the new one works",
  unknownBrowser: "The same reset request from a second, unknown browser shows the same page and nothing in its Inbox",
  wrongReset: "A wrong reset code shows the generic message",
  mfaOn: "Turn two-factor on with the key from the page, save the recovery codes, sign out",
  mfaCode: "Sign in with a code: a wrong code shows an error, pasting a code works",
  recovery: "Sign in with a recovery code; the same one fails the second time",
  redirectTo: "redirectTo survives the code step, and an outside address still lands on member home",
  resetKeepsMfa: "After a reset, sign-in still asks for the two-factor code",
  keyboard: "Keyboard only: through /mfa and the Security page, focus always visible",
  mfaOff: "New recovery codes replace the old ones; turn two-factor off and sign in without a code",
  newDevice: "A second browser signs in: the first sees the new-device alert and both sessions; sign out other devices ends the second on its next action and the first stays signed in",
  endOne: "End one session from the list; ending this device's own signs out",
  lock: "5 wrong passwords: the same message every time, the right password is refused with it too, and a reset unlocks the account",
  staffFirst: "Staff: first sign-in forces two-factor setup, /staff before setup is refused, then staff home shows the right role, for all three roles",
  staffAgain: "Staff sign out, then sign in with a code; a wrong password shows the generic message",
  wrongArea: "A member opening /staff and staff opening /dashboard are sent to the right sign-in page",
  both: "Member and staff signed in at once in one browser: signing one out leaves the other signed in",
} as const;

const SIGN_IN_FAILURE = "Email or password is incorrect.";
const RESET_FAILURE = "That code is incorrect or has expired. Check it, or request a new code.";
const RESET_SENTENCE =
  "If this email belongs to a member, we sent a code. No real email is sent: the code appears in the Inbox only in a browser that has signed in to that account before.";
const NEW_PASSWORD = "quiet orchard compass 58";
const WRONG_PASSWORD = "not the right password";
const ROLE_LABELS = { teller: "Teller", support: "Support", compliance_admin: "Compliance admin" };

const SIGN_IN_401 = { path: "/api/v1/auth/sign-in", status: 401 };
const MFA_400 = { path: "/api/v1/auth/mfa", status: 400 };
// A session ended elsewhere: the next requests and the silent refresh fail.
const SESSION_OVER = ["/members/me", "/accounts", "/mfa", "/sessions", "/notifications", "/auth/refresh"].map((path) => ({ path: `/api/v1${path}`, status: 401 }));

test("phase 1B walkthrough", async ({ browser }, info) => {
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  const person = (firstName: string): Person => ({ firstName, lastName: "Walkthrough", email: `${firstName.toLowerCase()}.${run}@example.com` });
  const staff = JSON.parse(process.env.WALKTHROUGH_STAFF ?? "[]") as WalkthroughStaff[];
  expect(staff.map((s) => s.role).sort()).toEqual(["compliance_admin", "support", "teller"]);
  let lastAddress = 10;
  const nextAddress = () => `198.51.100.${++lastAddress}`;

  const w = new Walkthrough(browser, info, { phase: "1B", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const openSecurity = async (page: Page) => {
    await memberNav(page).getByRole("link", { name: "Security" }).click();
    await expect(page).toHaveURL(/\/security$/);
    await expect(page.getByTestId("mfa-status")).toBeVisible();
  };
  // A signed-out person ends on sign-in, wherever the click came from.
  const expectSignedOut = async (page: Page) => {
    await expect(page).toHaveURL(/\/sign-in(\?|$)/);
    await ready(page);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  };

  // ── Password reset (Casey) ───────────────────────────────────────────
  await w.group([], async () => {
    const casey = person("Casey");
    const known = await w.openTab(await w.openBrowser(nextAddress()));
    const unknown = await w.openTab(await w.openBrowser(nextAddress()));
    let knownPage = "";
    let requestedAt = 0;

    await w.step(
      S.reset,
      async () => {
        await joinAs(known, casey);
        await signOut(known);
        await known.getByRole("link", { name: "Forgot your password?" }).click();
        await expect(known).toHaveURL(/\/forgot-password$/);
        await ready(known);
        await expectAuthLayout(known, viewport);
        await w.design(known);
        await known.getByRole("button", { name: "Send a code" }).click();
        await expect(known.locator("#forgot-email-helper-text")).toHaveText("Enter a valid email address");
        await w.design(known, "form error");
        requestedAt = Date.now();
        knownPage = await requestReset(known, casey.email);
        await expect(known.getByTestId("forgot-sent")).toHaveText(RESET_SENTENCE);
        await w.design(known, "request sent");
        await known.locator("main").getByRole("link", { name: "Open the Inbox" }).click();
        const code = codeIn((await readInbox(known))[0]);
        await w.design(known, "with a reset code");
        await known.getByRole("link", { name: "Back to password reset" }).click();
        await expect(known).toHaveURL(/\/reset-password$/);
        await ready(known);
        await expectAuthLayout(known, viewport);
        await w.design(known);
        await known.getByRole("button", { name: "Change password" }).click();
        await expect(known.locator("#reset-code-helper-text")).toHaveText("The code is 6 digits");
        await w.design(known, "form errors");
        expect((await submitReset(known, code, NEW_PASSWORD)).status()).toBe(200);
        await expect(known).toHaveURL(/\/sign-in$/);
        await expect(known.getByTestId("reset-done")).toHaveText("Your password was changed. Sign in with the new one.");
        // Not signed in by the reset.
        expect(await cookieNames(known.context())).not.toContain("sc_at");
        await ready(known);
        await w.design(known, "after a reset");
        expect((await submitSignIn(known, casey.email, PASSWORD)).status()).toBe(401);
        await expect(known.getByTestId("sign-in-error")).toHaveText(SIGN_IN_FAILURE);
        await submitSignIn(known, casey.email, NEW_PASSWORD);
        await expectHome(known, casey);
      },
      { expect: [SIGN_IN_401] },
    );

    await w.step(S.unknownBrowser, async () => {
      await visit(known, "/inbox");
      const before = await readInbox(known);
      // Past the cooldown, so this request really does send a code.
      await known.waitForTimeout(Math.max(0, requestedAt + 61_000 - Date.now()));
      await visit(unknown, "/forgot-password");
      expect(await requestReset(unknown, casey.email)).toBe(knownPage);
      await unknown.locator("main").getByRole("link", { name: "Open the Inbox" }).click();
      await expect(unknown.locator("main [aria-busy=false]")).toBeVisible();
      await expect(unknown.getByTestId("demo-inbox-message")).toHaveCount(0);
      await expect(unknown.locator("main")).toContainText("No messages yet.");
      // Still nothing a little later, and nothing in the known browser.
      await unknown.waitForTimeout(2000);
      await unknown.getByRole("button", { name: "Refresh" }).click();
      await settle(unknown);
      await expect(unknown.getByTestId("demo-inbox-message")).toHaveCount(0);
      await known.getByRole("button", { name: "Refresh" }).click();
      await settle(known);
      expect((await readInbox(known)).length).toBe(before.length);
    });

    await w.step(
      S.wrongReset,
      async () => {
        await unknown.getByRole("link", { name: "Back to password reset" }).click();
        expect((await submitReset(unknown, "000000", PASSWORD)).status()).toBe(400);
        await expect(unknown.getByTestId("reset-error")).toHaveText(RESET_FAILURE);
        await w.design(unknown, "wrong code");
        // Word for word the same for an email nobody has.
        await visit(unknown, "/forgot-password");
        expect(await requestReset(unknown, `nobody.${run}@example.com`)).toBe(knownPage);
        await unknown.locator("main").getByRole("link", { name: "Enter the code" }).click();
        expect((await submitReset(unknown, "000000", PASSWORD)).status()).toBe(400);
        await expect(unknown.getByTestId("reset-error")).toHaveText(RESET_FAILURE);
        // Casey is still signed in with the new password.
        await visit(known, "/dashboard");
        await expectHome(known, casey);
      },
      { expect: [{ path: "/api/v1/auth/reset-password", status: 400 }] },
    );
  });

  // ── Two-factor (Drew) ────────────────────────────────────────────────
  await w.group([], async () => {
    const drew = person("Drew");
    const context = await w.openBrowser(nextAddress());
    const page = await w.openTab(context);
    let app!: Authenticator;
    let codes: string[] = [];

    await w.step(
      S.mfaOn,
      async () => {
        await joinAs(page, drew);
        await openSecurity(page);
        await expect(page.getByTestId("mfa-status")).toHaveText("Off");
        await expect(page.getByTestId("alerts-empty")).toBeVisible();
        await w.design(page, "two-factor off, no alerts");
        await page.getByRole("button", { name: "Turn on two-factor" }).click();
        await page.getByRole("button", { name: "Continue" }).click();
        await expect(page.locator("#mfa-settings-password-helper-text")).toHaveText("Password is required");
        await page.locator("#mfa-settings-password").fill(WRONG_PASSWORD);
        await page.getByRole("button", { name: "Continue" }).click();
        await expect(page.getByTestId("mfa-settings-error")).toContainText("That didn't match.");
        await w.design(page, "wrong password");
        await page.getByRole("button", { name: "Cancel" }).click();
        const key = await startTwoFactor(page, PASSWORD);
        expect(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/.test(key)).toBe(true);
        // Made on our side: an image in the page, no outside address.
        expect(await page.getByTestId("mfa-qr").evaluate((img: HTMLImageElement) => [img.src.startsWith("data:image/png;base64,"), img.naturalWidth > 0])).toEqual([true, true]);
        await w.design(page, "QR code and key");
        app = new Authenticator(key);
        await confirmSetup(page, app.wrong());
        await expect(page.getByTestId("mfa-setup-error")).toContainText("That code didn't work.");
        await w.design(page, "setup, wrong code");
        await confirmSetup(page, await app.next(page));
        codes = await recoveryCodes(page);
        await w.design(page, "recovery codes");
        await page.getByRole("button", { name: "I saved these codes" }).click();
        await expect(page.getByTestId("mfa-status")).toHaveText("On");
        await expect(page.getByTestId("recovery-codes")).toHaveCount(0);
        // The alert about it is there without a reload.
        await expect(page.getByTestId("alert-item").first()).toContainText("Two-factor sign-in is on");
        await w.design(page, "two-factor on");
        // Shown once: not after a reload, and not anywhere in the page.
        await page.reload();
        await expect(page.getByTestId("mfa-status")).toHaveText("On");
        await expect(page.getByTestId("alert-item").first()).toContainText("Two-factor sign-in is on");
        const text = await page.content();
        expect([key, key.replace(/ /g, ""), ...codes].some((secret) => text.includes(secret))).toBe(false);
        await signOut(page);
      },
      { expect: [{ path: "/api/v1/mfa/setup", status: 400 }, { path: "/api/v1/mfa/confirm", status: 400 }] },
    );

    await w.step(
      S.mfaCode,
      async () => {
        await submitSignIn(page, drew.email, PASSWORD);
        await expect(page).toHaveURL(/\/mfa(\?|$)/);
        await ready(page);
        expect(await cookieNames(context)).not.toContain("sc_at");
        await expectAuthLayout(page, viewport);
        await w.design(page);
        await page.getByRole("button", { name: "Verify", exact: true }).click();
        await expect(page.locator("#mfa-code-error")).toHaveText("Enter all 6 digits");
        await w.design(page, "empty");
        expect((await enterCode(page, app.wrong())).status()).toBe(400);
        await expect(page.getByTestId("mfa-error")).toContainText("That code didn't work.");
        await w.design(page, "wrong code");
        // A real paste, into the last input: it still fills all six.
        const code = await app.next(page);
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.evaluate((text) => navigator.clipboard.writeText(text), `${code.slice(0, 3)} ${code.slice(3)}`);
        await page.locator("#mfa-code-6").click();
        await page.keyboard.press("ControlOrMeta+V");
        for (let i = 0; i < 6; i++) await expect(page.locator(`#mfa-code-${i + 1}`)).toHaveValue(code[i]);
        const answer = await answerTo(page, "/api/v1/auth/mfa", () => page.getByRole("button", { name: "Verify", exact: true }).click());
        expect(answer.status()).toBe(200);
        await expectHome(page, drew);
        await signOut(page);
      },
      { expect: [MFA_400] },
    );

    await w.step(
      S.recovery,
      async () => {
        await submitSignIn(page, drew.email, PASSWORD);
        await expect(page).toHaveURL(/\/mfa(\?|$)/);
        await page.getByRole("button", { name: "Use a recovery code" }).click();
        await w.design(page, "recovery code");
        expect((await enterRecoveryCode(page, codes[0])).status()).toBe(200);
        await expectHome(page, drew);
        await openSecurity(page);
        await expect(page.locator("#two-factor")).toContainText("9 recovery codes left");
        await expect(page.getByTestId("alert-item").first()).toContainText("A recovery code was used");
        await signOut(page);
        await submitSignIn(page, drew.email, PASSWORD);
        await expect(page).toHaveURL(/\/mfa(\?|$)/);
        expect((await enterRecoveryCode(page, codes[0])).status()).toBe(400);
        await expect(page.getByTestId("mfa-error")).toContainText("That code didn't work.");
        await w.design(page, "used recovery code");
        // The pending step opens nothing else.
        await visit(page, "/dashboard");
        await expectSignedOut(page);
      },
      { expect: [MFA_400] },
    );

    await w.step(S.redirectTo, async () => {
      await visit(page, "/security?from=walkthrough");
      await expect(page).toHaveURL(/\/sign-in\?redirectTo=%2Fsecurity%3Ffrom%3Dwalkthrough$/);
      await submitSignIn(page, drew.email, PASSWORD);
      await expect(page).toHaveURL(/\/mfa\?/);
      expect((await enterCode(page, await app.next(page))).status()).toBe(200);
      await expect.poll(() => pathOf(page)).toBe("/security?from=walkthrough");
      await settle(page);
      await signOut(page);
      const left = await requestsDuring(page, /evil\.example/, async () => {
        await visit(page, `/sign-in?redirectTo=${encodeURIComponent("https://evil.example")}`);
        await submitSignIn(page, drew.email, PASSWORD);
        await expect(page).toHaveURL(/\/mfa(\?|$)/);
        // Put back by hand at the code step, where it is checked again.
        await visit(page, `/mfa?redirectTo=${encodeURIComponent("//evil.example")}`);
        expect((await enterCode(page, await app.next(page))).status()).toBe(200);
        await expectHome(page, drew);
      });
      expect(pathOf(page)).toBe("/dashboard");
      expect(left.filter((request) => !/ \/(sign-in|mfa)$/.test(request))).toEqual([]);
      await signOut(page);
    });

    await w.step(S.resetKeepsMfa, async () => {
      await resetPassword(page, drew.email, NEW_PASSWORD);
      await submitSignIn(page, drew.email, NEW_PASSWORD);
      await expect(page).toHaveURL(/\/mfa(\?|$)/);
      expect(await cookieNames(context)).not.toContain("sc_at");
      expect((await enterCode(page, await app.next(page))).status()).toBe(200);
      await expectHome(page, drew);
      await signOut(page);
    });

    await w.step(S.keyboard, async () => {
      const stops: FocusStop[] = [];
      const problems = () => stops.filter((stop) => stop.problem).map((stop) => `${stop.what}: ${stop.problem}`);
      const tabTo = async (what: string | RegExp) => {
        for (let i = 0; i < 45; i++) {
          await page.keyboard.press("Tab");
          const stop = await focusStop(page);
          if (!stop) continue;
          stops.push(stop);
          if (typeof what === "string" ? stop.what === what : what.test(stop.what)) return;
        }
        throw new Error(`Not reached with Tab: ${what}; stops: ${stops.map((stop) => stop.what).join(", ")}`);
      };
      await submitSignIn(page, drew.email, NEW_PASSWORD);
      await expect(page).toHaveURL(/\/mfa(\?|$)/);
      await ready(page);
      // The first digit is ready to type in, and typing moves along.
      await expect(page.locator("#mfa-code-1")).toBeFocused();
      const code = await app.next(page);
      await page.keyboard.type(`${code.slice(0, 5)}`);
      await page.keyboard.press("Backspace");
      await expect(page.locator("#mfa-code-5")).toBeFocused();
      await expect(page.locator("#mfa-code-5")).toHaveValue("");
      await page.keyboard.press("ArrowLeft");
      await expect(page.locator("#mfa-code-4")).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.type(code.slice(4));
      for (let i = 0; i < 6; i++) await expect(page.locator(`#mfa-code-${i + 1}`)).toHaveValue(code[i]);
      await tabTo('button "Verify"');
      await tabTo('button "Use a recovery code"');
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await expectHome(page, drew);
      await tabTo('a "Security"');
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/security$/);
      await expect(page.getByTestId("mfa-status")).toBeVisible();
      await expect(page.getByTestId("sessions-list")).toBeVisible();
      await expect(page.getByTestId("alerts-list")).toBeVisible();
      await tabTo('a "Reset your password"');
      await tabTo('button "New recovery codes"');
      await tabTo('button "Turn off two-factor"');
      await page.keyboard.press("Enter");
      await expect(page.locator("#mfa-settings-password")).toBeFocused();
      await tabTo(/^input "Code from your app|^input "mfa-settings-code/);
      await tabTo('button "Turn off"');
      await tabTo('button "Cancel"');
      await page.keyboard.press("Enter");
      await expect(page.locator("#mfa-settings-password")).toHaveCount(0);
      await tabTo('button "Sign out this device"');
      await tabTo('button "Mark all as read"');
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
      await expect(page.locator('[data-testid="alert-item"][data-read="false"]')).toHaveCount(0);
      expect(problems()).toEqual([]);
    });

    await w.step(
      S.mfaOff,
      async () => {
        await expect(memberNav(page).getByRole("link", { name: "Security" })).toBeVisible();
        await page.getByRole("button", { name: "New recovery codes" }).click();
        await page.locator("#mfa-settings-password").fill(NEW_PASSWORD);
        await page.locator("#mfa-settings-code").fill(codes[1]);
        await watchRecoveryCodes(page);
        await page.getByRole("button", { name: "Create new codes" }).click();
        const fresh = await recoveryCodes(page);
        expect(fresh.some((code) => codes.includes(code))).toBe(false);
        await page.getByRole("button", { name: "I saved these codes" }).click();
        await expect(page.getByTestId("mfa-notice")).toBeVisible();

        await page.getByRole("button", { name: "Turn off two-factor" }).click();
        await page.locator("#mfa-settings-password").fill(NEW_PASSWORD);
        await page.locator("#mfa-settings-code").fill(codes[2]);
        await page.getByRole("button", { name: "Turn off", exact: true }).click();
        await expect(page.getByTestId("mfa-settings-error")).toContainText("That didn't match.");
        await w.design(page, "turn off, wrong code");
        await page.locator("#mfa-settings-code").fill(fresh[0]);
        await page.getByRole("button", { name: "Turn off", exact: true }).click();
        await expect(page.getByTestId("mfa-notice")).toHaveText("Two-factor sign-in is off.");
        await expect(page.getByTestId("mfa-status")).toHaveText("Off");
        await signOut(page);
        await submitSignIn(page, drew.email, NEW_PASSWORD);
        await expectHome(page, drew);
      },
      { expect: [{ path: "/api/v1/mfa/disable", status: 400 }] },
    );
  });

  // ── Sessions and alerts (Ellis) ──────────────────────────────────────
  await w.group([], async () => {
    const ellis = person("Ellis");
    const first = await w.openTab(await w.openBrowser(nextAddress()));
    const second = await w.openTab(await w.openBrowser("203.0.113.25"));
    const others = first.getByTestId("session-item").filter({ hasNotText: "This device" });
    const signInSecond = async () => {
      await visit(second, "/sign-in");
      await submitSignIn(second, ellis.email, PASSWORD);
      await expectHome(second, ellis);
    };

    await w.step(
      S.newDevice,
      async () => {
        await joinAs(first, ellis);
        await w.designWhileLoading(first, "/security", "/api/v1/sessions", "Loading sessions");
        await expect(first.getByTestId("session-item")).toHaveCount(1);
        await expect(first.getByTestId("alerts-empty")).toBeVisible();
        await signInSecond();
        await first.reload();
        const alert = first.getByTestId("alert-item");
        await expect(alert).toHaveCount(1);
        await expect(alert).toContainText(/New sign-in from Chrome on \w+/);
        await expect(alert).toContainText("203.0.113.0/24");
        await expect(alert).not.toContainText("203.0.113.25");
        await expect(alert).toHaveAttribute("data-read", "false");
        await expect(first.getByTestId("session-item")).toHaveCount(2);
        await expect(first.getByText("This device", { exact: true })).toHaveCount(1);
        await expect(others).toContainText("203.0.113.0/24");
        await w.design(first, "two sessions, one alert");
        await first.getByRole("button", { name: "Mark all as read" }).click();
        await expect(alert).toHaveAttribute("data-read", "true");
        // The new browser isn't told about itself in its Inbox.
        await visit(second, "/inbox");
        await expect(second.locator("main [aria-busy=false]")).toBeVisible();
        await expect(second.getByTestId("demo-inbox-message")).toHaveCount(0);
        await visit(second, "/dashboard");
        await expectHome(second, ellis);

        await first.getByRole("button", { name: "Sign out and forget other browsers" }).click();
        await expect(first.getByTestId("sessions-notice")).toHaveText("Other browsers were signed out and forgotten. The next time one signs in, it counts as new.");
        await expect(first.getByTestId("session-item")).toHaveCount(1);
        await memberNav(second).getByRole("link", { name: "Security" }).click();
        await expectSignedOut(second);
        await first.reload();
        await expect(first.getByTestId("session-item")).toHaveCount(1);
      },
      { expect: SESSION_OVER },
    );

    await w.step(
      S.endOne,
      async () => {
        await signInSecond();
        // A list that can't be loaded says so and can be tried again.
        await first.route("**/api/v1/sessions", (route) =>
          route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "error", description: "The service is busy. Please try again.", data: null }) }),
        );
        await first.reload();
        const problem = first.locator("#sessions").getByRole("alert");
        await expect(problem).toContainText("The service is busy.");
        await w.design(first, "sessions can't be loaded");
        await first.unroute("**/api/v1/sessions");
        await problem.getByRole("button", { name: "Try again" }).click();
        await expect(first.getByTestId("session-item")).toHaveCount(2);
        await others.getByRole("button", { name: /^Sign out / }).click();
        await expect(first.getByTestId("sessions-notice")).toHaveText("That device was signed out.");
        await expect(first.getByTestId("session-item")).toHaveCount(1);
        await second.reload();
        await expectSignedOut(second);
        await first.getByRole("button", { name: "Sign out this device" }).click();
        await expectSignedOut(first);
        const names = await cookieNames(first.context());
        expect(names.filter((name) => ["sc_at", "sc_rt", "sc_signed_in"].includes(name))).toEqual([]);
        await visit(first, "/security");
        await expectSignedOut(first);
      },
      { expect: [...SESSION_OVER, { path: "/api/v1/sessions", status: 503 }] },
    );
  });

  // ── Lockout (Finley) ─────────────────────────────────────────────────
  await w.group([], async () => {
    const finley = person("Finley");
    const page = await w.openTab(await w.openBrowser(nextAddress()));
    await w.step(
      S.lock,
      async () => {
        await joinAs(page, finley);
        await signOut(page);
        const answers = [];
        for (const password of [...Array<string>(5).fill(WRONG_PASSWORD), PASSWORD]) {
          const response = await submitSignIn(page, finley.email, password);
          await expect(page.getByTestId("sign-in-error")).toHaveText(SIGN_IN_FAILURE);
          answers.push(JSON.stringify([response.status(), await response.json()]));
        }
        expect(new Set(answers).size).toBe(1);
        expect(answers[0]).toContain("[401,");
        await resetPassword(page, finley.email, NEW_PASSWORD);
        await submitSignIn(page, finley.email, NEW_PASSWORD);
        await expectHome(page, finley);
        await openSecurity(page);
        const alerts = page.getByTestId("alert-item");
        await expect(alerts.filter({ hasText: "Sign-in locked for 15 minutes" })).toHaveCount(1);
        await expect(alerts.filter({ hasText: "Your password was changed" })).toHaveCount(1);
        await w.design(page, "lock and password alerts");
      },
      { expect: [SIGN_IN_401] },
    );
  });

  // ── Staff ────────────────────────────────────────────────────────────
  const apps = new Map<string, Authenticator>();
  const staffMfaApi = "/api/v1/staff/auth/mfa";
  await w.group([], async () => {
    const pages = new Map<string, Page>();

    await w.step(S.staffFirst, async () => {
      for (const { role, name, email, password } of staff) {
        const page = await w.openTab(await w.openBrowser(nextAddress()));
        pages.set(role, page);
        await visit(page, "/staff");
        await expect(page).toHaveURL(/\/staff\/sign-in$/);
        await expectAuthLayout(page, viewport);
        await expect(page.locator('main a[href="/sign-up"], main a[href="/forgot-password"]')).toHaveCount(0);
        await w.design(page);
        expect((await submitStaffSignIn(page, email, password)).status()).toBe(200);
        await expect(page).toHaveURL(/\/staff\/setup-mfa$/);
        await visit(page, "/staff");
        await expect(page).toHaveURL(/\/staff\/sign-in$/);
        expect((await page.request.get("/api/v1/staff/me")).status()).toBe(401);
        await visit(page, "/staff/setup-mfa");
        await expect(page).toHaveURL(/\/staff\/setup-mfa$/);
        await w.design(page);
        await page.getByRole("button", { name: "Show the QR code" }).click();
        await expect(page.getByTestId("mfa-qr")).toBeVisible();
        const app = new Authenticator(await page.getByTestId("mfa-key").innerText());
        apps.set(role, app);
        await w.design(page, "QR code and key");
        await confirmSetup(page, await app.next(page));
        await recoveryCodes(page);
        await w.design(page, "recovery codes");
        await page.getByRole("button", { name: "Continue to staff home" }).click();
        await expectStaffHome(page, name, ROLE_LABELS[role]);
        await expect(page.locator("main a")).toHaveCount(0);
        await ready(page);
        await w.design(page);
      }
      await w.designWhileLoading(pages.get("teller")!, "/staff", "/api/v1/staff/me", "Loading your staff profile");
    });

    await w.step(
      S.staffAgain,
      async () => {
        const { name, email, password } = staff.find((s) => s.role === "support")!;
        const page = pages.get("support")!;
        await page.getByRole("button", { name: "Sign out" }).click();
        await expect(page).toHaveURL(/\/staff\/sign-in$/);
        await ready(page);
        expect((await cookieNames(page.context())).filter((cookie) => cookie.startsWith("sc_staff"))).toEqual([]);
        expect((await submitStaffSignIn(page, email, WRONG_PASSWORD)).status()).toBe(401);
        await expect(page.getByTestId("sign-in-error")).toHaveText(SIGN_IN_FAILURE);
        await w.design(page, "failed sign-in");
        expect((await submitStaffSignIn(page, email, password)).status()).toBe(200);
        await expect(page).toHaveURL(/\/staff\/mfa$/);
        await ready(page);
        await w.design(page);
        expect((await enterCode(page, apps.get("support")!.wrong(), staffMfaApi)).status()).toBe(400);
        await expect(page.getByTestId("mfa-error")).toContainText("That code didn't work.");
        expect((await enterCode(page, await apps.get("support")!.next(page), staffMfaApi)).status()).toBe(200);
        await expectStaffHome(page, name, "Support");
      },
      { expect: [{ path: "/api/v1/staff/auth/sign-in", status: 401 }, { path: staffMfaApi, status: 400 }] },
    );

    await w.step(S.wrongArea, async () => {
      const staffPage = pages.get("support")!;
      await visit(staffPage, "/dashboard");
      await expect(staffPage).toHaveURL(/\/sign-in\?redirectTo=%2Fdashboard$/);
      await visit(staffPage, "/security");
      await expect(staffPage).toHaveURL(/\/sign-in\?redirectTo=%2Fsecurity$/);
      await visit(staffPage, "/staff");
      await expectStaffHome(staffPage, "Sam Walkthrough", "Support");

      const gray = person("Gray");
      const memberPage = await w.openTab(await w.openBrowser(nextAddress()));
      await joinAs(memberPage, gray);
      for (const path of ["/staff", "/staff/mfa", "/staff/setup-mfa"]) {
        await visit(memberPage, path);
        await expect(memberPage).toHaveURL(/\/staff\/sign-in$/);
      }
      await visit(memberPage, "/dashboard");
      await expectHome(memberPage, gray);
    });
  });

  await w.group([S.staffFirst], async () => {
    await w.step(S.both, async () => {
      const harper = person("Harper");
      const { name, email, password } = staff.find((s) => s.role === "teller")!;
      const app = apps.get("teller")!;
      const context = await w.openBrowser(nextAddress());
      const memberTab = await w.openTab(context);
      const staffTab = await w.openTab(context);
      const signInStaff = async () => {
        await visit(staffTab, "/staff/sign-in");
        await submitStaffSignIn(staffTab, email, password);
        await expect(staffTab).toHaveURL(/\/staff\/mfa$/);
        expect((await enterCode(staffTab, await app.next(staffTab), staffMfaApi)).status()).toBe(200);
        await expectStaffHome(staffTab, name, "Teller");
      };
      await joinAs(memberTab, harper);
      await signInStaff();
      // Both access tokens run out: each side refreshes its own session.
      for (const cookie of ["sc_at", "sc_staff_at"]) await context.clearCookies({ name: cookie });
      await Promise.all([memberTab.reload(), staffTab.reload()]);
      await expectHome(memberTab, harper);
      await expectStaffHome(staffTab, name, "Teller");

      await staffTab.getByRole("button", { name: "Sign out" }).click();
      await expect(staffTab).toHaveURL(/\/staff\/sign-in$/);
      await memberTab.reload();
      await expectHome(memberTab, harper);

      await signInStaff();
      await signOut(memberTab);
      await staffTab.reload();
      await expectStaffHome(staffTab, name, "Teller");
      await visit(memberTab, "/dashboard");
      await expectSignedOut(memberTab);
    }, { expect: [{ path: "/api/v1/members/me", status: 401 }, { path: "/api/v1/accounts", status: 401 }, { path: "/api/v1/staff/me", status: 401 }] });
  });

  w.finish();
});
