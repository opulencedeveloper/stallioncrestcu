import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { formatDate, formatMonth } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { parseCsv } from "../support/csv";
import { applyFilters, downloadCsv, openAccount, openFilters, rowsOn } from "./account-actions";
import { expectHome, focusStop, memberNav, ready, requestsDuring, signOut, submitSignIn, visit, type FocusStop } from "./actions";
import { addDays, dateOf, holidayMonday, runAllJobs } from "./external-actions";
import { emailsTo } from "./mailbox";
import { bell, openNewest, openNotifications } from "./notification-actions";
import { addPayee, payeeOption, PHONE_RETURNS, setClock, setUpSchedule } from "./payment-actions";
import { settle, Walkthrough } from "./support";
import { openMoveMoney, review, send, transfer } from "./transfer-actions";
import { siteNotice } from "@/resources/layout";

// Phase 5A browser walkthrough (PROJECT_SPEC.md, architecture.md §10): the
// notification center (D55), debit cards (D56), savings interest (D57) and
// the checking monthly fee (D58), with the day close (D59) underneath.
// Runs after 4B, whose clock ends in September, and moves it on through
// October, November, December and, with 40 days of nothing in between,
// January 10 of the next year. Its members are made here, on the day their
// story starts, with the amounts the hand-worked figures (E13, E14) start
// from (npm run db:walkthrough-member). The first run of every job catches
// up the history's members too.

const S = {
  center: "The bell shows the unread count; a returned payment and a skipped date are in the center with working links; opening one marks it read; Mark all as read; another member's notification is not found",
  card: "The checking page shows its card: last 4, expiry, status; no full number, CVV or network name on the page, in accessible names or in API answers",
  setPin: "Set a PIN: a wrong password is refused with the generic message, each weak PIN and a mismatch are refused, then it is set; the PIN is nowhere on the page or in API answers afterwards",
  changePin: "Change the PIN, with a notification and an email",
  freeze: "Freeze and unfreeze, shown in words and icon, each with a notification",
  lost: "Report lost: confirm dialog; the old card is lost and can't be unfrozen; the replacement has a different last 4 and no PIN; notification and email",
  once: "Double click on Freeze and on Report lost: one change, one replacement",
  accrual: "Savings shows the interest rate 2.00% and APY 2.02%; day by day, Interest earned this month, not yet paid matches the hand-worked figure",
  posting: "The first of the month: interest posted once, dated that day, in history, search, CSV, statement and a notification; the balance goes up by the hand-worked cents",
  feeCharged: "Checking with an average below $500.00: the $5.00 fee is charged on the first, in history and on the statement with the average, with a notification",
  feeMet: "Checking with an average of exactly $500.00: no fee, and the statement says why",
  feeNone: "An account opened that month and one with less than $5.00 available: no fee, with the reason on the statement",
  catchUp: "Nothing ran for 40 days: one run accrues each missed day once and posts each missed month's interest and fee once, dated the day of the run",
  statements: "Statements for two months show interest earned and paid, and the fee decision, for each",
  keyboard: "Keyboard only: notifications, set a PIN, freeze and report lost, focus always visible",
  narrow: "320 px wide with the largest amounts and the longest names: nothing is cut off",
  signedOut: "After sign-out nothing of the member's shows; another member's card is not found",
} as const;

const api = (path: string, status: number | string) => ({ path: `/api/v1${path}`, status });
const CONFIRM_FAILURE = "That didn't match. Check your password and code and try again. After several wrong tries, wait 15 minutes.";
// What a card must never show (D56): a full number, a CVV, a network.
const FULL_NUMBER = /\b(?:\d[ -]?){12,18}\d\b/;
const CVV = /\b(cvv|cvc|cvv2|security code)\b/i;
const NETWORK = /\b(visa|mastercard|master card|american express|amex|discover|maestro|unionpay|jcb)\b/i;
const SECRET_KEYS = /"(cvv|cvc|pan|cardNumber|fullNumber|number|pin|pinHash)"\s*:/i;

interface Member {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  deposits: { checking: number; savings: number };
}

// Hand-worked interest (D57, E13): each day's accrual in millionths of a
// dollar from that day's ending balance in cents; cents rounded down.
const daysIn = (year: number) => (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365);
const accrual = (cents: number, date: string) => Math.floor((cents * 200) / daysIn(Number(date.slice(0, 4))));
const toCents = (micros: number) => Math.floor(micros / 10_000);
const dollars = (cents: number) => formatCents(cents);

test("phase 5a walkthrough", async ({ browser }, info) => {
  // The month runs of jobs take longer than one transfer story.
  test.setTimeout(60 * 60_000);
  const viewport = info.project.use.viewport!;
  let lastAddress = 60;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "5A", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));

  // ── Dates ────────────────────────────────────────────────────────────
  // The year of 4A's January holiday, as 4B. October's first Monday is
  // never the Columbus Day holiday (the second Monday).
  const year = Number(holidayMonday().slice(0, 4));
  const october = (() => {
    for (let date = `${year}-10-01`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const o = (offset: number) => addDays(october, offset);
  const nov = `${year}-11`;
  const dec = `${year}-12`;
  const novFirst = `${nov}-01`;
  const decFirst = `${dec}-01`;
  const janTenth = `${year + 1}-01-10`;
  expect(addDays(decFirst, 40)).toBe(janTenth);
  const expiry = `10/${String((year + 4) % 100).padStart(2, "0")}`;

  // ── Members ──────────────────────────────────────────────────────────
  const person = (firstName: string, lastName: string, checking: number, savings: number): Member => ({
    firstName,
    lastName,
    email: `${firstName.toLowerCase().replace(/[^a-z]/g, "")}.fivea@example.com`,
    password: randomUUID(),
    deposits: { checking, savings },
  });
  const create = (who: Member) =>
    execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  // Cards: Cass's card goes through every change; Pia's takes the refused PINs.
  const cass = person("Cass", "Fivea", 1_000_00, 2_000_00);
  const pia = person("Pia", "Fivea", 1_000_00, 1_000_00);
  // The fee (E14): below $500.00, exactly $500.00, less than $5.00 available.
  const ivy = person("Ivy", "Fivea", 400_00, 1_00);
  const june = person("June", "Fivea", 500_00, 1_00);
  const wren = person("Wren", "Fivea", 4_99, 1_00);
  // Keyboard only; and the largest amounts with the longest names.
  const kit = person("Kit", "Fivea", 1_000_00, 1_000_00);
  const max = { ...person("Maximiliana-Josephine", "Van der Westhuizen-Okonkwo", 400_00, 99_999_999_99), email: "maximiliana.fivea@example.com" };
  // Interest (E13): opens on November 1.
  const nova = person("Nova", "Fivea", 3_000_00, 10_000_00);

  const signIn = async (page: Page, who: Member) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, who.password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
  };
  // An address of the API, as the member's own browser asks it.
  const ask = (page: Page, path: string, method = "GET", body?: unknown) =>
    page.evaluate(
      async ({ path, method, body }) => {
        const token = document.cookie.split("; ").find((part) => /^(__Host-)?sc_csrf=/.test(part))?.split("=")[1] ?? "";
        const answer = await fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token) }, ...(body ? { body: JSON.stringify(body) } : {}) });
        const text = await answer.text();
        return { status: answer.status, text, json: (text ? JSON.parse(text) : { data: {} }) as { description?: string; data: Record<string, unknown> } };
      },
      { path, method, body },
    );
  // Every answer of the API the page received while doing something.
  const answersDuring = async (page: Page, body: () => Promise<void>) => {
    const bodies: Promise<string>[] = [];
    const onResponse = (response: { url(): string; text(): Promise<string> }) => {
      if (new URL(response.url()).pathname.startsWith("/api/v1/")) bodies.push(response.text().catch(() => ""));
    };
    page.on("response", onResponse);
    try {
      await body();
      await settle(page);
    } finally {
      page.off("response", onResponse);
    }
    return Promise.all(bodies);
  };
  // What a person and a screen reader get: the text, and every name.
  const everythingShown = (page: Page) =>
    page.evaluate(() =>
      [
        document.body.innerText,
        ...[...document.querySelectorAll("[aria-label], [title], [alt], [aria-description]")].map((el) =>
          ["aria-label", "title", "alt", "aria-description"].map((name) => el.getAttribute(name) ?? "").join(" "),
        ),
      ].join("\n"),
    );
  // The same, with what is typed in every field: where a PIN could linger.
  const shownAndTyped = async (page: Page) =>
    `${await everythingShown(page)}\n${(await page.locator("input, textarea").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value))).join("\n")}`;
  const openCards = async (page: Page) => {
    await memberNav(page).getByRole("link", { name: "Cards" }).click();
    await expect(page).toHaveURL(/\/cards$/);
    await expect(page.getByTestId("card-face").or(page.getByTestId("card-none"))).toBeVisible();
    await settle(page);
  };
  const last4On = async (page: Page) => /•••• (\d{4})/.exec(await page.getByTestId("card-number").innerText())![1];
  const cardIdOn = async (page: Page) => (await page.getByTestId("card-pin").getAttribute("href"))!.split("/")[2];
  const openPin = async (page: Page, title: string) => {
    await page.getByTestId("card-pin").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await settle(page);
  };
  const fillPin = async (page: Page, password: string, pin: string, again = pin) => {
    await page.locator("#pin-password").fill(password);
    await page.locator("#pin-new").fill(pin);
    await page.locator("#pin-again").fill(again);
  };
  const savePin = async (page: Page) => {
    const answer = page.waitForResponse((response) => /\/api\/v1\/cards\/[^/]+\/pin$/.test(new URL(response.url()).pathname));
    await page.getByTestId("pin-save").click();
    return (await answer).status();
  };
  // The kinds of the notifications shown, newest first.
  const kindsOn = async (page: Page) => {
    const items = await openNotifications(page);
    return items.evaluateAll((rows) => rows.map((row) => row.getAttribute("data-kind")));
  };
  const unreadLabel = (count: number) => (count === 0 ? "No unread notifications" : `${count} unread notification${count === 1 ? "" : "s"}`);
  const expectEmail = async (who: Member, subject: RegExp, count = 1) => {
    await expect.poll(async () => (await emailsTo(who.email)).filter((message) => subject.test(message.subject)).length).toBe(count);
    const [message] = (await emailsTo(who.email)).filter((item) => subject.test(item.subject));
    expect(message.text.trim().endsWith(siteNotice)).toBe(true);
    expect(/demo/i.test(`${message.subject} ${message.text}`.split(siteNotice).join(" "))).toBe(false);
    return message;
  };
  // A finished month's statement, from the account page.
  const openStatement = async (page: Page, type: "checking" | "savings", month: string) => {
    await openAccount(page, type);
    await page.getByRole("link", { name: "Statements" }).click();
    await page.getByTestId("statements").getByRole("link", { name: formatMonth(month) }).click();
    await expect(page.getByTestId("statement")).toBeVisible();
    await settle(page);
  };
  const row = (rows: string[], memo: string) => {
    const found = rows.filter((text) => text.split(" | ")[1] === memo);
    expect(found, memo).toHaveLength(1);
    const [date, , direction, amount, balance] = found[0].split(" | ");
    return { date, direction, amount, balance };
  };
  const monthName = (month: string) => formatMonth(month).split(" ")[0];

  // ── October: the first run of every job, then this spec's members ────
  setClock(o(0), "06:00");
  runAllJobs();
  for (const who of [cass, pia, ivy, june, wren, kit, max]) create(who);

  // ── Notifications and cards (Cass, Pia, June) ────────────────────────
  await w.group([], async () => {
    const page = await newTab();
    let notificationId = "";

    await w.step(
      S.center,
      async () => {
        // Two earlier alerts, made the way 4B makes them: a bill payment
        // the biller returns, and a date skipped for want of money.
        setClock(o(0), "10:00");
        await signIn(page, cass);
        await addPayee(page, PHONE_RETURNS, "Phone");
        await openMoveMoney(page, "billpay");
        await review(page, { payee: payeeOption(PHONE_RETURNS, "Phone"), amount: "45.67" });
        const reference = await send(page, "billpay");
        await openMoveMoney(page, "internal");
        await review(page, { from: "Savings", to: "Checking", amount: "5,000.00", date: o(1) });
        const scheduleId = await setUpSchedule(page);
        setClock(o(0), "16:01");
        runAllJobs();
        setClock(o(1), "06:00");
        runAllJobs();
        setClock(o(2), "06:00");
        runAllJobs();
        setClock(o(2), "10:00");

        // The bell counts what is unread, in its name too.
        await visit(page, "/notifications");
        await expect(page.getByTestId("notification-list")).toBeVisible();
        await settle(page);
        const kinds = await page.getByTestId("notification-item").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-kind")));
        expect(kinds).toEqual(expect.arrayContaining(["bill_payment_returned", "schedule_skipped"]));
        let unread = await page.locator('[data-testid="notification-item"][data-read="false"]').count();
        expect(unread).toBe(kinds.length);
        expect(unread).toBeGreaterThanOrEqual(2);
        expect((await ask(page, "/notifications/unread-count")).json.data.unreadCount).toBe(unread);
        await expect(bell(page)).toHaveAccessibleName(unreadLabel(unread));
        await expect(page.getByTestId("notification-item").first()).toContainText("Unread");
        await w.design(page, "notifications, unread");

        // The returned payment: opening it marks it read; its link works.
        const returned = await openNewest(page, "bill_payment_returned");
        notificationId = new URL(page.url()).pathname.split("/").pop()!;
        await expect(returned.title).toHaveText("Bill payment was returned");
        await expect(returned.link).toHaveText("View the transfer");
        await w.design(page, "a notification");
        unread -= 1;
        await expect(bell(page)).toHaveAccessibleName(unreadLabel(unread));
        await returned.link.click();
        await expect(page.getByTestId("transfer-status")).toHaveText("Returned");
        expect(page.url()).toContain(reference);
        await settle(page);
        await openNotifications(page);
        await expect(page.locator(`[data-testid="notification-item"][data-kind="bill_payment_returned"]`).first()).toHaveAttribute("data-read", "true");
        await expect(page.locator(`[data-testid="notification-item"][data-kind="bill_payment_returned"]`).first()).toContainText("Read");

        // The skipped date: its link goes to the schedule.
        const skipped = await openNewest(page, "schedule_skipped");
        await expect(skipped.title).toHaveText("A scheduled transfer was skipped");
        await expect(skipped.link).toHaveText("View the schedule");
        unread -= 1;
        await expect(bell(page)).toHaveAccessibleName(unreadLabel(unread));
        await skipped.link.click();
        await expect(page.getByTestId("skip-reason")).toHaveText("Skipped: there wasn't enough money available in the account.");
        expect(page.url()).toContain(scheduleId);

        // Mark all as read, when anything is left.
        await openNotifications(page);
        if (unread > 0) {
          await page.getByTestId("mark-all-read").click();
          await expect(page.getByTestId("notifications-notice")).toHaveText("All notifications are marked as read.");
        }
        await expect(page.locator('[data-testid="notification-item"][data-read="false"]')).toHaveCount(0);
        await expect(page.getByTestId("mark-all-read")).toHaveCount(0);
        await expect(bell(page)).toHaveAccessibleName("No unread notifications");
        await w.design(page, "notifications, all read");
        // Safe twice.
        const newest = (await ask(page, "/notifications")).json.data as { notifications: { id: string }[] };
        const again = await ask(page, "/notifications/read-all", "POST", { through: newest.notifications[0].id });
        expect(again.status).toBe(200);
        expect(again.json.data.unreadCount).toBe(0);

        // From another member's browser: not found.
        const other = await newTab();
        await signIn(other, june);
        expect((await ask(other, `/notifications/${notificationId}`)).status).toBe(404);
        await visit(other, `/notifications/${notificationId}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        await w.design(other, "notification not found");
        expect(await other.content()).not.toContain("Phone");
        await other.close();
      },
      { expect: [api("/notifications/[id]", 404)] },
    );

    let cardId = "";
    let last4 = "";
    await w.step(S.card, async () => {
      const answers = await answersDuring(page, async () => {
        await openAccount(page, "checking");
        const summary = page.getByTestId("card-summary");
        await expect(summary.getByRole("heading", { name: "Debit card" })).toBeVisible();
        await expect(summary.getByText(/^•••• \d{4} · Expires \d{2}\/\d{2}$/)).toHaveText(new RegExp(`· Expires ${expiry.replace("/", "\\/")}$`));
        await expect(summary.getByTestId("card-status")).toHaveText("Active");
        await w.design(page, "checking with its card");
        expect([await everythingShown(page)].filter((text) => FULL_NUMBER.test(text) || CVV.test(text) || NETWORK.test(text))).toEqual([]);
        await summary.getByRole("link", { name: "Manage card" }).click();
        await expect(page.getByTestId("card-face")).toBeVisible();
        await settle(page);
      });
      last4 = await last4On(page);
      cardId = await cardIdOn(page);
      await expect(page.getByTestId("card-face")).toHaveAccessibleName(`Debit card ending in ${last4}`);
      await expect(page.getByTestId("card-face")).toContainText("Debit");
      await expect(page.getByTestId("card-face")).toContainText(`Expires ${expiry}`);
      await expect(page.getByTestId("card-face")).toContainText("CASS FIVEA");
      await expect(page.getByTestId("card-status").first()).toHaveText("Active");
      await expect(page.getByTestId("card-pin-state")).toHaveText("No PIN yet");
      await expect(page.getByTestId("card-pin")).toHaveText("Set a PIN");
      await w.design(page, "card");
      const seen = await everythingShown(page);
      expect([FULL_NUMBER, CVV, NETWORK].filter((pattern) => pattern.test(seen)).map(String)).toEqual([]);
      expect(answers.length).toBeGreaterThan(0);
      expect(answers.filter((text) => FULL_NUMBER.test(text) || CVV.test(text) || NETWORK.test(text) || SECRET_KEYS.test(text))).toEqual([]);
      const { json } = await ask(page, "/cards");
      const card = (json.data as { current: Record<string, unknown> }).current;
      expect(card.last4).toBe(last4);
      expect(Object.keys(card).filter((key) => /number|cvv|cvc|pan|pin(?!Set)/i.test(key) && key !== "maskedNumber" && key !== "accountMaskedNumber" && key !== "hasPin")).toEqual([]);
    });

    let pin = "";
    await w.step(
      S.setPin,
      async () => {
        // Pia's card takes the refusals: the PIN route allows 5 tries an
        // hour per member, and the 6th is refused too.
        const refused = await newTab();
        await signIn(refused, pia);
        await openCards(refused);
        const piaLast4 = await last4On(refused);
        await openPin(refused, "Set your card PIN");
        await w.design(refused, "set a PIN");
        await fillPin(refused, `${pia.password}x`, "2580");
        expect(await savePin(refused)).toBe(400);
        await expect(refused.getByTestId("pin-error")).toHaveText(CONFIRM_FAILURE);
        await expect(refused.locator("#pin-new")).toHaveValue("");
        await w.design(refused, "PIN, wrong password");
        const weak: [string, string][] = [
          ["1111", "Choose a PIN that isn't the same digit four times."],
          ["1234", "Choose a PIN that isn't a run of digits, such as 1234 or 9876."],
          ["9876", "Choose a PIN that isn't a run of digits, such as 1234 or 9876."],
          ["8901", "Choose a PIN that isn't a run of digits, such as 1234 or 9876."],
        ];
        for (const [digits, message] of weak) {
          await fillPin(refused, pia.password, digits);
          expect(await savePin(refused)).toBe(400);
          await expect(refused.locator("#pin-new-helper-text")).toHaveText(message);
        }
        await w.design(refused, "PIN, weak");
        await fillPin(refused, pia.password, piaLast4 === "2580" ? "3691" : "2580");
        expect(await savePin(refused)).toBe(429);
        await expect(refused.getByTestId("pin-error")).toBeVisible();
        await openCards(refused);
        await expect(refused.getByTestId("card-pin-state")).toHaveText("No PIN yet");
        await refused.close();

        // Cass: the card's own last 4, then two PINs that differ (the page
        // says so before anything is sent), then a PIN that is right.
        await openPin(page, "Set your card PIN");
        await fillPin(page, cass.password, last4);
        expect(await savePin(page)).toBe(400);
        await expect(page.locator("#pin-new-helper-text")).toHaveText("Choose a PIN that isn't your card's last 4 digits.");
        await fillPin(page, cass.password, "2580", "2581");
        expect(await requestsDuring(page, /\/pin$/, () => page.getByTestId("pin-save").click())).toEqual([]);
        await expect(page.locator("#pin-again-helper-text")).toHaveText("The two PINs aren't the same.");
        await w.design(page, "PIN, not the same");
        const before = await shownAndTyped(page);
        pin = ["5283", "7394", "6052", "3917"].find((digits) => digits !== last4 && !before.includes(digits))!;
        const answers = await answersDuring(page, async () => {
          await fillPin(page, cass.password, pin);
          expect(await savePin(page)).toBe(200);
          await expect(page).toHaveURL(/\/cards$/);
          await expect(page.getByTestId("card-notice")).toHaveText("Your PIN is set.");
        });
        await expect(page.getByTestId("card-pin-state")).toHaveText("PIN set");
        await expect(page.getByTestId("card-pin")).toHaveText("Change PIN");
        await w.design(page, "PIN set");
        expect(answers.filter((text) => text.includes(pin))).toEqual([]);
        expect(await shownAndTyped(page)).not.toContain(pin);
        await page.reload();
        await ready(page);
        await expect(page.getByTestId("card-pin-state")).toHaveText("PIN set");
        expect(await shownAndTyped(page)).not.toContain(pin);
        const alert = await openNewest(page, "card_pin_set");
        await expect(alert.title).toHaveText("Card PIN set");
        await expect(alert.body).toContainText(`The PIN of your debit card •••• ${last4} was set.`);
        expect(await shownAndTyped(page)).not.toContain(pin);
        const message = await expectEmail(cass, /Card PIN set/);
        expect(message.text).not.toContain(pin);
      },
      { expect: [api("/cards/[id]/pin", 400), api("/cards/[id]/pin", 429)] },
    );

    await w.step(S.changePin, async () => {
      await openCards(page);
      await openPin(page, "Change your card PIN");
      await w.design(page, "change the PIN");
      const next = ["4826", "6159", "3071"].find((digits) => digits !== last4 && digits !== pin)!;
      const answers = await answersDuring(page, async () => {
        await fillPin(page, cass.password, next);
        expect(await savePin(page)).toBe(200);
        await expect(page.getByTestId("card-notice")).toHaveText("Your PIN is changed.");
      });
      expect(answers.filter((text) => text.includes(next))).toEqual([]);
      expect(await shownAndTyped(page)).not.toContain(next);
      const alert = await openNewest(page, "card_pin_changed");
      await expect(alert.title).toHaveText("Card PIN changed");
      await expect(alert.body).toContainText(`The PIN of your debit card •••• ${last4} was changed.`);
      await expect(alert.link).toHaveText("View your card");
      await alert.link.click();
      await expect(page).toHaveURL(/\/cards$/);
      const message = await expectEmail(cass, /Card PIN changed/);
      expect(message.text).not.toContain(next);
      expect(message.text).not.toContain(pin);
    });

    await w.step(S.freeze, async () => {
      await openCards(page);
      await page.getByTestId("card-freeze").click();
      await expect(page.getByTestId("card-notice")).toHaveText("Your card is frozen.");
      await expect(page.getByTestId("card-status").first()).toHaveText("Frozen");
      await expect(page.getByTestId("card-status").first()).toHaveAttribute("data-status", "frozen");
      await expect(page.getByTestId("card-status").first().locator("svg")).toHaveCount(1);
      await expect(page.getByTestId("card-freeze")).toHaveText("Unfreeze card");
      await expect(page.getByText("While it's frozen, nothing can be paid with this card.")).toBeVisible();
      await w.design(page, "card frozen");
      const frozen = await openNewest(page, "card_frozen");
      await expect(frozen.title).toHaveText("Card frozen");
      await openCards(page);
      await page.getByTestId("card-freeze").click();
      await expect(page.getByTestId("card-notice")).toHaveText("Your card is active again.");
      await expect(page.getByTestId("card-status").first()).toHaveText("Active");
      await expect(page.getByTestId("card-status").first().locator("svg")).toHaveCount(1);
      await expect(page.getByTestId("card-freeze")).toHaveText("Freeze card");
      const unfrozen = await openNewest(page, "card_unfrozen");
      await expect(unfrozen.title).toHaveText("Card unfrozen");
    });

    let replacement = "";
    await w.step(
      S.lost,
      async () => {
        await openCards(page);
        await page.getByTestId("card-report-lost").click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("Report this card lost?");
        await expect(dialog).toContainText(`The card ending in ${last4} stops for good. This can't be undone.`);
        await w.design(page, "report lost dialog");
        await page.getByTestId("confirm").click();
        await expect(page.getByTestId("card-notice")).toHaveText("Your card is reported lost. Your new card is ready.");
        replacement = await last4On(page);
        expect(replacement).not.toBe(last4);
        await expect(page.getByTestId("card-status").first()).toHaveText("Active");
        await expect(page.getByTestId("card-pin-state")).toHaveText("No PIN yet");
        await expect(page.getByTestId("card-pin")).toHaveText("Set a PIN");
        const lost = page.getByTestId("lost-cards").getByRole("listitem");
        await expect(lost).toHaveCount(1);
        await expect(lost).toContainText(`•••• ${last4}, reported lost ${dateOf(o(2))}`);
        await expect(lost.getByTestId("card-status")).toHaveText("Lost");
        await w.design(page, "card reported lost");
        // The lost card stays lost.
        const unfreeze = await ask(page, `/cards/${cardId}/unfreeze`, "POST");
        expect(unfreeze.status).toBe(409);
        expect(unfreeze.json.description).toBe("This card is reported lost. It can't be used or changed again.");
        await visit(page, `/cards/${cardId}/pin`);
        await expect(page.getByTestId("not-found")).toBeVisible();
        const alert = await openNewest(page, "card_lost");
        await expect(alert.title).toHaveText("Card reported lost");
        await expect(alert.body).toContainText(`Your debit card •••• ${last4} is reported lost and can't be used again. Your new card •••• ${replacement} is ready`);
        await expectEmail(cass, /Card reported lost/);
      },
      { expect: [api("/cards/[id]/unfreeze", 409)] },
    );

    await w.step(S.once, async () => {
      const count = async (kind: string) => (await kindsOn(page)).filter((each) => each === kind).length;
      const frozenBefore = await count("card_frozen");
      await openCards(page);
      const freezes = await requestsDuring(page, /\/freeze$/, async () => {
        await page.getByTestId("card-freeze").dblclick();
        await expect(page.getByTestId("card-notice")).toBeVisible();
        await settle(page);
      });
      expect(freezes.length).toBeGreaterThanOrEqual(1);
      await expect(page.getByTestId("card-status").first()).toHaveText("Frozen");
      expect(await count("card_frozen")).toBe(frozenBefore + 1);
      await openCards(page);
      await page.getByTestId("card-freeze").click();
      await expect(page.getByTestId("card-status").first()).toHaveText("Active");

      const current = await last4On(page);
      await page.getByTestId("card-report-lost").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByTestId("confirm").dblclick();
      await expect(page.getByTestId("card-notice")).toContainText("Your new card is ready.");
      await settle(page);
      await page.reload();
      await ready(page);
      await expect(page.getByTestId("card-face")).toBeVisible();
      await settle(page);
      expect(await last4On(page)).not.toBe(current);
      await expect(page.getByTestId("lost-cards").getByRole("listitem")).toHaveCount(2);
      expect(await count("card_lost")).toBe(2);
      await expectEmail(cass, /Card reported lost/, 2);
      const { json } = await ask(page, "/cards");
      expect((json.data as { lost: unknown[] }).lost).toHaveLength(2);
    });
  });

  // ── Interest and the fee (Nova, Ivy, June, Wren) ─────────────────────
  // Nova's savings (E13): $10,000.00 from November 1, $12,500.00 from
  // November 15. Each day accrues on its own ending balance.
  const novBalance = (date: string) => (date < `${nov}-15` ? 10_000_00 : 12_500_00);
  const novDays = Array.from({ length: 30 }, (_, i) => addDays(novFirst, i));
  const earnedBefore = (day: string) => toCents(novDays.filter((date) => date < day).reduce((sum, date) => sum + accrual(novBalance(date), date), 0));
  const novMicros = novDays.reduce((sum, date) => sum + accrual(novBalance(date), date), 0);
  const novPaid = toCents(novMicros);
  const novCarry = novMicros - novPaid * 10_000;
  const decBalance = 12_500_00 + novPaid;
  const decMicros = Array.from({ length: 31 }, (_, i) => accrual(decBalance, addDays(decFirst, i))).reduce((a, b) => a + b, 0) + novCarry;
  const decPaid = toCents(decMicros);
  const decCarry = decMicros - decPaid * 10_000;
  const janEarned = toCents(Array.from({ length: 9 }, (_, i) => accrual(decBalance, addDays(`${year + 1}-01-01`, i))).reduce((a, b) => a + b, 0) + decCarry);
  // The worked example in architecture.md §4 (E13) is for 2027.
  if (year === 2027) expect([novMicros, novPaid, novCarry, decPaid, decCarry, janEarned]).toEqual([18_630_126, 18_63, 126, 21_26, 4_638, 6_16]);

  await w.group([], async () => {
    const page = await newTab();
    const savings = async () => {
      await page.reload();
      await ready(page);
      await expect(page.getByTestId("interest-earned")).toBeVisible();
      await settle(page);
    };

    await w.step(S.accrual, async () => {
      setClock(novFirst, "06:00");
      runAllJobs();
      create(nova);
      setClock(novFirst, "10:00");
      await signIn(page, nova);
      await openAccount(page, "savings");
      await expect(page.getByTestId("interest-rate")).toHaveText("2.00%");
      await expect(page.getByTestId("interest-apy")).toHaveText("2.02%");
      await expect(page.getByText("Interest rate", { exact: true })).toBeVisible();
      await expect(page.getByText("Annual percentage yield (APY)", { exact: true })).toBeVisible();
      await expect(page.getByText("Interest earned this month, not yet paid", { exact: true })).toBeVisible();
      await expect(page.getByTestId("interest-earned")).toHaveText("$0.00");
      await expect(page.getByTestId("interest-paid-year")).toHaveText("$0.00");
      expect(await page.locator("main").innerText()).not.toMatch(/\bAPR\b/);
      await w.design(page, "savings with interest");
      const seen: string[] = [];
      for (const day of novDays.slice(1)) {
        setClock(day, "06:00");
        runAllJobs();
        await savings();
        const shown = await page.getByTestId("interest-earned").innerText();
        seen.push(`${day} ${shown}`);
        expect(shown, day).toBe(dollars(earnedBefore(day)));
        if (day === `${nov}-15`) {
          setClock(day, "10:00");
          await transfer(page, "internal", { from: "Checking", to: "Savings", amount: "2,500.00" });
          await openAccount(page, "savings");
        }
      }
      if (year === 2027) expect(seen.filter((text) => /-(02|15|16|30) /.test(text))).toEqual([`${nov}-02 $0.54`, `${nov}-15 $7.67`, `${nov}-16 $8.35`, `${nov}-30 $17.94`]);
    });

    await w.step(S.posting, async () => {
      setClock(decFirst, "06:00");
      runAllJobs();
      // Safe twice.
      runAllJobs();
      setClock(decFirst, "10:00");
      await openAccount(page, "savings");
      const paid = row(await rowsOn(page), `Interest for ${monthName(nov)}`);
      expect(paid).toEqual({ date: dateOf(decFirst), direction: "Credit", amount: expect.stringContaining(dollars(novPaid)), balance: expect.stringContaining(dollars(decBalance)) });
      await expect(page.getByTestId("interest-earned")).toHaveText(dollars(toCents(novCarry)));
      await expect(page.getByTestId("interest-paid-year")).toHaveText(dollars(novPaid));
      await w.design(page, "savings after interest");
      await openFilters(page);
      await page.locator("#filter-search").fill("interest");
      await applyFilters(page);
      expect((await rowsOn(page)).map((text) => text.split(" | ")[1])).toEqual([`Interest for ${monthName(nov)}`]);
      await w.design(page, "search for interest");
      const csv = parseCsv((await downloadCsv(page)).text);
      expect(csv.slice(1).map((cells) => [cells[0], cells[1], cells[2], cells[4], cells[5], cells[6]])).toEqual([
        [decFirst, `Interest for ${monthName(nov)}`, "Interest", "Credit", (novPaid / 100).toFixed(2), (decBalance / 100).toFixed(2)],
      ]);
      await openStatement(page, "savings", nov);
      await expect(page.getByTestId("statement-interest")).toContainText(`Interest earned in ${monthName(nov)}: ${dollars(novPaid)}, paid on ${formatDate(decFirst)}.`);
      await w.design(page, "statement with interest");
      const alert = await openNewest(page, "interest_paid");
      await expect(alert.title).toHaveText("Interest paid");
      await expect(alert.body).toContainText(`${dollars(novPaid)} interest for ${monthName(nov)} was paid into your savings ••••`);
      await expect(alert.link).toHaveText("View the statement");
      await alert.link.click();
      await expect(page.getByTestId("statement-interest")).toContainText(`Interest earned in ${monthName(nov)}: ${dollars(novPaid)}`);
      expect((await kindsOn(page)).filter((kind) => kind === "interest_paid")).toHaveLength(1);
    });

    await w.step(S.feeCharged, async () => {
      const fee = await newTab();
      await signIn(fee, ivy);
      await openAccount(fee, "checking");
      const charged = row(await rowsOn(fee), `Monthly service fee for ${monthName(nov)}`);
      expect(charged).toEqual({ date: dateOf(decFirst), direction: "Debit", amount: expect.stringContaining("$5.00"), balance: expect.stringContaining("$395.00") });
      await w.design(fee, "checking with a fee");
      await openStatement(fee, "checking", nov);
      await expect(fee.getByTestId("statement-fee")).toContainText(`Monthly service fee: $5.00, charged on ${formatDate(decFirst)}. Average daily balance $400.00.`);
      await w.design(fee, "statement with a fee");
      // The month it opened: no fee.
      await openStatement(fee, "checking", `${year}-10`);
      await expect(fee.getByTestId("statement-fee")).toContainText("No monthly service fee for the month the account opened.");
      const alert = await openNewest(fee, "fee_charged");
      await expect(alert.title).toHaveText("Monthly service fee charged");
      await expect(alert.body).toContainText(`A monthly service fee of $5.00 for ${monthName(nov)} was charged to your checking ••••`);
      await expect(alert.link).toHaveText("View the statement");
      await fee.close();
    });

    await w.step(S.feeMet, async () => {
      const met = await newTab();
      await signIn(met, june);
      await openAccount(met, "checking");
      expect((await rowsOn(met)).filter((text) => text.includes("Monthly service fee"))).toEqual([]);
      await openStatement(met, "checking", nov);
      await expect(met.getByTestId("statement-fee")).toContainText("No monthly service fee: the average daily balance was $500.00 or more.");
      await w.design(met, "statement, no fee");
      expect(await kindsOn(met)).not.toContain("fee_charged");
      await met.close();
    });

    await w.step(S.feeNone, async () => {
      await openStatement(page, "checking", nov);
      await expect(page.getByTestId("statement-fee")).toContainText("No monthly service fee for the month the account opened.");
      expect(await kindsOn(page)).not.toContain("fee_charged");
      const short = await newTab();
      await signIn(short, wren);
      await openAccount(short, "checking");
      expect((await rowsOn(short)).filter((text) => text.includes("Monthly service fee"))).toEqual([]);
      await openStatement(short, "checking", nov);
      await expect(short.getByTestId("statement-fee")).toContainText(`No monthly service fee: less than $5.00 was available on ${formatDate(decFirst)}.`);
      await w.design(short, "statement, not enough available");
      expect(await kindsOn(short)).not.toContain("fee_charged");
      await short.close();
    });

    await w.step(S.catchUp, async () => {
      // Nothing runs from December 1 to January 10: one run does it all.
      setClock(janTenth, "06:00");
      const printed = runAllJobs();
      expect(printed).toContain("interest-accrual");
      expect(printed).toContain("interest-posting");
      runAllJobs();
      setClock(janTenth, "10:00");
      await openAccount(page, "savings");
      const rows = await rowsOn(page);
      const paid = row(rows, `Interest for ${monthName(dec)}`);
      expect(paid).toEqual({ date: dateOf(janTenth), direction: "Credit", amount: expect.stringContaining(dollars(decPaid)), balance: expect.stringContaining(dollars(decBalance + decPaid)) });
      row(rows, `Interest for ${monthName(nov)}`);
      await expect(page.getByTestId("interest-earned")).toHaveText(dollars(janEarned));
      await expect(page.getByTestId("interest-paid-year")).toHaveText(dollars(decPaid));
      await w.design(page, "savings after 40 days");
      expect((await kindsOn(page)).filter((kind) => kind === "interest_paid")).toHaveLength(2);
      const fee = await newTab();
      await signIn(fee, ivy);
      await openAccount(fee, "checking");
      const feeRows = await rowsOn(fee);
      expect(row(feeRows, `Monthly service fee for ${monthName(dec)}`)).toEqual({ date: dateOf(janTenth), direction: "Debit", amount: expect.stringContaining("$5.00"), balance: expect.stringContaining("$390.00") });
      row(feeRows, `Monthly service fee for ${monthName(nov)}`);
      expect((await kindsOn(fee)).filter((kind) => kind === "fee_charged")).toHaveLength(2);
      await fee.close();
    });

    await w.step(S.statements, async () => {
      await openStatement(page, "savings", nov);
      await expect(page.getByTestId("statement-interest")).toContainText(`Interest earned in ${monthName(nov)}: ${dollars(novPaid)}, paid on ${formatDate(decFirst)}.`);
      await openStatement(page, "savings", dec);
      await expect(page.getByTestId("statement-interest")).toContainText(`Interest earned in ${monthName(dec)}: ${dollars(decPaid)}, paid on ${formatDate(janTenth)}.`);
      expect(row(await rowsOn(page), `Interest for ${monthName(nov)}`).amount).toContain(dollars(novPaid));
      await w.design(page, "December statement, savings");
      await openStatement(page, "checking", nov);
      await expect(page.getByTestId("statement-fee")).toContainText("No monthly service fee for the month the account opened.");
      await openStatement(page, "checking", dec);
      await expect(page.getByTestId("statement-fee")).toContainText("No monthly service fee: the average daily balance was $500.00 or more.");
      const fee = await newTab();
      await signIn(fee, ivy);
      await openStatement(fee, "checking", nov);
      await expect(fee.getByTestId("statement-fee")).toContainText(`Monthly service fee: $5.00, charged on ${formatDate(decFirst)}. Average daily balance $400.00.`);
      await openStatement(fee, "checking", dec);
      await expect(fee.getByTestId("statement-fee")).toContainText(`Monthly service fee: $5.00, charged on ${formatDate(janTenth)}. Average daily balance $395.00.`);
      expect(row(await rowsOn(fee), `Monthly service fee for ${monthName(nov)}`).amount).toContain("$5.00");
      await w.design(fee, "December statement, checking");
      await fee.close();
    });
  });

  // ── Keyboard only (Kit) ──────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.keyboard, async () => {
      setClock(janTenth, "10:30");
      runAllJobs();
      const stops: FocusStop[] = [];
      const tabTo = async (what: string | RegExp) => {
        for (let i = 0; i < 80; i++) {
          await page.keyboard.press("Tab");
          const stop = await focusStop(page);
          if (!stop) continue;
          stops.push(stop);
          if (typeof what === "string" ? stop.what === what || stop.id === what : what.test(stop.what)) return;
        }
        throw new Error(`Not reached with Tab: ${what}; stops: ${stops.map((stop) => stop.what).join(", ")}`);
      };
      const press = async (what: string | RegExp) => {
        await tabTo(what);
        await page.keyboard.press("Enter");
      };
      await signIn(page, kit);
      await press(/unread notification/);
      await expect(page).toHaveURL(/\/notifications$/);
      await expect(page.getByTestId("notification-list")).toBeVisible();
      await settle(page);
      await press(/^a "Interest paid/);
      await expect(page.getByTestId("notification-title")).toHaveText("Interest paid");
      await settle(page);
      await press('a "View the statement"');
      await expect(page.getByTestId("statement-interest")).toBeVisible();
      await settle(page);
      await press('a "Cards"');
      await expect(page.getByTestId("card-face")).toBeVisible();
      await settle(page);
      await press('a "Set a PIN"');
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Set your card PIN");
      await settle(page);
      await tabTo("pin-password");
      await page.keyboard.type(kit.password);
      await tabTo("pin-new");
      await page.keyboard.type("4826");
      await tabTo("pin-again");
      await page.keyboard.type("4826");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("card-notice")).toHaveText("Your PIN is set.");
      await expect(page.getByTestId("card-notice")).toBeFocused();
      await press('button "Freeze card"');
      await expect(page.getByTestId("card-notice")).toHaveText("Your card is frozen.");
      await press('button "Unfreeze card"');
      await expect(page.getByTestId("card-notice")).toHaveText("Your card is active again.");
      await press('button "Report lost"');
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("button", { name: "Keep card" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByTestId("confirm")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("card-notice")).toHaveText("Your card is reported lost. Your new card is ready.");
      await expect(page.getByTestId("card-notice")).toBeFocused();
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
    });
  });

  // ── The narrowest phone, then signed out (Maximiliana, Kit) ──────────
  await w.group([], async () => {
    const page = await newTab();
    let cardId = "";
    let notificationId = "";
    let last4 = "";

    await w.step(S.narrow, async () => {
      setClock(janTenth, "11:00");
      await page.setViewportSize({ width: 320, height: 640 });
      const at = (what: string) => w.design(page, `320 px, ${what}`);
      await signIn(page, max);
      await at("home");
      await openNotifications(page);
      await at("notifications");
      const fee = await openNewest(page, "fee_charged");
      notificationId = new URL(page.url()).pathname.split("/").pop()!;
      await expect(fee.title).toHaveText("Monthly service fee charged");
      await at("a notification");
      await openNewest(page, "interest_paid");
      await at("interest notification");
      await openAccount(page, "checking");
      await expect(page.getByTestId("card-summary")).toBeVisible();
      await at("checking with its card and fees");
      await openAccount(page, "savings");
      await expect(page.getByTestId("interest-earned")).toBeVisible();
      await at("savings with the largest interest");
      await openStatement(page, "savings", nov);
      await at("statement with the largest interest");
      await openStatement(page, "checking", dec);
      await at("statement with a fee");
      await openCards(page);
      last4 = await last4On(page);
      cardId = await cardIdOn(page);
      // Over 26 letters with the first name or its initial: the last name alone (D56).
      await expect(page.getByTestId("card-face")).toContainText("VAN DER WESTHUIZEN-OKONKWO");
      await at("card with the longest name");
      await openPin(page, "Set your card PIN");
      await at("set a PIN");
      await openCards(page);
      await page.getByTestId("card-freeze").click();
      await expect(page.getByTestId("card-status").first()).toHaveText("Frozen");
      await at("card frozen");
      await page.getByTestId("card-freeze").click();
      await expect(page.getByTestId("card-status").first()).toHaveText("Active");
      await page.getByTestId("card-report-lost").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await at("report lost dialog");
      await page.getByTestId("confirm").click();
      await expect(page.getByTestId("lost-cards")).toBeVisible();
      await at("lost cards");
      last4 = await last4On(page);
      cardId = await cardIdOn(page);
      await page.setViewportSize(viewport);
    });

    await w.step(
      S.signedOut,
      async () => {
        await openCards(page);
        await signOut(page);
        for (let i = 0; i < 3; i++) {
          await page.goBack();
          await expect(page).toHaveURL(/\/sign-in/);
          await ready(page);
          const seen = await page.content();
          expect([max.lastName, "MAXIMILIANA", `•••• ${last4}`, "Interest for", "$99,999", "Monthly service fee"].filter((text) => seen.includes(text))).toEqual([]);
        }
        for (const path of ["/cards", `/cards/${cardId}/pin`, "/notifications", `/notifications/${notificationId}`]) {
          await visit(page, path);
          await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
        }
        // From another member's browser: not found, and nothing changes.
        const other = await newTab();
        await signIn(other, kit);
        expect((await ask(other, `/cards/${cardId}`)).status).toBe(404);
        expect((await ask(other, `/cards/${cardId}/freeze`, "POST")).status).toBe(404);
        expect((await ask(other, `/cards/${cardId}/report-lost`, "POST")).status).toBe(404);
        expect((await ask(other, `/cards/${cardId}/pin`, "POST", { password: kit.password, pin: "4826", pinAgain: "4826" })).status).toBe(404);
        await visit(other, `/cards/${cardId}/pin`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        await w.design(other, "card not found");
        expect(await other.content()).not.toContain(last4);
        // Maximiliana's card is as she left it.
        const own = await newTab();
        await signIn(own, max);
        await openCards(own);
        expect(await last4On(own)).toBe(last4);
        await expect(own.getByTestId("card-status").first()).toHaveText("Active");
        await expect(own.getByTestId("card-pin-state")).toHaveText("No PIN yet");
      },
      { expect: [api("/cards/[id]", 404), api("/cards/[id]/freeze", 404), api("/cards/[id]/report-lost", 404), api("/cards/[id]/pin", 404)] },
    );
  });

  w.finish();
});

