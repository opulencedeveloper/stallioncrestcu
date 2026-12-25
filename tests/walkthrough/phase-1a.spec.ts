import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  cookieNames,
  expectAuthLayout,
  expectBalances,
  expectHome,
  expectSignUpStep,
  fillSignUp,
  fillSignUpStep,
  newSsn,
  openMembership,
  pressContinue,
  SIGN_UP_STEPS,
  type Application,
  focusStop,
  followEach,
  pathOf,
  PASSWORD,
  ready,
  requestsDuring,
  signOut,
  submitCode,
  submitSignIn,
  submitSignUp,
  visit,
  type FocusStop,
  type Person,
} from "./actions";
import { codeIn, codeSentTo, emailsTo, expectCodeNowhere } from "./mailbox";
import { settle, Walkthrough } from "./support";
import { siteNotice } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

// Phase 1A browser regression (PROJECT_SPEC.md, architecture.md §10): uses
// everything built in 1A like a real visitor, from the landing page to the
// database and back. Every step must end with zero unexpected console
// errors and zero CSP violations, and every page document is checked for
// its security headers. Results go to WALKTHROUGH_RESULTS_FILE.
//
// What can't be waited for in a browser (10-minute code expiry, 30-minute
// idle and 12-hour absolute timeouts, refresh-token reuse) is covered by the
// API and unit tests.


const S = {
  landing: "Landing page: footer line, no \"demo\", no regulator terms, noindex",
  everyPage: "Every page: noindex, security headers, a fresh CSP nonce per load, footer line in view and uncovered, no \"demo\", no regulator terms",
  header: "Header links open real pages and Back returns",
  menu: "Mobile menu links open real pages and Back returns (desktop: no menu button, every link is in the header)",
  footer: "Footer links open real pages and Back returns",
  buttons: "Landing page buttons and questions work, and the footer line has nothing to dismiss or follow",
  authLinks: "Links between the sign-in and sign-up pages and the logo work",
  notFound: "Unknown URLs and the removed about and inbox addresses show the styled not-found page",
  emptyForm: "Sign-up: the empty form shows an error on every required field and sends nothing",
  badFields: "Sign-up: bad email, non-fictional phone, under-18 date, short password and unchecked terms each show their own error and send nothing",
  signUp: "Sign up with valid fake data",
  inbox: "The code is in the email, and not on the page, in its source, in the answer or in what the browser keeps",
  wrongCode: "Verify: a wrong code shows the generic message",
  resend: "Verify: resend is disabled with a countdown, then sends a new code by email",
  verify: "Verify with the new code and land on member home (greeting, Member number, checking $0.00 and savings $0.00)",
  signedInPages: "Signed in: only the footer line, no public footer; the sign-in and sign-up pages redirect to member home",
  signOut: "Sign out",
  redirectTo: "Signed-out member home goes to sign-in with redirectTo, and signing in returns to the original page",
  openRedirect: "A redirectTo of //evil.example or https://evil.example lands on member home",
  sameMessage: "A wrong password and an unknown email show exactly the same message",
  existingEmail: "Sign up again with a verified email: same success screen, and the email is a notice with no code",
  unverified: "An unverified member who signs in is sent to verify, with a new code by email",
  refresh: "Access token gone, page reloaded: the silent refresh keeps the session",
  twoTabs: "Two tabs reloading at once without an access token both stay signed in",
  twoMembers: "Two members in two browsers: neither sees the other's messages, name or Member number",
  copiedCookie: "A member's copied access cookie shows nothing of theirs after they sign out",
  csrfHeader: "CSRF: a write without the CSRF header is refused (403) with the friendly message",
  otherOrigin: "CSRF: writes from another origin (a second local port) are refused and change nothing",
  keyboard: "Keyboard only: skip link, then sign in with Tab and Enter, focus always visible",
  keyboardLanding: "Keyboard only: every stop on the landing page shows its focus",
  rateLimit: "Repeated sign-in attempts hit the rate limit and show the Too many attempts message",
} as const;

const SIGN_IN_FAILURE = "Email or password is incorrect.";
const VERIFY_FAILURE = "That code is incorrect or has expired. Check it, or request a new code.";
const PUBLIC_PAGES = ["/", "/sign-in", "/sign-up", "/verify-email"];
// In the header, the menu and the footer, in this order (Phase 7A).
const PUBLIC_LINKS = ["/accounts-and-rates", "/features", "/security-center", "/help"];
// What a step that removes or revokes the access token sets out to cause.
const EXPIRED_TOKEN = ["/members/me", "/accounts", "/notifications/unread-count"].map((path) => ({ path: `/api/v1${path}`, status: 401 }));

test("phase 1A walkthrough", async ({ browser }, info) => {
  const viewport = info.project.use.viewport!;
  const isDesktop = viewport.width >= 1200;
  const run = `${info.project.name}.${Date.now()}`;
  const avery: Person = { firstName: "Avery", lastName: "Walkthrough", email: `avery.${run}@example.com` };
  const blake: Person = { firstName: "Blake", lastName: "Otherperson", email: `blake.${run}@example.com` };

  const w = new Walkthrough(
    browser,
    info,
    { phase: "1A", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport },
    Object.values(S),
  );

  // ── Public pages ─────────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await w.openTab(await w.openBrowser());

    await w.step(S.landing, async () => {
      expect((await visit(page, "/"))?.status()).toBe(200);
      expect(page.viewportSize()).toEqual(viewport);
      await expect(page.getByTestId("site-notice")).toHaveText(siteNotice);
      await expect(page.getByTestId("site-notice")).toBeInViewport({ ratio: 0.95 });
      await expect(page.getByTestId("site-notice").getByRole("button")).toHaveCount(0);
      await w.design(page);
      const robots = await page.request.get("/robots.txt");
      expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);
    });

    await w.step(S.everyPage, async () => {
      const nonces = new Set<string>();
      for (const path of [...PUBLIC_PAGES, "/"]) {
        const response = await visit(page, path);
        expect(response?.status(), path).toBe(200);
        nonces.add(/'nonce-([^']+)'/.exec(response!.headers()["content-security-policy"])![1]);
        await w.design(page);
      }
      expect(nonces.size).toBe(PUBLIC_PAGES.length + 1);
    });

    await w.step(S.header, async () => {
      await visit(page, "/");
      const followed = await followEach(w, page, page.locator("header a:visible"));
      if (isDesktop) expect(followed).toEqual(["/", ...PUBLIC_LINKS, "/sign-in", "/sign-up"]);
      // On a phone the bar holds the wordmark; the rest is in the menu.
      else expect(followed).toEqual(["/"]);
    });

    await w.step(S.menu, async () => {
      await visit(page, "/");
      const openMenu = page.getByRole("button", { name: "Open menu" });
      if (isDesktop) {
        await expect(openMenu).toBeHidden();
        return;
      }
      await openMenu.click();
      await expect(page.getByRole("navigation", { name: "Menu" })).toBeVisible();
      await w.design(page, "menu open");
      await page.getByRole("button", { name: "Close menu" }).click();
      await expect(page.getByRole("navigation", { name: "Menu" })).toBeHidden();
      const followed = await followEach(w, page, page.locator("#public-menu a"), async () => {
        await openMenu.click();
        await expect(page.getByRole("navigation", { name: "Menu" })).toBeVisible();
      });
      expect(followed).toEqual([...PUBLIC_LINKS, "/sign-in", "/sign-up"]);
    });

    await w.step(S.footer, async () => {
      await visit(page, "/");
      // The support email opens the mail app, not a page: checked, not followed.
      await expect(page.locator('footer a[href^="mailto:"]')).toHaveAttribute("href", `mailto:${BRAND.SUPPORT_EMAIL}`);
      const followed = await followEach(w, page, page.locator('footer a:not([href^="mailto:"])'));
      expect(followed).toEqual(["/", ...PUBLIC_LINKS, "/sign-in", "/sign-up"]);
    });

    await w.step(S.buttons, async () => {
      await visit(page, "/");
      await expect(page.locator('main a[href^="mailto:"]')).toHaveAttribute("href", `mailto:${BRAND.SUPPORT_EMAIL}`);
      expect(await followEach(w, page, page.locator('main a:not([href^="mailto:"])'))).toEqual(["/sign-up", "/sign-in", ...PUBLIC_LINKS, "/sign-up", "/sign-in"]);
      await expect(page.getByTestId("site-notice").locator("a, button")).toHaveCount(0);
      // Three short questions, each with its answer in view (Phase 7A: they no
      // longer open and close here; the Help page's do, phase-7a step 6).
      const questions = page.locator("#questions").getByRole("heading", { level: 3 });
      await expect(questions).toHaveCount(3);
      for (const question of await questions.all()) {
        await question.scrollIntoViewIfNeeded();
        await expect(question).toBeVisible();
        expect((await question.locator("xpath=following-sibling::p").innerText()).length).toBeGreaterThan(40);
      }
    });

    await w.step(S.authLinks, async () => {
      for (const path of ["/sign-in", "/sign-up", "/verify-email"]) {
        await visit(page, path);
        await expectAuthLayout(page, viewport);
      }
      await visit(page, "/sign-in");
      await page.locator("main").getByRole("link", { name: "Open an account" }).click();
      await expect(page.getByRole("heading", { name: "Open a membership" })).toBeVisible();
      await page.locator("main").getByRole("link", { name: "Sign in" }).click();
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
      await page.locator('a[aria-label="Tavren Holt home"]:visible').click();
      await expect.poll(() => pathOf(page)).toBe("/");
    });

    await w.step(
      S.notFound,
      async () => {
        for (const gone of ["/about-this-demo", "/demo-inbox", "/inbox", "/no-such-page"]) {
          expect((await visit(page, gone))?.status(), gone).toBe(404);
          await expect(page.getByTestId("not-found")).toBeVisible();
        }
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
        await w.design(page);
        await page.getByTestId("not-found").getByRole("link").first().click();
        await expect.poll(() => pathOf(page)).toBe("/");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      },
      { expect: ["/about-this-demo", "/demo-inbox", "/inbox", "/no-such-page"].map((path) => ({ path, status: 404 })) },
    );
  });

  // ── Sign-up form checks ──────────────────────────────────────────────
  await w.group([], async () => {
    const page = await w.openTab(await w.openBrowser());
    const helper = (field: string) => page.locator(`#sign-up-${field}-helper-text`);
    const invalid = page.locator('form [aria-invalid="true"], form [data-invalid="true"]');

    await w.step(S.emptyForm, async () => {
      await visit(page, "/sign-up");
      await expect(page.locator("main")).toContainText("Have your Social Security number ready, and an email address where you can receive your code.");
      // A submit before the page's scripts are ready must never put what was
      // typed in the address bar.
      expect(await page.locator("form").evaluate((form: HTMLFormElement) => form.method)).toBe("post");
      const steps: { shown: () => Promise<void>; wrong: number }[] = [
        {
          wrong: 5,
          shown: async () => {
            await expect(helper("firstName")).toHaveText("First name is required");
            await expect(helper("lastName")).toHaveText("Last name is required");
            await expect(helper("dateOfBirth")).toHaveText("Enter your date of birth");
            await expect(helper("ssn")).toHaveText("Enter all 9 digits");
            await expect(page.locator("#sign-up-citizenship-error")).toHaveText("Choose your citizenship");
          },
        },
        {
          wrong: 6,
          shown: async () => {
            await expect(helper("email")).toHaveText("Enter a valid email address");
            await expect(helper("phone")).toHaveText("Phone is required");
            await expect(helper("address-line1")).toHaveText("Street address is required");
            await expect(helper("address-city")).toHaveText("City is required");
            await expect(helper("address-state")).toHaveText("Choose a US state");
            await expect(helper("address-zip")).toHaveText("ZIP code must be 5 digits");
          },
        },
        {
          wrong: 2,
          shown: async () => {
            await expect(page.locator("#sign-up-employmentStatus-error")).toHaveText("Choose your employment status");
            await expect(page.locator("#sign-up-eligibility-error")).toHaveText("Choose how you're eligible to join");
          },
        },
        { wrong: 1, shown: async () => expect(helper("password")).toHaveText("Password must be at least 12 characters") },
        {
          wrong: 2,
          shown: async () => {
            await expect(page.locator("#sign-up-acceptTerms-error")).toHaveText("Confirm that your details are correct");
            await expect(page.locator("#sign-up-acceptElectronicDocuments-error")).toHaveText("Agree to receive documents electronically");
          },
        },
      ];
      const good = { ...avery, dateOfBirth: "1990-04-12", ssn: newSsn(page), citizenship: "US citizen", phone: "212-555-0142", employment: "Retired", eligibility: "A family member belongs", password: PASSWORD };
      const sent = await requestsDuring(page, /\/api\/v1\/auth\/sign-up/, async () => {
        for (const [index, { shown, wrong }] of steps.entries()) {
          const step = index + 1;
          await expectSignUpStep(page, step);
          await expect(page.locator('input[type="file"]')).toHaveCount(0);
          await (step < 5 ? pressContinue(page) : openMembership(page));
          await shown();
          await expect(invalid).toHaveCount(wrong);
          await w.design(page, `step ${step} errors`);
          await fillSignUpStep(page, step, good);
          if (step < 5) await pressContinue(page);
        }
      });
      expect(sent).toEqual([]);
    });

    await w.step(S.badFields, async () => {
      const under18 = `${new Date().getUTCFullYear() - 17}-01-15`;
      const cases: { step: number; field: string; bad: Partial<Application>; message: string }[] = [
        { step: 1, field: "dateOfBirth", bad: { dateOfBirth: under18 }, message: "You must be at least 18" },
        { step: 2, field: "email", bad: { email: "not-an-email" }, message: "Enter a valid email address" },
        { step: 4, field: "password", bad: { password: "short" }, message: "Password must be at least 12 characters" },
      ];
      const sent = await requestsDuring(page, /\/api\/v1\/auth\/sign-up/, async () => {
        await visit(page, "/sign-up");
        await fillSignUp(page, avery);
        for (const { step, field, bad, message } of cases) {
          await page.getByRole("button", { name: `Edit ${SIGN_UP_STEPS[step - 1]}` }).click();
          await fillSignUpStep(page, step, bad);
          await pressContinue(page);
          await expect(helper(field)).toHaveText(message);
          await expect(invalid).toHaveCount(1);
          await fillSignUpStep(page, step, { ...avery, dateOfBirth: "1990-04-12", phone: "212-555-0142", password: PASSWORD });
          await pressContinue(page);
          await expectSignUpStep(page, 5);
        }
        for (const [label, field, message] of [
          ["I confirm the details I've entered are correct.", "acceptTerms", "Confirm that your details are correct"],
          ["I agree to receive documents electronically.", "acceptElectronicDocuments", "Agree to receive documents electronically"],
        ]) {
          await page.getByLabel(label).uncheck();
          await openMembership(page);
          await expect(page.locator(`#sign-up-${field}-error`)).toHaveText(message);
          await expect(invalid).toHaveCount(1);
          await page.getByLabel(label).check();
        }
        await settle(page);
      });
      expect(sent).toEqual([]);
      await expect(page).toHaveURL(/\/sign-up$/);
    });
  });

  // ── Sign-up, verification, sign-in (Avery) ───────────────────────────
  let successScreen = "";
  await w.group([], async () => {
    const context = await w.openBrowser();
    const page = await w.openTab(context);
    let signUpAnswer = "";
    let firstCode = "";
    let newCode = "";

    await w.step(S.signUp, async () => {
      await visit(page, "/sign-up");
      await fillSignUp(page, avery);
      const answers: Promise<string>[] = [];
      page.on("response", (response) => {
        if (new URL(response.url()).pathname === "/api/v1/auth/sign-up") answers.push(response.text());
      });
      successScreen = await submitSignUp(page, avery);
      signUpAnswer = (await Promise.all(answers)).join();
      await w.design(page, "code sent");
    });

    await w.step(S.inbox, async () => {
      const messages = await emailsTo(avery.email);
      expect(messages).toHaveLength(1);
      firstCode = codeIn(messages[0]);
      expect(messages[0].text.trim().endsWith(siteNotice)).toBe(true);
      expect([signUpAnswer.includes("isEmailSent"), signUpAnswer.includes(firstCode)]).toEqual([true, false]);
      await expectCodeNowhere(page, firstCode);
    });

    await w.step(
      S.wrongCode,
      async () => {
        await submitCode(page, String((Number(firstCode) + 1) % 1_000_000).padStart(6, "0"));
        await expect(page.locator("main").getByRole("alert")).toHaveText(VERIFY_FAILURE);
        await w.design(page, "wrong code");
      },
      { expect: [{ path: "/api/v1/auth/verify-email", status: 400 }] },
    );

    await w.step(
      S.resend,
      async () => {
        const waiting = page.getByRole("button", { name: /^Send a new code in \d+ s$/ });
        await expect(waiting).toBeDisabled();
        const seconds = async () => Number(/in (\d+) s/.exec(await waiting.innerText())![1]);
        const first = await seconds();
        expect(first).toBeLessThanOrEqual(60);
        await expect.poll(seconds).toBeLessThan(first);
        const resend = page.getByRole("button", { name: "Send a new code", exact: true });
        await expect(resend).toBeEnabled({ timeout: 90_000 });
        const askedAt = Date.now();
        await resend.click();
        await expect(page.locator("main").getByRole("status")).toContainText("we sent it a new code");
        await expect(waiting).toBeDisabled();
        newCode = await codeSentTo(avery.email, "verification_code", askedAt);
        expect(newCode === firstCode).toBe(false);
        expect(await emailsTo(avery.email)).toHaveLength(2);
        // The old code stopped working the moment the new one was made.
        await submitCode(page, firstCode);
        await expect(page.locator("main").getByRole("alert")).toHaveText(VERIFY_FAILURE);
      },
      { expect: [{ path: "/api/v1/auth/verify-email", status: 400 }] },
    );

    await w.step(S.verify, async () => {
      await submitCode(page, newCode);
      await expectHome(page, avery);
      await expect(page.locator("main")).toContainText("Member number");
      await expectBalances(page, { checking: "$0.00", savings: "$0.00" });
      await w.design(page);
      const session = (await context.cookies()).filter((c) => ["sc_at", "sc_rt"].includes(c.name));
      expect(session.map((c) => [c.name, c.httpOnly, c.sameSite]).sort()).toEqual([["sc_at", true, "Strict"], ["sc_rt", true, "Strict"]]);
    });

    await w.step(S.signedInPages, async () => {
      // Owner, Phase 5A review: signed-in pages show only the footer line, so
      // there is no public footer, and no link to sign in or open an account,
      // to follow from here (until then this step followed the footer's).
      await expect(page.locator("footer")).toHaveCount(0);
      await expect(page.locator('a[href="/sign-in"], a[href="/sign-up"]')).toHaveCount(0);
      await expect(page.getByTestId("site-notice")).toHaveText(siteNotice);
      for (const path of ["/sign-in", "/sign-up"]) {
        await visit(page, path);
        await expectHome(page, avery);
      }
      await w.designWhileLoading(page, "/dashboard", "/api/v1/members/me", "Loading your profile");
      await expectHome(page, avery);
    });

    await w.step(S.signOut, async () => {
      await signOut(page);
      const names = await cookieNames(context);
      expect(names.filter((name) => ["sc_at", "sc_rt", "sc_signed_in"].includes(name))).toEqual([]);
    });

    await w.step(S.redirectTo, async () => {
      await visit(page, "/dashboard?from=walkthrough");
      await expect(page).toHaveURL(/\/sign-in\?redirectTo=%2Fdashboard%3Ffrom%3Dwalkthrough$/);
      await submitSignIn(page, avery.email, PASSWORD);
      await expectHome(page, avery);
      expect(pathOf(page)).toBe("/dashboard?from=walkthrough");
      await signOut(page);
    });

    await w.step(S.openRedirect, async () => {
      const left = await requestsDuring(page, /evil\.example/, async () => {
        for (const target of ["//evil.example", "https://evil.example"]) {
          await visit(page, `/sign-in?redirectTo=${encodeURIComponent(target)}`);
          await submitSignIn(page, avery.email, PASSWORD);
          await expectHome(page, avery);
          expect(pathOf(page)).toBe("/dashboard");
          await signOut(page);
        }
      });
      // The address itself appears as our own page's query, nowhere else.
      expect(left.filter((request) => !request.endsWith(" /sign-in"))).toEqual([]);
    });

    await w.step(
      S.sameMessage,
      async () => {
        await visit(page, "/sign-in");
        const answers = [];
        for (const [email, password] of [[avery.email, "not the right password"], [`nobody.${run}@example.com`, PASSWORD]]) {
          const response = await submitSignIn(page, email, password);
          const shown = page.getByTestId("sign-in-error");
          await expect(shown).toHaveText(SIGN_IN_FAILURE);
          answers.push({ status: response.status(), body: await response.json(), shown: await shown.innerText() });
        }
        expect(answers[1]).toEqual(answers[0]);
        await expect(page).toHaveURL(/\/sign-in$/);
        await w.design(page, "failed sign-in");
      },
      { expect: [{ path: "/api/v1/auth/sign-in", status: 401 }] },
    );
  });

  await w.group([S.verify], async () => {
    const page = await w.openTab(await w.openBrowser());
    await w.step(S.existingEmail, async () => {
      await visit(page, "/sign-up");
      await fillSignUp(page, avery);
      const before = (await emailsTo(avery.email)).length;
      expect(await submitSignUp(page, avery)).toBe(successScreen);
      const messages = await emailsTo(avery.email);
      expect(messages).toHaveLength(before + 1);
      expect(messages[0].text).toContain("already has a membership");
      expect(/\d{6}/.test(messages[0].text)).toBe(false);
    });
  });

  // ── Sessions, isolation, CSRF (Avery and Blake) ──────────────────────
  await w.group([S.verify], async () => {
    const blakeContext = await w.openBrowser();
    const blakePage = await w.openTab(blakeContext);

    await w.step(S.unverified, async () => {
      // Blake applies in one browser, never enters the code, and comes back
      // later from another one.
      const elsewhere = await w.openBrowser();
      const firstTry = await w.openTab(elsewhere);
      await visit(firstTry, "/sign-up");
      await fillSignUp(firstTry, blake);
      await submitSignUp(firstTry, blake);
      const oldCode = await codeSentTo(blake.email, "verification_code");
      await w.closeBrowser(elsewhere);

      await visit(blakePage, "/sign-in");
      // A code sent in the last 60 s is still the valid one (cooldown).
      await blakePage.waitForTimeout(61_000);
      const signedInAt = Date.now();
      await submitSignIn(blakePage, blake.email, PASSWORD);
      await expect(blakePage).toHaveURL(/\/verify-email$/);
      const code = await codeSentTo(blake.email, "verification_code", signedInAt);
      expect(code === oldCode).toBe(false);
      await ready(blakePage);
      await expectCodeNowhere(blakePage, code);
      await submitCode(blakePage, code);
      await expectHome(blakePage, blake);
    });

    const averyContext = await w.openBrowser();
    const averyPage = await w.openTab(averyContext);

    await w.step(
      S.refresh,
      async () => {
        await visit(averyPage, "/sign-in");
        await submitSignIn(averyPage, avery.email, PASSWORD);
        await expectHome(averyPage, avery);
        // The 10-minute access token runs out: drop it, as the browser would.
        await averyContext.clearCookies({ name: "sc_at" });
        await averyPage.reload();
        await expectHome(averyPage, avery);
        expect(await cookieNames(averyContext)).toContain("sc_at");
      },
      { expect: [...EXPIRED_TOKEN] },
    );

    await w.step(
      S.twoTabs,
      async () => {
        const secondTab = await w.openTab(averyContext);
        await visit(secondTab, "/dashboard");
        await expectHome(secondTab, avery);
        const tabs = [averyPage, secondTab];
        const visited: string[] = [];
        for (const tab of tabs) tab.on("framenavigated", (frame) => frame === tab.mainFrame() && visited.push(new URL(frame.url()).pathname));

        // Twice: the second round proves the first one left the session (and
        // its refresh token) usable.
        for (let round = 0; round < 2; round++) {
          await averyContext.clearCookies({ name: "sc_at" });
          // Both tabs ask for the profile at the same moment, so both find
          // the access token gone and both refresh.
          const asked = new Set<Page>();
          let release = () => undefined as void;
          const bothAsked = new Promise<void>((resolve) => (release = resolve));
          for (const tab of tabs) {
            await tab.route("**/api/v1/members/me", async (route) => {
              asked.add(tab);
              if (asked.size === tabs.length) release();
              await bothAsked;
              await route.continue();
            });
          }
          await Promise.all(tabs.map((tab) => tab.reload()));
          await Promise.all(tabs.map((tab) => expectHome(tab, avery)));
          await Promise.all(tabs.map((tab) => settle(tab)));
          await Promise.all(tabs.map((tab) => expectHome(tab, avery)));
          await Promise.all(tabs.map((tab) => tab.unroute("**/api/v1/members/me")));
        }
        // Neither tab was bounced through the sign-in page on the way.
        expect([...new Set(visited)]).toEqual(["/dashboard"]);
        await secondTab.close();
      },
      { expect: [...EXPIRED_TOKEN, { path: "/api/v1/auth/refresh", status: 401 }] },
    );

    await w.step(S.twoMembers, async () => {
      const people = [
        { person: avery, page: averyPage, seen: "", memberNumber: "" },
        { person: blake, page: blakePage, seen: "", memberNumber: "" },
      ];
      for (const entry of people) {
        await visit(entry.page, "/dashboard");
        await expectHome(entry.page, entry.person);
        entry.memberNumber = await entry.page.getByTestId("member-number").innerText();
        entry.seen = await entry.page.locator("body").innerText();
        await visit(entry.page, "/security");
        await expect(entry.page.getByTestId("mfa-status")).toBeVisible();
        entry.seen += await entry.page.locator("body").innerText();
        // What the browser was sent, not only what it drew.
        entry.seen += await entry.page.evaluate(async () => {
          const bodies = await Promise.all(["/api/v1/members/me", "/api/v1/notifications"].map(async (url) => (await fetch(url)).text()));
          return bodies.join("\n");
        });
      }
      const [a, b] = people;
      expect(a.memberNumber === b.memberNumber).toBe(false);
      for (const [mine, other] of [[a, b], [b, a]]) {
        expect(mine.seen.includes(mine.person.firstName)).toBe(true);
        for (const secret of [other.person.email, other.person.firstName, other.person.lastName, other.memberNumber]) {
          expect(mine.seen.includes(secret), `${mine.person.firstName}'s browser shows the other member`).toBe(false);
        }
      }
    });

    await w.step(
      S.copiedCookie,
      async () => {
        await visit(averyPage, "/dashboard");
        await expectHome(averyPage, avery);
        const averyNumber = await averyPage.getByTestId("member-number").innerText();
        const stolen = (await averyContext.cookies()).find((cookie) => cookie.name === "sc_at")!;
        await signOut(averyPage);

        // In Blake's browser, over Blake's own access cookie.
        await blakeContext.addCookies([stolen]);
        await visit(blakePage, "/dashboard");
        await expectHome(blakePage, blake);
        const seenByBlake = await blakePage.locator("body").innerText();
        expect([avery.firstName, averyNumber].filter((text) => seenByBlake.includes(text))).toEqual([]);

        // And alone, in a browser that has nothing else.
        const thief = await w.openBrowser();
        await thief.addCookies([stolen]);
        const thiefPage = await w.openTab(thief);
        await thiefPage.goto("/dashboard");
        await expect(thiefPage.getByRole("heading", { name: "Sign in" })).toBeVisible();
        await ready(thiefPage);
        await expect(thiefPage).toHaveURL(/\/sign-in/);
        const seenByThief = await thiefPage.locator("body").innerText();
        expect([avery.firstName, averyNumber].filter((text) => seenByThief.includes(text))).toEqual([]);
        await w.closeBrowser(thief);
      },
      { expect: [...EXPIRED_TOKEN, { path: "/api/v1/auth/refresh", status: 401 }] },
    );

    await w.step(
      S.csrfHeader,
      async () => {
        await visit(averyPage, "/sign-in");
        await averyPage.route("**/api/v1/auth/sign-in", async (route) => {
          const headers = { ...route.request().headers() };
          delete headers["x-csrf-token"];
          await route.continue({ headers });
        });
        const response = await submitSignIn(averyPage, avery.email, PASSWORD);
        expect(response.status()).toBe(403);
        await expect(averyPage.getByTestId("sign-in-error")).toHaveText("This request was refused for your security. Reload the page and try again.");
        await averyPage.unroute("**/api/v1/auth/sign-in");
        expect(await cookieNames(averyContext)).not.toContain("sc_at");
        // Doing what the message says works.
        await visit(averyPage, "/sign-in");
        await submitSignIn(averyPage, avery.email, PASSWORD);
        await expectHome(averyPage, avery);
      },
      { expect: [{ path: "/api/v1/auth/sign-in", status: 403 }] },
    );

    await w.step(
      S.otherOrigin,
      async () => {
        const origin = new URL(info.project.use.baseURL!).origin;
        const other = http.createServer((_req, res) => {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end(`<!doctype html><html lang="en"><head><title>Another site</title><link rel="icon" href="data:,"></head><body><form method="post" action="${origin}/api/v1/auth/sign-out"><button>Go</button></form></body></html>`);
        });
        await new Promise<void>((resolve) => other.listen(0, "localhost", resolve));
        const otherPage = await w.openTab(averyContext);
        try {
          await otherPage.goto(`http://localhost:${(other.address() as AddressInfo).port}/`);
          const target = `${origin}/api/v1/auth/sign-out`;
          // A script's request: localhost ports count as one site, so the
          // browser does attach Avery's cookies. The server must refuse it.
          // Our Cross-Origin-Resource-Policy hides even the refusal from the
          // other page, so the answer is read from the DevTools protocol.
          const cdp = await averyContext.newCDPSession(otherPage);
          await cdp.send("Network.enable");
          let sentAccessCookie = false;
          const answered = new Promise<number>((resolve) => cdp.on("Network.responseReceivedExtraInfo", (event) => resolve(event.statusCode)));
          cdp.on("Network.requestWillBeSentExtraInfo", (event) => {
            sentAccessCookie ||= event.associatedCookies.some((c) => c.cookie.name === "sc_at" && c.blockedReasons.length === 0);
          });
          const outcome = await otherPage.evaluate(
            (url) => fetch(url, { method: "POST", mode: "no-cors", credentials: "include", body: "{}" }).then(() => "readable", () => "blocked"),
            target,
          );
          expect(outcome).toBe("blocked");
          expect(await answered).toBe(403);
          expect(sentAccessCookie).toBe(true);
          await cdp.detach();
          // A plain form post.
          const [posted] = await Promise.all([otherPage.waitForResponse((r) => r.url() === target), otherPage.getByRole("button", { name: "Go" }).click()]);
          expect(posted.status()).toBe(403);
          await otherPage.waitForLoadState("load");
        } finally {
          await otherPage.close();
          await new Promise((resolve) => other.close(resolve));
        }
        // Avery is still signed in.
        await averyPage.reload();
        await expectHome(averyPage, avery);
      },
      { expect: [{ path: "/api/v1/auth/sign-out", status: 403 }, { path: "/api/v1/auth/sign-out", status: "net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin" }] },
    );
  });

  // ── Keyboard only ────────────────────────────────────────────────────
  await w.group([S.verify], async () => {
    const page = await w.openTab(await w.openBrowser());
    const problems = (stops: FocusStop[]) => stops.filter((stop) => stop.problem).map((stop) => `${stop.what}: ${stop.problem}`);
    const tabTo = async (done: (stop: FocusStop) => boolean, stops: FocusStop[]) => {
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press("Tab");
        const stop = await focusStop(page);
        if (!stop) continue;
        stops.push(stop);
        if (done(stop)) return;
      }
      throw new Error(`Not reached with Tab; stops: ${stops.map((stop) => stop.what).join(", ")}`);
    };

    await w.step(S.keyboard, async () => {
      await visit(page, "/sign-in");
      const stops: FocusStop[] = [];
      await tabTo(() => true, stops);
      expect(stops[0].what).toBe('a "Skip to main content"');
      await page.keyboard.press("Enter");
      // Past the header and the brand panel, straight into the page.
      await tabTo(() => true, stops);
      expect(stops[1].insideMain, `after the skip link: ${stops[1].what}`).toBe(true);
      if (stops[1].id !== "sign-in-email") await tabTo((stop) => stop.id === "sign-in-email", stops);
      await page.keyboard.type(avery.email);
      await tabTo((stop) => stop.id === "sign-in-password", stops);
      await page.keyboard.type(PASSWORD);
      await tabTo((stop) => stop.what === 'button "Sign in"', stops);
      expect(problems(stops)).toEqual([]);
      await page.keyboard.press("Enter");
      await expectHome(page, avery);
      await tabTo((stop) => stop.what === 'button "Sign out"', stops);
      expect(problems(stops)).toEqual([]);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/sign-in$/);
    });

    await w.step(S.keyboardLanding, async () => {
      await visit(page, "/");
      const stops: FocusStop[] = [];
      await page.keyboard.press("Tab");
      for (let i = 0; i < 60; i++) {
        const stop = await focusStop(page);
        if (stop) stops.push(stop);
        if (stop?.what === 'a "Open an account"' && (await page.evaluate(() => Boolean(document.activeElement?.closest("footer"))))) break;
        await page.keyboard.press("Tab");
      }
      expect(stops.at(-1)?.what).toBe('a "Open an account"');
      // Every link and button of the page: the skip link, the header (the
      // wordmark and the menu button on a phone; the wordmark, four pages and
      // two actions on a desktop), nine in the page and eight in the footer,
      // the support email in each.
      expect(stops.length).toBe(isDesktop ? 25 : 20);
      // And back up, where the sticky bars could cover the focused link.
      for (let i = 0; i < stops.length - 1; i++) {
        await page.keyboard.press("Shift+Tab");
        const stop = await focusStop(page);
        if (stop) stops.push(stop);
      }
      expect(problems(stops)).toEqual([]);
    });
  });

  // ── Last: uses up this client's sign-in attempts ─────────────────────
  await w.group([], async () => {
    const context: BrowserContext = await w.openBrowser();
    const page = await w.openTab(context);
    await w.step(
      S.rateLimit,
      async () => {
        await visit(page, "/sign-in");
        const shown = page.getByTestId("sign-in-error");
        let status = 0;
        for (let attempt = 0; attempt < 21 && status !== 429; attempt++) {
          status = (await submitSignIn(page, `guessing.${run}@example.com`, "not the right password")).status();
          await expect(shown).toHaveText(status === 429 ? "Too many attempts. Please wait a few minutes and try again." : SIGN_IN_FAILURE);
        }
        expect(status).toBe(429);
        await w.design(page, "too many attempts");
      },
      { expect: [{ path: "/api/v1/auth/sign-in", status: 401 }, { path: "/api/v1/auth/sign-in", status: 429 }] },
    );
  });

  w.finish();
});
