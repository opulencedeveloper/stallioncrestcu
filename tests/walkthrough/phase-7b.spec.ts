import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { StaffRole } from "@/lib/server/staff/enum";
import type { DrawnCheck } from "@/types/check-deposit";
import {
  expectHome, expectSignUpStep, fillSignUp, fillSignUpStep, keyboardOn, memberNav, newSsn, openMembership, pathOf, PASSWORD, pressContinue, ready, requestsDuring, signOut, SIGN_UP_STEPS, ssnField, submitCode, submitSignIn, submitSignUp,
  tickConsents, visit, type Person,
} from "./actions";
import { codeSentTo, emailsTo } from "./mailbox";
import { chooseWaiting, drawingOn, expectDrawn, expectSubmitted, getCheck, openDeposit, reviewDeposit, submitCheck } from "./check-actions";
import { addDays, chooseSample, CLOSED, dateOf, expectState, holidayMonday, link, linkedRow, NO_ACCOUNT, NO_MONEY, openLinkedAccounts, pressLink, pressReviewLink, submitExternal, WORKS } from "./external-actions";
import { jobsAt, setClock } from "./payment-actions";
import { Authenticator, confirmSetup, enterCode, expectStaffHome, joinAs, recoveryCodes, submitStaffSignIn } from "./security-actions";
import { settle, Walkthrough } from "./support";
import { expectTitle } from "./transfer-actions";

// Phase 7B browser walkthrough (PROJECT_SPEC.md, design.md §14, architecture.md
// D93 onwards): account opening, linked accounts by routing and account
// number, check deposit with the check the app draws. Runs last, on the clock
// the earlier specs left.

const S = {
  signUp: "Sign-up from start to member Home through all five steps: Back keeps the values, the review shows the number's last 4 only and no password, a reload clears everything",
  number: "The number field: two members open with one specimen number and one with another; five other numbers are refused on the page with nothing sent; dashes, show and hide; the full number is nowhere after sign-up",
  errors: "Each step's errors are announced and take the focus to the first wrong field; under 18; Neither; occupation asked only of people who work",
  declined: "A declined application and a number already in use give the same page, and no membership",
  existing: "An existing email still gets the same success screen, and the notice by email",
  details: "The member's own details page, and the staff view of them, the last 4 only; staff searching by the 9-digit number find nothing and are told why in the existing words",
  finish: "A member without details: the Home card, the page, done, the card gone; a number already in use is refused neutrally",
  link: "Link an account by choosing the bank and by typing its routing number: a real-looking routing number, a wrong shape and two different entries are refused with nothing sent, and the same account again by the server; only the last 4 is ever shown",
  bank: "Money out to and in from accounts linked by number completes, and the three special accounts answer as README.md says",
  check: "Get a check, see its front, back and text version, deposit it; staff review it drawn the same and approve; holds and dates as E5",
  again: "The member types a different amount: approving is refused, the deposit is rejected with a reason; the check is deposited again and staff see the note; a third deposit after approval is refused; a double click, Back and a reload give one deposit",
  noUploads: "No file input, camera or upload on any page; the removed addresses answer 404",
  keyboard: "Keyboard only through sign-up, linking an account and a check deposit, every stop visible",
  narrow: "320 px wide and at 200% text: every new or changed page with the longest names, no sideways scroll; the drawn check can be zoomed",
  header: "The public header is one row at 840, 900, 999, 1000 and 1100 px: the menu button below 1000 px, the page links from there on",
  signedOut: "After sign-out none of the details, linked accounts or checks can be reached",
} as const;

const INCOMPLETE = "Enter all 9 digits";
const REFUSED = "We can't accept this number. Try 123-45-6789, or a number that starts with 912-24.";
const NEITHER = "Online opening is for US citizens and permanent residents.";
const NOT_OPENED = "We can't open your membership online with these details.";

test("phase 7b walkthrough", async ({ browser }, info) => {
  test.setTimeout(45 * 60_000);
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  let lastAddress = 160;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "7B", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));
  const person = (firstName: string): Person => ({ firstName, lastName: "Sevenb", email: `${firstName.toLowerCase()}.${run}@example.com` });

  const juno = person("Juno");
  const staff = { role: StaffRole.Support, name: "Sol Sevenb", email: `sol.${run}@example.com`, password: randomUUID() };
  const teller = { role: StaffRole.Teller, name: "Tess Sevenb", email: `tess.${run}@example.com`, password: randomUUID() };
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify([staff, teller]) } });

  // ── Helpers ──────────────────────────────────────────────────────────
  const SENT = /\/api\/v1\/(auth\/sign-up|members\/me\/details)$/;
  const forms = (number: string) => [number, number.replace(/-/g, "")];
  // Where a number is still in the page, its source or what the tab keeps:
  // the places only, never the number.
  const whereIs = async (page: Page, number: string) => {
    const kept = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, document.cookie, history.state]));
    const places = { text: await page.locator("body").innerText(), source: await page.content(), storage: kept, address: page.url() };
    return Object.entries(places).filter(([, text]) => forms(number).some((form) => text.includes(form))).map(([place]) => place);
  };
  const helper = (page: Page, field: string) => page.locator(`#sign-up-${field}-helper-text`);
  const memberNumber = (page: Page) => page.getByTestId("member-number").innerText();

  // The first sign-in, which sets up two-step sign-in.
  const staffFirstSignIn = async (page: Page, who: typeof staff, role: string) => {
    await visit(page, "/staff/sign-in");
    expect((await submitStaffSignIn(page, who.email, who.password)).status()).toBe(200);
    await expect(page).toHaveURL(/\/staff\/setup-mfa$/);
    await ready(page);
    await page.getByRole("button", { name: "Show the QR code" }).click();
    await expect(page.getByTestId("mfa-qr")).toBeVisible();
    const app = new Authenticator(await page.getByTestId("mfa-key").innerText());
    await confirmSetup(page, await app.next(page));
    await recoveryCodes(page);
    await page.getByRole("button", { name: "Continue to staff home" }).click();
    await expectStaffHome(page, who.name, role);
    return app;
  };
  const signIn = async (page: Page, who: Person & { password: string }) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, who.password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
  };
  const create = (who: Person & { password: string }) => execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  // The API, as this browser asks it.
  const ask = (page: Page, route: string, method = "GET", body?: unknown, key?: string) =>
    page.evaluate(
      async ({ route, method, body, key }) => {
        const token = document.cookie.split("; ").find((part) => /^(__Host-)?sc_csrf=/.test(part))?.split("=")[1] ?? "";
        const headers: Record<string, string> = { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token), ...(key && { "Idempotency-Key": key }) };
        const answer = await fetch(`/api/v1${route}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
        const text = await answer.text();
        const json = (() => {
          try {
            return JSON.parse(text) as { data: Record<string, unknown> | null };
          } catch {
            return { data: null };
          }
        })();
        return { status: answer.status, text, data: json.data };
      },
      { route, method, body, key },
    );

  // ── Opening a membership ─────────────────────────────────────────────
  let junoNumber = "";
  let junoSsn = "";
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.signUp, async () => {
      await visit(page, "/sign-up");
      junoSsn = newSsn(page);
      const answers = { ...juno, dateOfBirth: "1988-02-29", ssn: junoSsn, citizenship: "Permanent resident", phone: "212-555-0142", line2: "Apartment 4B", employment: "Self-employed", occupation: "Carpenter, sole trader", eligibility: "A family member belongs", password: PASSWORD };
      const sent = await requestsDuring(page, SENT, async () => {
        for (const step of [1, 2, 3, 4]) {
          await expectSignUpStep(page, step);
          await w.design(page, `step ${step}`);
          await fillSignUpStep(page, step, answers);
          await w.design(page, `step ${step} filled`);
          await pressContinue(page);
          await expect(page.getByRole("heading", { level: 2, name: SIGN_UP_STEPS[step], exact: true })).toBeFocused();
        }
        await expectSignUpStep(page, 5);
        const review = page.locator("main form");
        await expect(review).toContainText(`•••-••-${junoSsn.slice(-4)}`);
        for (const line of ["Juno Sevenb", "Feb 29, 1988", "Permanent resident", juno.email, "212-555-0142", "Apartment 4B", "Springfield, IL 62701", "Self-employed", "Carpenter, sole trader", "A family member belongs"]) await expect(review).toContainText(line);
        expect(await whereIs(page, junoSsn)).toEqual([]);
        await expect(review).not.toContainText(PASSWORD);
        await w.design(page, "review");
        await page.getByRole("button", { name: "Read what this means" }).click();
        await expect(review).toContainText("you need an email address that you check and an up-to-date web browser");
        await w.design(page, "consent open");

        // Back, with its button and then with the browser's: what was typed
        // is still there.
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expectSignUpStep(page, 4);
        await expect(page.getByLabel(/^Password/)).toHaveValue(PASSWORD);
        await page.goBack();
        await expectSignUpStep(page, 3);
        await expect(page.getByRole("radio", { name: "Self-employed" })).toBeChecked();
        await expect(page.getByRole("textbox", { name: "Occupation" })).toHaveValue("Carpenter, sole trader");
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(page.getByLabel("Address line 2 (optional)")).toHaveValue("Apartment 4B");
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expectSignUpStep(page, 1);
        await expect(page.getByLabel("First name")).toHaveValue("Juno");
        expect((await ssnField(page).inputValue()) === junoSsn).toBe(true);
        expect(pathOf(page)).toBe("/sign-up");

        // A reload clears everything.
        await page.reload();
        await ready(page);
        await expectSignUpStep(page, 1);
        for (const field of ["First name", "Last name", "Date of birth"]) await expect(page.getByLabel(field)).toHaveValue("");
        expect((await ssnField(page).inputValue()).length).toBe(0);
        expect(await whereIs(page, junoSsn)).toEqual([]);
      });
      expect(sent).toEqual([]);

      await fillSignUp(page, juno, answers);
      // One edit from the review comes straight back to it.
      await page.getByRole("button", { name: "Edit work and membership" }).click();
      await expectSignUpStep(page, 3);
      await pressContinue(page);
      await expectSignUpStep(page, 5);
      const posts = await requestsDuring(page, SENT, async () => void (await submitSignUp(page, juno)));
      expect(posts).toEqual(["POST /api/v1/auth/sign-up"]);
      await submitCode(page, await codeSentTo(juno.email, "verification_code"));
      await expectHome(page, juno);
      junoNumber = await memberNumber(page);
      await expect(page.getByTestId("finish-details")).toHaveCount(0);
    });
  });

  await w.group([], async () => {
    await w.step(S.number, async () => {
      const page = await newTab();
      await visit(page, "/sign-up");
      const field = ssnField(page);
      await expect(page.locator("#sign-up-ssn-helper-text")).toHaveText("9 digits");
      await expect(field).toHaveAttribute("autocomplete", "off");
      await expect(field).toHaveAttribute("inputmode", "numeric");
      // Hidden, shown and hidden again.
      const isHidden = () => field.evaluate((el) => getComputedStyle(el).getPropertyValue("-webkit-text-security"));
      expect(await isHidden()).toBe("disc");
      await page.getByRole("button", { name: "Show Social Security number" }).click();
      expect(await isHidden()).toBe("none");
      await page.getByRole("button", { name: "Hide Social Security number" }).click();
      expect(await isHidden()).toBe("disc");
      // Dashes as it is typed; a digit put in the middle leaves the caret
      // after it.
      await field.click();
      await page.keyboard.type("12345679");
      await expect(field).toHaveValue("123-45-679");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.type("8");
      await expect(field).toHaveValue("123-45-6789");
      expect(await field.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(10);

      const sent = await requestsDuring(page, SENT, async () => {
        await fillSignUpStep(page, 1, { firstName: "Nobody", lastName: "Sevenb", dateOfBirth: "1990-04-12", citizenship: "US citizen" });
        for (const [index, bad] of ["123-45-6788", "078-05-1121", "912-70-1234", "912-19-1234", "912-28-1234"].entries()) {
          await field.fill(bad);
          await pressContinue(page);
          await expect(helper(page, "ssn"), `number ${index + 1}`).toHaveText(REFUSED);
          await expect(field).toBeFocused();
          await expectSignUpStep(page, 1);
        }
        await w.design(page, "number refused");
        await field.fill("912-24-12");
        await pressContinue(page);
        await expect(helper(page, "ssn")).toHaveText(INCOMPLETE);
      });
      expect(sent).toEqual([]);

      for (const [name, ssn] of [["Kestrel", "123-45-6789"], ["Linnet", "123456789"], ["Merlin", "078-05-1120"]] as const) {
        const tab = await newTab();
        const answers: Promise<string>[] = [];
        tab.on("response", (response) => {
          if (new URL(response.url()).pathname.startsWith("/api/")) answers.push(response.text().catch(() => ""));
        });
        await joinAs(tab, person(name), { ssn });
        expect(await whereIs(tab, ssn)).toEqual([]);
        await visit(tab, "/security/details");
        await expect(tab.getByTestId("masked-ssn")).toHaveText(`•••-••-${ssn.slice(-4)}`);
        expect(await whereIs(tab, ssn)).toEqual([]);
        const digits = ssn.replace(/-/g, "");
        expect((await Promise.all(answers)).filter((text) => text.replace(/-/g, "").includes(digits)).length, "answers with the number").toBe(0);
      }
    });
  });

  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.errors, async () => {
      await visit(page, "/sign-up");
      const sent = await requestsDuring(page, SENT, async () => {
        // Announced once: the focus reads the field and its error; nothing
        // else on the page speaks.
        const expectFirst = async (name: RegExp, error: string) => {
          const focused = page.locator("*:focus");
          await expect(focused).toHaveAccessibleName(name);
          await expect(focused).toHaveAccessibleDescription(error);
          await expect(page.locator('main [role="alert"], main [aria-live]:not([aria-live="off"])')).toHaveCount(0);
        };
        await pressContinue(page);
        await expectFirst(/^First name/, "First name is required");
        await fillSignUpStep(page, 1, { firstName: "Quill", lastName: "Sevenb", ssn: newSsn(page), dateOfBirth: `${new Date().getUTCFullYear() - 17}-01-15` });
        await pressContinue(page);
        await expectFirst(/^Date of birth/, "You must be at least 18");
        await fillSignUpStep(page, 1, { dateOfBirth: "1990-04-12" });
        await pressContinue(page);
        await expectFirst(/^US citizen$/, "Choose your citizenship");
        await fillSignUpStep(page, 1, { citizenship: "Neither" });
        await pressContinue(page);
        await expectFirst(/^Neither$/, NEITHER);
        await w.design(page, "neither");
        await fillSignUpStep(page, 1, { citizenship: "US citizen" });
        await pressContinue(page);

        await fillSignUpStep(page, 2, { email: person("Quill").email, phone: "212-867-5309" });
        await pressContinue(page);
        await expectFirst(/^Phone/, "Use a 555 number from 555-0100 to 555-0199. For example, 212-555-0142.");
        await fillSignUpStep(page, 2, { phone: "(212) 555-0199" });
        await pressContinue(page);

        await expectSignUpStep(page, 3);
        const occupation = page.getByRole("textbox", { name: "Occupation" });
        await expect(occupation).toHaveCount(0);
        for (const status of ["Retired", "Student", "Not working"]) {
          await page.getByRole("radio", { name: status, exact: true }).check();
          await expect(occupation).toHaveCount(0);
        }
        for (const status of ["Employed", "Self-employed"]) {
          await page.getByRole("radio", { name: status, exact: true }).check();
          await expect(occupation).toBeVisible();
        }
        await fillSignUpStep(page, 3, { eligibility: "A family member belongs" });
        await pressContinue(page);
        await expectFirst(/^Occupation/, "Occupation is required");
        await occupation.fill("a".repeat(61));
        await pressContinue(page);
        await expectFirst(/^Occupation/, "Occupation must be at most 60 characters");
        await occupation.fill("Baker");
        await pressContinue(page);

        await pressContinue(page);
        await expectFirst(/^Password/, "Password must be at least 12 characters");
        await fillSignUpStep(page, 4, { password: PASSWORD });
        await pressContinue(page);
        await openMembership(page);
        await expectFirst(/^I confirm the details/, "Confirm that your details are correct");
        await page.getByLabel("I confirm the details I've entered are correct.").check();
        await openMembership(page);
        await expectFirst(/^I agree to receive/, "Agree to receive documents electronically");
        await tickConsents(page);
      });
      expect(sent).toEqual([]);
    });
  });

  // ── Not opened ───────────────────────────────────────────────────────
  await w.group([S.signUp], async () => {
    await w.step(
      S.declined,
      async () => {
        const seen: { page: string; status: number; body: string }[] = [];
        for (const [name, ssn] of [["Oriole", "912-24-9001"], ["Pipit", junoSsn]] as const) {
          const who = person(name);
          const page = await newTab();
          await visit(page, "/sign-up");
          await fillSignUp(page, who, { ssn });
          await submitSignUp(page, who);
          const code = await codeSentTo(who.email, "verification_code");
          const [answer] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/verify-email"), submitCode(page, code)]);
          const title = page.getByRole("heading", { level: 1, name: NOT_OPENED });
          await expect(title).toBeFocused();
          await w.design(page, "not opened");
          seen.push({ page: await page.locator("main").innerText(), status: answer.status(), body: await answer.text() });
          // No session, and signing in finds nobody.
          await visit(page, "/dashboard");
          await expect(page).toHaveURL(/\/sign-in/);
          await ready(page);
          expect((await submitSignIn(page, who.email, PASSWORD)).status()).toBe(401);
          await visit(page, "/verify-email");
          await visit(page, "/sign-up");
          await expectSignUpStep(page, 1);
        }
        expect(seen[1]).toEqual(seen[0]);
        expect(seen[0].status).toBe(422);
      },
      { expect: [{ path: "/api/v1/auth/verify-email", status: 422 }, { path: "/api/v1/auth/sign-in", status: 401 }] },
    );

    await w.step(S.existing, async () => {
      const page = await newTab();
      await visit(page, "/sign-up");
      const wren = person("Wren");
      await fillSignUp(page, wren);
      const first = await submitSignUp(page, wren);
      await visit(page, "/sign-up");
      const before = (await emailsTo(juno.email)).length;
      await fillSignUp(page, juno);
      expect(await submitSignUp(page, juno)).toBe(first);
      const messages = await emailsTo(juno.email);
      expect(messages).toHaveLength(before + 1);
      expect(messages[0].text).toContain("already has a membership");
    });
  });

  // ── The details afterwards ───────────────────────────────────────────
  await w.group([S.signUp], async () => {
    const page = await newTab();
    const staffPage = await newTab();
    await w.step(S.details, async () => {
      await visit(page, "/sign-in");
      await submitSignIn(page, juno.email, PASSWORD);
      await expectHome(page, juno);
      await visit(page, "/security");
      await page.getByRole("link", { name: "View your details" }).click();
      await expect(page).toHaveURL(/\/security\/details$/);
      const last4 = junoSsn.slice(-4);
      const lines = ["Juno Sevenb", juno.email, "212-555-0142", "100 Example Street", "Apartment 4B", "Springfield, IL 62701", `•••-••-${last4}`, "Permanent resident", "Self-employed", "Carpenter, sole trader", "A family member belongs"];
      for (const line of lines) await expect(page.locator("main")).toContainText(line);
      await expect(page.locator("main input, main select, main textarea")).toHaveCount(0);
      expect(await whereIs(page, junoSsn)).toEqual([]);
      await w.design(page);

      // Staff: the same words, and no search by the number.
      await staffFirstSignIn(staffPage, staff, "Support");
      const search = async (query: string) => {
        await visit(staffPage, "/staff/members");
        await staffPage.getByLabel("Member number, email or last name").fill(query);
        await staffPage.getByRole("button", { name: "Search" }).click();
        await settle(staffPage);
      };
      for (const form of forms(junoSsn)) {
        await search(form);
        await expect(staffPage.locator("main")).toContainText("Type at least 3 letters of a last name, a whole email address or a Member number.");
        await expect(staffPage.locator("main")).not.toContainText("Juno Sevenb");
      }
      await search(junoNumber);
      await staffPage.getByRole("link", { name: /Juno Sevenb/ }).click();
      await expect(staffPage.getByTestId("member-name")).toHaveText("Juno Sevenb");
      for (const line of lines) await expect(staffPage.locator("main")).toContainText(line);
      expect(await whereIs(staffPage, junoSsn)).toEqual([]);
      await w.design(staffPage);
    }, { expect: [{ path: "/api/v1/staff/members", status: 400 }] });
  });

  const early = { ...person("Early"), password: randomUUID(), deposits: { checking: 1_000_00, savings: 2_000_00 }, withoutDetails: true };
  await w.group([S.signUp], async () => {
    create(early);
    const page = await newTab();
    await w.step(
      S.finish,
      async () => {
        await visit(page, "/sign-in");
        await submitSignIn(page, early.email, early.password);
        await expectHome(page, early);
        const card = page.getByTestId("finish-details");
        await expect(card).toContainText("Finish your details");
        await w.design(page, "details missing");
        await card.getByRole("link", { name: "Finish your details" }).click();
        await expect(page).toHaveURL(/\/security\/details$/);
        await ready(page);
        await w.design(page, "details missing");
        const save = page.getByRole("button", { name: "Save my details" });
        const nothing = await requestsDuring(page, SENT, async () => {
          await save.click();
          await expect(ssnField(page)).toBeFocused();
          await expect(page.locator("#details-ssn-helper-text")).toHaveText(INCOMPLETE);
          await ssnField(page).fill("123-45-6788");
          await save.click();
          await expect(page.locator("#details-ssn-helper-text")).toHaveText(REFUSED);
          await w.design(page, "details errors");
        });
        expect(nothing.filter((request) => request.startsWith("POST"))).toEqual([]);
        // Someone else's number: refused, in words that don't say so.
        await fillSignUpStep(page, 1, { ssn: junoSsn, citizenship: "US citizen" });
        await fillSignUpStep(page, 3, { employment: "Employed", occupation: "Archivist", eligibility: "I live, work or study in the community" });
        await tickConsents(page);
        await save.click();
        await expect(page.getByTestId("details-error")).toHaveText("We can't accept these details online.");
        const ssn = newSsn(page);
        await ssnField(page).fill(ssn);
        await save.click();
        await expect(page.getByTestId("details-saved")).toBeFocused();
        for (const line of [`•••-••-${ssn.slice(-4)}`, "US citizen", "Employed", "Archivist"]) await expect(page.locator("main")).toContainText(line);
        expect(await whereIs(page, ssn)).toEqual([]);
        await page.getByRole("link", { name: "Home", exact: true }).click();
        await expectHome(page, early);
        await expect(card).toHaveCount(0);
        await page.reload();
        await expectHome(page, early);
        await expect(card).toHaveCount(0);
      },
      { expect: [{ path: "/api/v1/members/me/details", status: 422 }] },
    );
  });

  // ── Accounts at other banks ──────────────────────────────────────────
  // Two years after the first spec's holiday, in July: after 6B, in weeks
  // without a holiday.
  const monday = (() => {
    for (let date = `${Number(holidayMonday().slice(0, 4)) + 2}-07-10`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const day = (n: number) => addDays(monday, n);
  const sorrel = { ...person("Sorrel"), password: randomUUID(), deposits: { checking: 5_000_00, savings: 5_000_00 } };
  await w.group([], async () => {
    create(sorrel);
    setClock(monday, "09:00");
    const page = await newTab();
    await w.step(
      S.link,
      async () => {
        const answers: Promise<string>[] = [];
        page.on("response", (response) => {
          if (new URL(response.url()).pathname.startsWith("/api/")) answers.push(response.text().catch(() => ""));
        });
        await visit(page, "/sign-in");
        await submitSignIn(page, sorrel.email, sorrel.password);
        await expectHome(page, sorrel);
        await openLinkedAccounts(page);
        await page.locator("main").getByRole("link", { name: "Link an account" }).click();
        await expectTitle(page, "Link an account");
        const routing = page.getByRole("textbox", { name: "Routing number" });
        const number = page.getByRole("textbox", { name: "Account number", exact: true });
        const again = page.getByRole("textbox", { name: "Account number again" });
        const errorOf = (field: string) => page.locator(`#link-${field}-helper-text`);
        const POST = /\/api\/v1\/linked-accounts$/;
        const sent = await requestsDuring(page, POST, async () => {
          // Choosing the bank fills in the routing number; typing the number
          // names the bank.
          await page.getByLabel("Find your bank").selectOption("Tarnwick Bank");
          await expect(routing).toHaveValue("950000004");
          await routing.fill("9600 0000");
          await expect(page.getByTestId("bank-found")).toHaveText("");
          await page.getByRole("radio", { name: "Checking", exact: true }).check();
          await expect(errorOf("accountNumber")).toHaveText("12 digits, starting with 99. For example, 990012344021.");
          await number.fill(WORKS.number);
          await again.fill(WORKS.number);
          await pressReviewLink(page);
          await expect(errorOf("routingNumber")).toHaveText("A routing number has 9 digits.");
          await expect(routing).toBeFocused();
          // One that passes the check digit in a range banks use.
          const start = [1, 2, 1, 0, 0, 0, 0, 0];
          const sum = start.reduce((total, digit, i) => total + digit * [3, 7, 1][i % 3], 0);
          await routing.fill([...start, (10 - (sum % 10)) % 10].join(""));
          await pressReviewLink(page);
          await expect(errorOf("routingNumber")).toHaveText("We can't link accounts at that bank.");
          await w.design(page, "bank refused");
          await routing.fill("960000003");
          await expect(page.getByTestId("bank-found")).toHaveText("This is Larkmoor Bank.");
          await expect(page.getByLabel("Find your bank").locator("option:checked")).toHaveText("Larkmoor Bank");
          for (const wrong of ["9900123440", "120012344021", "9900123440211"]) {
            await number.fill(wrong);
            await pressReviewLink(page);
            await expect(errorOf("accountNumber")).toHaveText("Account numbers at this bank have 12 digits and start with 99.");
            await expect(number).toBeFocused();
          }
          await number.fill("990012344022");
          await pressReviewLink(page);
          await expect(errorOf("accountNumberAgain")).toHaveText("The two account numbers don't match");
          await expect(again).toBeFocused();
          await w.design(page, "two different numbers");
          await number.fill(WORKS.number);
          await pressReviewLink(page);
          await expectTitle(page, "Check the account");
          for (const line of ["Larkmoor Bank", "Checking", "••••4021"]) await expect(page.getByTestId("link-review")).toContainText(line);
          expect(await whereIs(page, WORKS.number)).toEqual([]);
          await w.design(page, "review of the account");
          // Back to the details: what was typed is still there.
          await page.getByRole("button", { name: "Change", exact: true }).click();
          await expect(number).toHaveValue(WORKS.number);
        });
        expect(sent).toEqual([]);
        const posts = await requestsDuring(page, POST, async () => {
          await pressLink(page);
          await expect(linkedRow(page, WORKS)).toBeVisible();
        });
        expect(posts.filter((request) => request.startsWith("POST"))).toHaveLength(1);
        expect(await whereIs(page, WORKS.number)).toEqual([]);

        // The same account again, as savings and typed with spaces.
        await page.locator("main").getByRole("link", { name: "Link an account" }).click();
        await chooseSample(page, { ...WORKS, type: "Savings", number: "9900 1234 4021" });
        await pressLink(page);
        await expect(page.getByTestId("link-error")).toHaveText("You linked this account already.");
        await w.design(page, "linked already");
        for (const each of [NO_ACCOUNT, NO_MONEY, CLOSED]) await link(page, each);
        await expect(page.getByTestId("linked-account")).toHaveCount(4);
        await w.design(page, "linked accounts");
        const all = await Promise.all(answers);
        for (const each of [WORKS, NO_ACCOUNT, NO_MONEY, CLOSED]) {
          expect(all.filter((text) => text.includes(each.number)).length, `answers with the number at ${each.bank}`).toBe(0);
          expect(await whereIs(page, each.number)).toEqual([]);
        }
      },
      { expect: [{ path: "/api/v1/linked-accounts", status: 409 }] },
    );
  });

  await w.group([S.link], async () => {
    const page = await newTab();
    await w.step(S.bank, async () => {
      setClock(monday, "10:00");
      await visit(page, "/sign-in");
      await submitSignIn(page, sorrel.email, sorrel.password);
      await expectHome(page, sorrel);
      const make = (direction: "out" | "in", linked: string, amount: string) => submitExternal(page, { direction, from: "Checking", linked, amount });
      const out = await make("out", WORKS.name, "310.10");
      const incoming = await make("in", WORKS.name, "220.20");
      const answered = [
        { reference: await make("out", NO_ACCOUNT.name, "11"), why: "the other bank found no account there that takes money" },
        { reference: await make("in", NO_MONEY.name, "12"), why: "there wasn't enough money in the account there" },
        { reference: await make("out", CLOSED.name, "13"), why: "the account there is closed" },
        { reference: await make("in", CLOSED.name, "14"), why: "the account there is closed" },
      ];
      const others = [await make("in", NO_ACCOUNT.name, "15"), await make("out", NO_MONEY.name, "16")];
      jobsAt(monday, "16:01");
      jobsAt(day(1), "06:00");
      const steps: [string, string][] = [["pending", monday], ["processing", monday], ["posted", day(1)]];
      await expectState(page, out, "Posted", steps);
      jobsAt(day(2), "06:00");
      await expectState(page, out, "Posted", [...steps, ["finished", day(2)]]);
      for (const { reference, why } of answered) {
        await expectState(page, reference, "Returned", [...steps, ["returned", day(2)]]);
        await expect(page.getByTestId("transfer-reason")).toHaveText(`It was returned because ${why}.`);
      }
      jobsAt(day(3), "06:00");
      await expectState(page, incoming, "Posted", [...steps, ["finished", day(3)]]);
      await expectState(page, others[0], "Posted", [...steps, ["finished", day(3)]]);
      await expectState(page, others[1], "Posted", [...steps, ["finished", day(2)]]);
      await page.getByRole("navigation", { name: "Main", exact: true }).getByRole("link", { name: "Home" }).click();
      // $5,000.00 out 310.10 and 16, in 220.20 and 15; the four others came back.
      await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText("$4,909.10");
      await expect(page.getByTestId("account-checking").getByTestId("current")).toHaveText("$4,909.10");
    });
  });

  // ── Checks the app draws ─────────────────────────────────────────────
  const tansy = { ...person("Tansy"), password: randomUUID(), deposits: { checking: 2_000_00, savings: 1_000_00 } };
  const umber = { ...person("Umber"), password: randomUUID(), deposits: { checking: 1_000_00, savings: 1_000_00 } };
  const openReview = async (page: Page, id: string) => {
    await visit(page, "/staff/check-deposits");
    const row = page.getByTestId("staff-queue").locator("li").filter({ has: page.locator(`a[href="/staff/check-deposits/${id}"]`) });
    await expect(row).toHaveCount(1);
    await settle(page);
    const before = await row.innerText();
    await row.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/staff/check-deposits/${id}$`));
    await expect(page.getByTestId("staff-approve")).toBeVisible();
    await settle(page);
    return before;
  };
  const approve = async (page: Page, amount: string) => {
    const answer = page.waitForResponse((response) => /\/approve$/.test(new URL(response.url()).pathname));
    await page.locator("#staff-amount").fill(amount);
    await page.getByTestId("staff-approve").click();
    return (await answer).status();
  };
  const statusOn = (page: Page) => page.getByTestId("deposit-status").first();
  const expectChecking = async (page: Page, available: string, current: string) => {
    await visit(page, "/dashboard");
    await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText(available);
    await expect(page.getByTestId("account-checking").getByTestId("current")).toHaveText(current);
  };
  let umberDeposit = "";
  let tellerApp: Authenticator | null = null;
  await w.group([], async () => {
    setClock(day(7), "09:00");
    create(tansy);
    create(umber);
    const page = await newTab();
    const staffPage = await newTab();
    await w.step(S.check, async () => {
      setClock(day(7), "10:00");
      await signIn(page, tansy);
      await openDeposit(page);
      await w.design(page, "get a check");
      const check = await getCheck(page, "1,200.00");
      expect(check).toMatchObject({ payee: "Tansy Sevenb", amountCents: 1_200_00, writtenOn: day(7) });
      await expectDrawn(page, check);
      await w.design(page, "the drawn check");
      const drawn = await drawingOn(page);
      const id = await submitCheck(page, "Checking", "1,200.00");
      await expectChecking(page, "$2,000.00", "$2,000.00");
      // Staff: the same drawing, zoomed, then approved.
      tellerApp = await staffFirstSignIn(staffPage, teller, "Teller");
      await openReview(staffPage, id);
      await expectDrawn(staffPage, check);
      expect(await drawingOn(staffPage)).toEqual(drawn);
      await expect(staffPage.getByTestId("staff-rejected-before")).toHaveCount(0);
      const region = staffPage.getByTestId("check-region-front");
      const wider = () => region.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(await wider()).toBe(0);
      await staffPage.getByRole("button", { name: "Zoom in: Front of the check" }).click();
      expect(await wider()).toBeGreaterThan(100);
      await w.design(staffPage, "a check to review");
      expect(await approve(staffPage, "1,200.00")).toBe(200);
      await expect(statusOn(staffPage)).toHaveText("Approved");
      for (const line of [`Banking day${dateOf(day(7))}`, `First part available${dateOf(day(8))}`, `The rest available${dateOf(day(9))}`]) await expect(staffPage.getByTestId("transfer-summary")).toContainText(line);
      // E5: $275.00 on the next business day, the rest on the second.
      await visit(page, `/move-money/check-deposits/${id}`);
      await expect(page.getByTestId("deposit-available")).toHaveText(`$275.00 available on ${dateOf(day(8))}. The rest available on ${dateOf(day(9))}.`);
      await expectDrawn(page, check);
      expect(await drawingOn(page)).toEqual(drawn);
      await w.design(page, "an approved deposit");
      await expectChecking(page, "$2,000.00", "$3,200.00");
      jobsAt(day(8), "06:00");
      await expectChecking(page, "$2,275.00", "$3,200.00");
      jobsAt(day(9), "06:00");
      await expectChecking(page, "$3,200.00", "$3,200.00");
    });
    await w.step(
      S.again,
      async () => {
        const POST = /\/api\/v1\/check-deposits(\/checks)?$/;
        const posts = async (body: () => Promise<void>) => (await requestsDuring(page, POST, body)).filter((request) => request.startsWith("POST"));
        const deposits = async () => ((await ask(page, "/check-deposits")).data as { deposits: unknown[] }).deposits.length;
        const checks = async () => ((await ask(page, "/check-deposits/checks")).data as { checks: DrawnCheck[] }).checks;
        setClock(day(9), "10:00");
        await signOut(page);
        await signIn(page, umber);
        await openDeposit(page);
        await page.locator("#check-amount").fill("500");
        const made = await posts(async () => {
          await page.getByTestId("get-check").dblclick();
          await expect(page.getByTestId("check-front")).toBeVisible();
          await settle(page);
        });
        expect(made).toHaveLength(1);
        const [check, ...others] = await checks();
        expect(others).toEqual([]);
        // The member types another amount than the check's.
        const first = await submitCheck(page, "Savings", "550.00");
        await openReview(staffPage, first);
        for (const amount of ["500.00", "550.00"]) {
          expect(await approve(staffPage, amount)).toBe(422);
          await expect(staffPage.locator("#staff-amount-helper-text")).toContainText("doesn't match");
          await expect(staffPage.locator("#staff-amount")).toBeFocused();
        }
        await staffPage.locator("#staff-reason").selectOption("amount_mismatch");
        await staffPage.getByTestId("staff-reject").click();
        await expect(statusOn(staffPage)).toHaveText("Rejected");
        await visit(page, `/move-money/check-deposits/${first}`);
        await expect(page.getByTestId("deposit-reason")).toHaveText("It wasn't accepted: the amount doesn't match the check. No money was added.");

        // The same check again: a double click, Back and a reload give one.
        await openDeposit(page);
        await chooseWaiting(page, check);
        await reviewDeposit(page, "Savings", "500.00");
        const sent = await posts(async () => {
          await page.getByTestId("deposit-submit").dblclick();
          umberDeposit = await expectSubmitted(page);
          await page.goBack();
          await ready(page);
          await expect(page.getByTestId("deposit-submit")).toHaveCount(0);
          await page.reload();
          await ready(page);
          await expect(page.getByTestId("deposit-submit")).toHaveCount(0);
        });
        expect(sent).toHaveLength(1);
        expect(await deposits()).toBe(2);
        const savings = ((await ask(page, "/accounts")).data as { accounts: { id: string; type: string }[] }).accounts.find(({ type }) => type === "savings")!;
        const third = () => ask(page, "/check-deposits", "POST", { accountId: savings.id, amountCents: 500_00, checkId: check.id }, randomUUID());
        expect((await third()).status).toBe(409);
        expect(await openReview(staffPage, umberDeposit)).toContain("Deposited before");
        await expect(staffPage.getByTestId("staff-rejected-before")).toContainText(`This check was deposited before and rejected on ${dateOf(day(9))}.`);
        await w.design(staffPage, "a check deposited before");
        expect(await approve(staffPage, "500.00")).toBe(200);
        await expect(statusOn(staffPage)).toHaveText("Approved");
        // Approved: never again, and no longer offered.
        const refused = await third();
        expect(refused.status).toBe(409);
        expect(refused.text).toContain("already");
        expect(await checks()).toEqual([]);
        await openDeposit(page);
        await expect(page.getByTestId("waiting-checks")).toHaveCount(0);
        expect(await deposits()).toBe(2);
      },
      { expect: [{ path: "/api/v1/staff/check-deposits/[id]/approve", status: 422 }, { path: "/api/v1/check-deposits", status: 409 }] },
    );

    await w.step(
      S.noUploads,
      async () => {
        const takesFiles = async (on: Page, route: string) => {
          const answer = await on.goto(route);
          await ready(on);
          await settle(on);
          expect(answer!.headers()["permissions-policy"], route).toContain("camera=()");
          await expect(on.locator("input[type=file], [capture], video"), route).toHaveCount(0);
        };
        for (const route of ["/dashboard", "/move-money", "/move-money/deposit-check", "/move-money/check-deposits", `/move-money/check-deposits/${umberDeposit}`, "/move-money/linked-accounts/new", "/security", "/security/details", "/disputes"]) await takesFiles(page, route);
        for (const route of ["/staff", "/staff/check-deposits", `/staff/check-deposits/${umberDeposit}`, "/staff/members"]) await takesFiles(staffPage, route);
        const visitor = await newTab();
        for (const route of ["/", "/features", "/help", "/sign-up"]) await takesFiles(visitor, route);
        for (const route of ["/check-deposits/images", "/check-deposits/images?side=front", "/check-deposits/sample", `/check-deposits/${umberDeposit}/images/front`, `/check-deposits/${umberDeposit}/images/back`]) {
          const query = route.includes("?");
          expect((await ask(page, route)).status, route).toBe(query ? 400 : 404);
        }
        for (const route of [`/check-deposits/${umberDeposit}/images/front`, "/check-deposits/sample/images/front"]) expect((await ask(page, route, "POST", {})).status, `POST ${route}`).toBe(404);
        for (const side of ["front", "back"]) expect((await ask(staffPage, `/staff/check-deposits/${umberDeposit}/images/${side}`)).status).toBe(404);
        // The upload's own address is one a deposit's id could have: it only
        // reads, so a file sent there is refused by its method.
        expect((await ask(page, "/check-deposits/images", "POST", {})).status).toBe(405);
      },
      {
        expect: [
          ...["/check-deposits/images", "/check-deposits/sample", ...["front", "back"].flatMap((side) => [`/check-deposits/[id]/images/${side}`, `/staff/check-deposits/[id]/images/${side}`])].map((path) => ({ path: `/api/v1${path}`, status: 404 })),
          ...[400, 405].map((status) => ({ path: "/api/v1/check-deposits/images", status })),
        ],
      },
    );
  });

  // ── Keyboard only ────────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.keyboard, async () => {
      setClock(day(9), "11:00");
      const vesper = person("Vesper");
      const keys = keyboardOn(page);
      const main = page.locator("main");
      const button = (name: string) => main.getByRole("button", { name, exact: true });
      const radio = (name: string) => main.getByRole("radio", { name, exact: true });
      const box = (name: string | RegExp) => main.getByRole("textbox", { name });
      const next = async (step: number) => {
        await keys.press(button("Continue"));
        await expectSignUpStep(page, step);
        await expect(page.getByRole("heading", { level: 2, name: SIGN_UP_STEPS[step - 1], exact: true })).toBeFocused();
      };
      await visit(page, "/sign-up");
      await keys.type(box("First name"), vesper.firstName);
      await keys.type(box("Last name"), vesper.lastName);
      await keys.type(page.getByLabel("Date of birth"), "04121990");
      await keys.type(ssnField(page), newSsn(page));
      await keys.press(page.getByRole("button", { name: "Show Social Security number" }));
      await keys.press(page.getByRole("button", { name: "Hide Social Security number" }));
      await keys.pick(radio("US citizen"));
      await next(2);
      await keys.type(box("Email"), vesper.email);
      await keys.type(page.getByLabel("Phone"), "2125550142");
      await keys.type(page.getByLabel("Address line 1"), "100 Example Street");
      await keys.type(page.getByLabel("City"), "Springfield");
      await keys.type(page.getByLabel("State"), "Illinois");
      await expect(page.getByLabel("State")).toHaveValue("IL");
      await keys.type(page.getByLabel("ZIP code"), "62701");
      await next(3);
      await keys.pick(radio("Employed"));
      await keys.type(box("Occupation"), "Clock maker");
      await keys.pick(radio("A family member belongs"));
      await next(4);
      await keys.type(page.getByLabel(/^Password/), PASSWORD);
      await next(5);
      await keys.press(button("Read what this means"));
      await keys.press(page.getByLabel("I confirm the details I've entered are correct."), "Space");
      await keys.press(page.getByLabel("I agree to receive documents electronically."), "Space");
      await keys.press(button("Open my membership"));
      await expect(page).toHaveURL(/\/verify-email$/);
      await ready(page);
      await keys.type(page.getByLabel("6-digit code"), await codeSentTo(vesper.email, "verification_code"));
      await keys.press(button("Verify and continue"));
      await expectHome(page, vesper);
      await settle(page);

      // Linking.
      const moveMoney = memberNav(page).getByRole("link", { name: "Move money" });
      await keys.press(moveMoney);
      await expectTitle(page, "Move money");
      await settle(page);
      await keys.press(main.getByRole("link", { name: "Linked accounts" }));
      await expectTitle(page, "Linked accounts");
      await settle(page);
      await keys.press(main.getByRole("link", { name: "Link an account" }));
      await expectTitle(page, "Link an account");
      await settle(page);
      await keys.type(box("Routing number"), "960000003");
      await expect(page.getByTestId("bank-found")).toHaveText("This is Larkmoor Bank.");
      await keys.pick(radio("Checking"));
      await keys.type(main.getByRole("textbox", { name: "Account number", exact: true }), WORKS.number);
      await keys.type(box("Account number again"), WORKS.number);
      await keys.press(button("Review"));
      await expectTitle(page, "Check the account");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await keys.press(button("Link account"));
      await expect(linkedRow(page, WORKS)).toBeVisible();
      await settle(page);

      // A check, from getting it to the submitted deposit.
      await keys.press(moveMoney);
      await expectTitle(page, "Move money");
      await settle(page);
      await keys.press(page.getByTestId("choose-deposit-check"));
      await expectTitle(page, "Deposit a check");
      await settle(page);
      await keys.press(page.locator("#check-amount"), "ControlOrMeta+a");
      await page.keyboard.type("64.20");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("check-front")).toBeVisible();
      await expect(page.locator("#check-title")).toBeFocused();
      await settle(page);
      await keys.press(button("Zoom in: Front of the check"));
      const region = page.getByTestId("check-region-front");
      await keys.to(region);
      const left = () => region.evaluate((el) => el.scrollLeft);
      expect(await left()).toBe(0);
      await page.keyboard.press("ArrowRight");
      await expect.poll(left).toBeGreaterThan(0);
      await keys.press(button("Read the check as text"));
      await expect(page.getByTestId("check-text")).toBeVisible();
      await keys.type(page.locator("#deposit-amountCents"), "64.20");
      await keys.press(button("Review"));
      await expectTitle(page, "Review your deposit");
      await expect(page.locator("#deposit-title")).toBeFocused();
      await keys.press(button("Submit deposit"));
      await expectSubmitted(page);
      expect(keys.problems()).toEqual([]);
    });
  });

  // ── 320 px and 200% text ─────────────────────────────────────────────
  await w.group([S.check], async () => {
    const LONG = { firstName: "Maximiliana-Josephine", lastName: "Van der Westhuizen-Okonkwo" };
    const longest = { ...LONG, email: `maximiliana-josephine.van-der-westhuizen.${run}@example.com` };
    const earlier = { ...LONG, email: `earlier.maximiliana-josephine.${run}@example.com`, password: randomUUID(), deposits: { checking: 1_000_00, savings: 99_999_999_99 }, withoutDetails: true };
    create(earlier);
    const page = await newTab();
    await w.step(
      S.narrow,
      async () => {
        const problems: string[] = [];
        // The same page both ways: the narrowest phone, then the run's own
        // window with the text twice as large.
        const look = async (on: Page, what: string) => {
          for (const [way, size, text] of [["320 px", { width: 320, height: 640 }, ""], ["200% text", viewport, "200%"]] as const) {
            await on.setViewportSize(size);
            await on.evaluate((fontSize) => void (document.documentElement.style.fontSize = fontSize), text);
            await w.design(on, `${way}, ${what}`);
            const { over, cut } = await on.evaluate(() => ({
              over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              cut: [...document.querySelectorAll<HTMLElement>("main :is(p, li, dd, dt, h1, h2, h3, a, button, label, legend, summary)")]
                .filter((el) => el.getClientRects().length > 0 && !el.closest("[inert], [aria-hidden=true]"))
                .filter((el) => (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") || el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
                .map((el) => (el.textContent ?? "").trim().slice(0, 40)),
            }));
            if (over > 0) problems.push(`${pathOf(on)} ${way}, ${what}: ${over} px sideways`);
            problems.push(...cut.map((text) => `${pathOf(on)} ${way}, ${what}: cut off "${text}"`));
          }
          await on.setViewportSize(viewport);
          await on.evaluate(() => void (document.documentElement.style.fontSize = ""));
        };
        // Sign-up, every step with its errors and filled in.
        await visit(page, "/sign-up");
        const answers = { ...longest, dateOfBirth: "1970-12-31", ssn: "912-24-9001", citizenship: "Permanent resident", phone: "212-555-0142", line2: "Apartment 1204, North Tower, Building Seventeen", employment: "Self-employed", occupation: "Restorer of clocks, barometers and other old instruments", eligibility: "I'm joining through the community association", password: PASSWORD };
        for (const step of [1, 2, 3, 4]) {
          await pressContinue(page);
          await look(page, `step ${step}, errors`);
          await fillSignUpStep(page, step, answers);
          await look(page, `step ${step}`);
          await pressContinue(page);
        }
        await expectSignUpStep(page, 5);
        await page.getByRole("button", { name: "Read what this means" }).click();
        await tickConsents(page);
        await look(page, "review");
        // This number isn't opened: the page that says so.
        await openMembership(page);
        await expect(page).toHaveURL(/\/verify-email$/);
        await ready(page);
        await submitCode(page, await codeSentTo(longest.email, "verification_code"));
        await expect(page.getByRole("heading", { level: 1, name: NOT_OPENED })).toBeVisible();
        await look(page, "not opened");

        // A member from before: the card, the missing details, the details.
        await signIn(page, earlier);
        await expect(page.getByTestId("finish-details")).toBeVisible();
        await look(page, "the card");
        await visit(page, "/security/details");
        await page.getByRole("button", { name: "Save my details" }).click();
        await expect(ssnField(page)).toBeFocused();
        await look(page, "details missing");
        await fillSignUpStep(page, 1, { ssn: newSsn(page), citizenship: "Permanent resident" });
        await fillSignUpStep(page, 3, answers);
        await tickConsents(page);
        await page.getByRole("button", { name: "Save my details" }).click();
        await expect(page.getByTestId("details-saved")).toBeVisible();
        await look(page, "details");

        // Accounts at other banks.
        await openLinkedAccounts(page);
        await look(page, "none linked");
        await page.locator("main").getByRole("link", { name: "Link an account" }).click();
        await expectTitle(page, "Link an account");
        await pressReviewLink(page);
        await look(page, "link, errors");
        await chooseSample(page, CLOSED, "The account at Osterfell");
        await pressReviewLink(page);
        await expectTitle(page, "Check the account");
        await look(page, "link, review");
        await page.getByRole("button", { name: "Link account" }).click();
        await expect(page.getByTestId("linked-account")).toHaveCount(1);
        await look(page, "linked");

        // The check, drawn, zoomed, as text and deposited.
        await openDeposit(page);
        await look(page, "get a check");
        const check = await getCheck(page, "5,000.00");
        await expectDrawn(page, check);
        await look(page, "the drawn check");
        for (const side of ["Front", "Back"]) for (let i = 0; i < 3; i++) await page.getByRole("button", { name: `Zoom in: ${side} of the check` }).click();
        for (const side of ["front", "back"]) expect(await page.getByTestId(`check-region-${side}`).evaluate((el) => el.scrollWidth / el.clientWidth), side).toBeGreaterThan(2.9);
        await look(page, "the drawn check, zoomed");
        await page.getByTestId("deposit-review").click();
        await look(page, "deposit, errors");
        await reviewDeposit(page, "Savings", "5,000.00");
        await look(page, "deposit review");
        await page.getByTestId("deposit-submit").click();
        const id = await expectSubmitted(page);
        await look(page, "deposit submitted");
        await visit(page, `/move-money/check-deposits/${id}`);
        await expectDrawn(page, check);
        await look(page, "a deposit");
        await visit(page, "/move-money/check-deposits");
        await look(page, "check deposits");

        // Staff: the queue, the review and the member's details.
        const staffPage = await newTab();
        await visit(staffPage, "/staff/sign-in");
        expect((await submitStaffSignIn(staffPage, teller.email, teller.password)).status()).toBe(200);
        await expect(staffPage).toHaveURL(/\/staff\/mfa$/);
        await ready(staffPage);
        expect((await enterCode(staffPage, await tellerApp!.next(staffPage), "/api/v1/staff/auth/mfa")).status()).toBe(200);
        await expectStaffHome(staffPage, teller.name, "Teller");
        await visit(staffPage, "/staff/check-deposits");
        await look(staffPage, "staff queue");
        await openReview(staffPage, id);
        await expectDrawn(staffPage, check);
        await look(staffPage, "staff review");
        await visit(staffPage, "/staff/members");
        await staffPage.getByLabel("Member number, email or last name").fill(earlier.email);
        await staffPage.getByRole("button", { name: "Search" }).click();
        await staffPage.getByRole("link", { name: /Maximiliana-Josephine/ }).click();
        await expect(staffPage.getByTestId("member-name")).toHaveText(`${LONG.firstName} ${LONG.lastName}`);
        await look(staffPage, "staff member view");
        expect(problems).toEqual([]);
      },
      { expect: [{ path: "/api/v1/auth/verify-email", status: 422 }] },
    );
  });

  // ── After sign-out ───────────────────────────────────────────────────
  await w.group([S.finish, S.link, S.again], async () => {
    await w.step(
      S.signedOut,
      async () => {
        const kept: [typeof early | typeof sorrel, string, string, string, string[]][] = [
          [early, "/security/details", "Archivist", "/members/me/details", []],
          [sorrel, "/move-money/linked-accounts", "••••4021", "/linked-accounts", []],
          [umber, `/move-money/check-deposits/${umberDeposit}`, "Thornquell Supply Co.", `/check-deposits/${umberDeposit}`, ["/check-deposits/checks"]],
        ];
        for (const [who, route, words, api, more] of kept) {
          const page = await newTab();
          await signIn(page, who);
          await visit(page, route);
          await expect(page.locator("main")).toContainText(words);
          await visit(page, "/dashboard");
          await signOut(page);
          await page.goBack();
          await expect(page).toHaveURL(/\/sign-in/);
          await visit(page, route);
          await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
          expect((await page.content()).includes(words), route).toBe(false);
          for (const each of [api, ...more]) {
            const answer = await ask(page, each);
            expect([answer.status, answer.text.includes(words)], each).toEqual([401, false]);
          }
          await page.close();
        }
      },
      { expect: [401].flatMap((status) => ["/api/v1/members/me/details", "/api/v1/linked-accounts", "/api/v1/check-deposits/[id]", "/api/v1/check-deposits/checks"].map((path) => ({ path, status }))) },
    );
  });

  // ── The public header ────────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.header, async () => {
      for (const width of [840, 900, 999, 1000, 1100]) {
        await page.setViewportSize({ width, height: 900 });
        await visit(page, "/");
        const bar = page.getByRole("banner");
        const wide = width >= 1000;
        await expect(bar.getByRole("button", { name: "Open menu" })).toHaveCount(wide ? 0 : 1);
        await expect(bar.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(wide ? 4 : 0);
        // One row: 64 px and its hairline, and everything in it on one line.
        expect((await bar.boundingBox())!.height, `${width} px`).toBeLessThanOrEqual(65);
        const middles = await bar.locator("a:visible, button:visible").evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => Math.round(r.top + r.height / 2)));
        expect(Math.max(...middles) - Math.min(...middles), `${width} px`).toBeLessThanOrEqual(2);
        await ready(page);
        await w.design(page, `${width} px`);
      }
    });
  });

  w.finish();
});
