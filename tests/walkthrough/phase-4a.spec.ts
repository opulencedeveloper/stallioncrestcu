import { expect, test, type Page } from "@playwright/test";
import { formatMonth } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { parseCsv } from "../support/csv";
import type { PastMember } from "../support/history";
import type { WalkthroughHistory } from "../support/walkthrough-history";
import { applyFilters, clearFilters, downloadCsv, openAccount, openFilters, rowsOn } from "./account-actions";
import {
  expectHome, fillSignUp, openMembership, focusStop, masked as maskedEmail, memberNav, pathOf, ready, requestsDuring, signOut, submitCode, submitSignIn, submitSignUp, visit, type FocusStop, type Person,
} from "./actions";
import {
  addDays, ALSO_WORKS, cancelButton, chooseSample, CLOSED, dateOf, expectMoney, expectState, holidayMonday, link, linkedRow, moveClock, NO_ACCOUNT, NO_MONEY, openLinkedAccounts, openTransfer,
  openTransfers, pressCancel, pressLink, pressReviewLink, runJobs, runJobsAt, stepsOn, submitExternal, transferRow, Wallet, weekdayOf, WORKS,
} from "./external-actions";
import { codeSentTo, emailsTo, expectCodeNowhere, failNextEmail } from "./mailbox";
import { openNewest, openNotifications } from "./notification-actions";
import { requestReset, submitReset } from "./security-actions";
import { settle, Walkthrough } from "./support";
import { errorAt, expectDone, expectTitle, fillDetails, listen, MONEY_POST, openMoveMoney, pressReview, review, send, SENT, summary, TITLES, transfer, watchHeadings } from "./transfer-actions";

// Phase 4A browser walkthrough (PROJECT_SPEC.md, architecture.md §10):
// codes by email, linked accounts, transfers with other banks, the jobs and
// the calendar. Runs last: it moves the walkthrough database's clock forward
// to a January weekend with a Monday holiday and never back. Quinn, Harper,
// Rowan, Skyler and Emerson were created right after the reset
// (tests/support/walkthrough-history.ts).

const S = {
  signUpCode: "Sign-up: the page says a code was sent; no page, page source or API answer holds it, and the code from the email works",
  resetCode: "Password reset from a browser that never signed in: the code goes to the member's email and works; an unknown address looks the same",
  inboxGone: "The old Inbox address is not found, and no link to it is left",
  sendFails: "Sending fails at sign-up: the page says so, and sending again works",
  link: "Link an account: bank, type, account number twice, nickname, review; the same one again is refused",
  sendOut: "Money out before the cut-off: the review names the dates, available goes down, current stays, pending",
  settle: "Cut-off and settlement: state, dates, balances, history and both pages after each step",
  dates: "After the cut-off, and before a weekend with a Monday holiday: it happens on the dates shown",
  cancel: "Cancel while pending gives back the money and the limit; after the cut-off there is no Cancel",
  bringIn: "Money in: added and on hold, then available on the right day",
  onHold: "Money on hold from another bank can't be sent on",
  returnedOut: "A returned transfer out: the money is back, with the reason, an alert and an email",
  returnedIn: "A returned transfer in after the rest of the account was spent: never below zero",
  catchUp: "Nothing ran for a week: one run puts everything right, with today's dates",
  limits: "Form errors, not enough money, and each limit: nothing is sent",
  once: "Double click, lost answer and Try again, Back and reload: one transfer each",
  transfersPage: "Transfers page: filters, details and empty state; another member's transfer is not found",
  texts: "Statement, search and CSV show the new types",
  remove: "Remove a linked account: refused while in use, then works",
  newRecipient: "Someone new: $500.00 in all for 24 hours, then a larger one goes through",
  jobRoute: "The job address without the secret, with a wrong one and with only cookies: refused, and nothing runs",
  keyboard: "Keyboard only: linking, sending and cancelling, focus always visible",
  narrow: "320 px wide with the largest amounts and longest names: nothing is cut off",
  states: "The new pages while loading, when they can't be loaded, for a transfer that failed, and after sign-out",
} as const;

const api = (path: string, status: number | string) => ({ path: `/api/v1${path}`, status });
// No job route without it; never in a message.
const jobsSecret = process.env.WALKTHROUGH_JOBS_SECRET ?? "";

test("phase 4a walkthrough", async ({ browser }, info) => {
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  const person = (firstName: string): Person => ({ firstName, lastName: "Walkthrough", email: `${firstName.toLowerCase()}.${run}@example.com` });
  const { quinn, harper, rowan, skyler, emerson, max } = JSON.parse(process.env.WALKTHROUGH_HISTORY ?? "null") as WalkthroughHistory;
  let lastAddress = 10;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "4A", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));

  const signIn = async (page: Page, who: PastMember) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, who.password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
  };
  const walletOf = (who: PastMember) => new Wallet(who.deposits as { checking: number; savings: number });
  const numberOf = async (page: Page, type: "checking" | "savings") => {
    await memberNav(page).getByRole("link", { name: "Home" }).click();
    return /••••\d{4}/.exec(await page.getByTestId(`account-${type}`).getByRole("link").innerText())![0];
  };
  const sendsDuring = (page: Page, body: () => Promise<void>) => requestsDuring(page, MONEY_POST, body);
  const timing = (page: Page) => page.getByTestId("external-timing");
  const pendingOn = (page: Page) => page.getByTestId("pending-transfers").getByTestId("transfer-row");

  // ── Codes go by email ────────────────────────────────────────────────
  await w.group([], async () => {
    const morgan = person("Marlow");
    const page = await newTab();
    const heard = listen(page);

    await w.step(S.signUpCode, async () => {
      await visit(page, "/sign-up");
      await fillSignUp(page, morgan);
      await submitSignUp(page, morgan);
      const code = await codeSentTo(morgan.email, "verification_code");
      await expectCodeNowhere(page, code);
      expect((await heard()).includes(code)).toBe(false);
      const [message] = await emailsTo(morgan.email);
      expect(message.text.trim().endsWith("Student project. Not a real financial institution.")).toBe(true);
      expect(/demo|https?:/i.test(`${message.subject} ${message.text}`)).toBe(false);
      await submitCode(page, code);
      await expectHome(page, morgan);
      expect((await heard()).includes(code)).toBe(false);
      await settle(page);
    });

    await w.step(
      S.resetCode,
      async () => {
        const stranger = await newTab();
        const heardByStranger = listen(stranger);
        await visit(stranger, "/forgot-password");
        const unknown = await requestReset(stranger, `nobody.${run}@example.com`);
        await visit(stranger, "/forgot-password");
        const askedAt = Date.now();
        expect(await requestReset(stranger, morgan.email)).toBe(unknown);
        const code = await codeSentTo(morgan.email, "password_reset_code", askedAt);
        await expectCodeNowhere(stranger, code);
        expect((await heardByStranger()).includes(code)).toBe(false);
        expect(await emailsTo(`nobody.${run}@example.com`)).toHaveLength(0);
        await stranger.locator("main").getByRole("link", { name: "Enter the code" }).click();
        const password = "copper meadow whistle 58";
        expect((await submitReset(stranger, code, password)).status()).toBe(200);
        await expect(stranger.getByTestId("reset-done")).toBeVisible();
        await ready(stranger);
        await submitSignIn(stranger, morgan.email, password);
        await expectHome(stranger, morgan);
        await settle(stranger);
      },
    );

    await w.step(
      S.inboxGone,
      async () => {
        const visitor = await newTab();
        const member = await newTab();
        await signIn(member, quinn);
        for (const tab of [visitor, member]) {
          for (const address of ["/demo-inbox", "/inbox"]) {
            expect((await visit(tab, address))!.status()).toBe(404);
            await expect(tab.getByTestId("not-found")).toBeVisible();
          }
          expect((await tab.request.get("/api/v1/demo-inbox")).status()).toBe(404);
        }
        const look = async (tab: Page, address: string) => {
          await visit(tab, address);
          await expect(tab.locator('a[href*="inbox" i]')).toHaveCount(0);
          expect(/inbox/i.test(await tab.locator("body").innerText())).toBe(false);
        };
        for (const address of ["/", "/sign-in", "/sign-up", "/verify-email", "/forgot-password", "/reset-password"]) await look(visitor, address);
        for (const address of ["/dashboard", "/accounts", "/move-money", "/security"]) await look(member, address);
      },
      { expect: ["/demo-inbox", "/inbox"].map((path) => ({ path, status: 404 })) },
    );

    await w.step(S.sendFails, async () => {
      const parker = person("Parker");
      const applying = await newTab();
      await visit(applying, "/sign-up");
      await fillSignUp(applying, parker);
      failNextEmail();
      await openMembership(applying);
      await expect(applying.getByRole("heading", { name: "Verify your email" })).toBeVisible();
      await expect(applying.locator("main").getByRole("alert")).toContainText("We couldn't send the email with your code. Send it again.");
      await expect(applying.getByTestId("verify-sent-to")).toHaveText(`Your code goes to ${maskedEmail(parker.email)}.`);
      await w.design(applying, "the email couldn't be sent");
      const askedAt = Date.now();
      await applying.getByRole("button", { name: "Send it again" }).click();
      const code = await codeSentTo(parker.email, "verification_code", askedAt);
      await expect(applying.locator("main")).not.toContainText("We couldn't send the email");
      await submitCode(applying, code);
      await expectHome(applying, parker);
    });
  });

  // ── Linking, and money out (Quinn) ───────────────────────────────────
  // Days before and after the holiday Monday, which is day 0.
  const holiday = holidayMonday();
  const day = (offset: number) => addDays(holiday, offset);
  const has = walletOf(quinn);
  const numbers = { checking: "", savings: "" };
  // With its nickname before it is sent; a transfer keeps the bank's own name.
  const LINKED = `House money: ${WORKS.name}`;
  const outText = `To ${WORKS.name}`;
  let first = "";

  await w.group([], async () => {
    const page = await newTab();

    await w.step(
      S.link,
      async () => {
        moveClock(day(-7), "10:00");
        await signIn(page, quinn);
        numbers.checking = await numberOf(page, "checking");
        numbers.savings = await numberOf(page, "savings");
        await openLinkedAccounts(page);
        await expect(page.getByTestId("linked-empty")).toBeVisible();
        await w.design(page, "nothing linked");
        // From the transfer, and back to it afterwards.
        await memberNav(page).getByRole("link", { name: "Move money" }).click();
        await w.design(page, "three choices");
        await page.getByRole("button", { name: TITLES.external }).click();
        await expect(page.getByTestId("none-linked")).toBeVisible();
        await w.design(page, "no linked account yet");
        await page.getByTestId("none-linked").getByRole("link", { name: "Link an account" }).click();
        await expectTitle(page, "Link an account");
        await settle(page);
        await w.design(page, "find your bank");
        await pressReviewLink(page);
        await expect(page.locator("#link-routingNumber-helper-text")).toHaveText("A routing number has 9 digits.");
        await expect(page.locator("#link-type-error")).toHaveText("Choose the type of account");
        await expect(page.locator("#link-accountNumber-helper-text")).toHaveText("Account numbers at this bank have 12 digits and start with 99.");
        await expect(page.locator("#link-routingNumber")).toBeFocused();
        await w.design(page, "nothing filled in");

        // The same choice open in a second tab.
        const second = await w.openTab(page.context());
        await visit(second, "/move-money/linked-accounts/new");
        await chooseSample(second, WORKS);

        await chooseSample(page, WORKS, "House money");
        await pressLink(page);
        await expectTitle(page, TITLES.external);
        await expect.poll(() => pathOf(page)).toBe("/move-money?kind=external");
        await expect(page.locator("#transfer-linkedId option")).toHaveText([LINKED]);

        await pressLink(second);
        await expect(second.getByTestId("link-error")).toHaveText("You linked this account already.");
        await w.design(second, "linked already");
        await second.close();

        await link(page, NO_ACCOUNT, "Old book");
        await w.design(page, "linked accounts");
        await page.getByRole("button", { name: `Edit nickname: ${NO_ACCOUNT.name}` }).click();
        await page.getByRole("textbox", { name: "Nickname" }).fill("Passbook");
        await w.design(page, "editing a nickname");
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByTestId("linked-notice")).toHaveText("The nickname is saved.");
        await expect(linkedRow(page, NO_ACCOUNT).getByTestId("linked-nickname")).toHaveText("Passbook");
      },
      { expect: [api("/linked-accounts", 409)] },
    );

    await w.step(S.sendOut, async () => {
      await openMoveMoney(page, "external");
      await w.design(page, "external details");
      await review(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "1,234.56" });
      const rows = { From: `Checking ${numbers.checking}`, To: LINKED, Amount: "$1,234.56", "Leaves your account": dateOf(day(-7)), "Reaches the other bank": dateOf(day(-6)) };
      expect(await summary(page)).toEqual(rows);
      await expect(timing(page)).toContainText(`Submitted before 4:00 PM ET, so it starts today, ${weekdayOf(day(-7))}.`);
      await expect(timing(page)).toContainText(`it reaches the other bank on ${weekdayOf(day(-6))}`);
      await w.design(page, "external review, money out");
      // Looking is not sending.
      await expectMoney(page, has);
      await openMoveMoney(page, "external");
      await review(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "1,234.56" });
      first = await send(page, "external");
      expect(await summary(page)).toEqual({ ...rows, To: WORKS.name, Submitted: dateOf(day(-7)), Reference: first });
      await w.design(page, "external done, money out");
      has.held.checking += 1_234_56;
      await expectMoney(page, has);
      await openAccount(page, "checking");
      await expect(page.getByTestId("available")).toHaveText(formatCents(has.available("checking")));
      await expect(page.getByTestId("current")).toHaveText(formatCents(has.current.checking));
      await expect(pendingOn(page)).toHaveCount(1);
      await expect(pendingOn(page)).toContainText(outText);
      await expect(pendingOn(page)).toContainText("$1,234.56 on hold");
      await expect(pendingOn(page).getByTestId("transfer-status")).toHaveText("Pending");
      expect((await rowsOn(page))[0]).not.toContain(WORKS.name);
      await w.design(page, "a pending transfer");
      await openAccount(page, "savings");
      await expect(page.getByTestId("pending-transfers")).toHaveCount(0);
      await expectState(page, first, "Pending", [["pending", day(-7)]]);
      await expect(page.getByTestId("transfer-next")).toContainText(`You can cancel it until ${weekdayOf(day(-7))}, 4:00 PM ET.`);
      await w.design(page, "pending");
    });

    await w.step(S.settle, async () => {
      const bothPages = async (state: string, steps: [string, string][], next: string | null) => {
        await expectMoney(page, has);
        await openAccount(page, "checking");
        await expect(page.getByTestId("current")).toHaveText(formatCents(has.current.checking));
        await expect(page.getByTestId("pending-transfers")).toHaveCount(0);
        expect(await rowsOn(page)).toEqual([...has.rows("checking"), openingRow("checking")]);
        await expectState(page, first, state, steps);
        await expect(cancelButton(page)).toHaveCount(0);
        if (next) await expect(page.getByTestId("transfer-next")).toContainText(next);
        else await expect(page.getByTestId("transfer-next")).toHaveCount(0);
      };
      const openingRow = (type: "checking" | "savings") => has.row({ date: quinn.openedOn, text: "Opening deposit", cents: quinn.deposits![type], balanceCents: quinn.deposits![type] });
      runJobsAt(day(-7), "16:01");
      has.held.checking -= 1_234_56;
      has.post("checking", day(-7), outText, -1_234_56);
      await bothPages("Processing", [["pending", day(-7)], ["processing", day(-7)]], `It reaches the other bank on ${weekdayOf(day(-6))}.`);
      await w.design(page, "processing");
      runJobsAt(day(-6), "06:00");
      await bothPages("Posted", [["pending", day(-7)], ["processing", day(-7)], ["posted", day(-6)]], `If the other bank can't take the money, it comes back on ${weekdayOf(day(-5))}.`);
      await w.design(page, "posted");
      runJobsAt(day(-5), "06:00");
      await bothPages("Posted", [["pending", day(-7)], ["processing", day(-7)], ["posted", day(-6)], ["finished", day(-5)]], null);
      await w.design(page, "finished");
    });
  });

  await w.group([S.settle], async () => {
    const page = await newTab();

    await w.step(S.dates, async () => {
      await signIn(page, quinn);
      // Wednesday, after 4:00 PM.
      moveClock(day(-5), "17:00");
      await openMoveMoney(page, "external");
      await review(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "50.25" });
      await expect(timing(page)).toContainText(`Submitted after 4:00 PM ET, so it starts on ${weekdayOf(day(-4))}.`);
      expect(await summary(page)).toMatchObject({ "Leaves your account": dateOf(day(-4)), "Reaches the other bank": dateOf(day(-3)) });
      await w.design(page, "review after the cut-off");
      const late = await send(page, "external");
      has.held.checking += 50_25;
      runJobsAt(day(-4), "15:30");
      await expectState(page, late, "Pending", [["pending", day(-5)]]);
      runJobsAt(day(-4), "16:01");
      has.held.checking -= 50_25;
      has.post("checking", day(-4), outText, -50_25);
      await expectState(page, late, "Processing", [["pending", day(-5)], ["processing", day(-4)]]);
      runJobsAt(day(-3), "06:00");
      await expectState(page, late, "Posted", [["pending", day(-5)], ["processing", day(-4)], ["posted", day(-3)]]);

      // Friday, after 4:00 PM: the weekend and the holiday come first.
      moveClock(day(-3), "16:30");
      await openMoveMoney(page, "external");
      await review(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "75" });
      await expect(timing(page)).toContainText(`Submitted after 4:00 PM ET, so it starts on ${weekdayOf(day(1))}.`);
      expect(await summary(page)).toMatchObject({ "Leaves your account": dateOf(day(1)), "Reaches the other bank": dateOf(day(2)) });
      const weekend = await send(page, "external");
      has.held.checking += 75_00;
      moveClock(day(-1), "12:00");
      await openMoveMoney(page, "external");
      await review(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "1" });
      await expect(timing(page)).toContainText(`Today isn't a business day, so it starts on ${weekdayOf(day(1))}.`);
      runJobsAt(holiday, "16:30");
      await expectState(page, weekend, "Pending", [["pending", day(-3)]]);
      await expectMoney(page, has);
      runJobsAt(day(1), "16:01");
      has.held.checking -= 75_00;
      has.post("checking", day(1), outText, -75_00);
      await expectState(page, weekend, "Processing", [["pending", day(-3)], ["processing", day(1)]]);
      await expectMoney(page, has);
      runJobsAt(day(2), "06:00");
      await expectState(page, weekend, "Posted", [["pending", day(-3)], ["processing", day(1)], ["posted", day(2)]]);
      await openAccount(page, "checking");
      expect((await rowsOn(page)).slice(0, 2)).toEqual(has.rows("checking", 2));
    });

    await w.step(
      S.cancel,
      async () => {
        moveClock(day(2), "10:00");
        const whole = { direction: "out", from: "Checking", linked: WORKS.name, amount: "5,000" } as const;
        const kept = await submitExternal(page, whole);
        const given = await submitExternal(page, whole);
        has.held.checking += 10_000_00;
        await expectMoney(page, has);
        const overTheDay = async () => {
          await openMoveMoney(page, "external");
          await fillDetails(page, { ...whole, amount: "0.01" });
          await pressReview(page);
          await expect(errorAt(page, "amount")).toHaveText("You can send to other banks up to $10,000.00 a day. You have $0.00 left today.");
        };
        await overTheDay();
        await w.design(page, "over the daily limit for another bank");
        await openTransfer(page, given);
        await cancelButton(page).click();
        await expect(page.getByRole("dialog")).toContainText("The $5,000.00 on hold is available again right away.");
        await w.design(page, "cancel dialog");
        await page.getByRole("button", { name: "Keep it" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByTestId("transfer-status")).toHaveText("Pending");
        await pressCancel(page);
        await expect(page.getByTestId("cancel-notice")).toHaveText("The transfer is cancelled. No money moved.");
        await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");
        await expect(cancelButton(page)).toHaveCount(0);
        await w.design(page, "cancelled");
        has.held.checking -= 5_000_00;
        await expectMoney(page, has);
        // The limit is back too: the whole $5,000.00 can be sent again.
        await openMoveMoney(page, "external");
        await review(page, whole);

        // 4:00 PM comes while the page with the button is open. No job has run.
        await openTransfer(page, kept);
        await expect(cancelButton(page)).toBeVisible();
        moveClock(day(2), "16:01");
        await pressCancel(page);
        await expect(page.getByTestId("cancel-notice")).toHaveText("It's too late to cancel this transfer.");
        await expect(cancelButton(page)).toHaveCount(0);
        await expect(page.getByTestId("transfer-next")).toContainText("It is about to start and can't be cancelled any more.");
        await w.design(page, "about to start");
        runJobs();
        has.held.checking -= 5_000_00;
        has.post("checking", day(2), outText, -5_000_00);
        await expectState(page, kept, "Processing", [["pending", day(2)], ["processing", day(2)]]);
        await expect(cancelButton(page)).toHaveCount(0);
        await expectState(page, given, "Cancelled", [["pending", day(2)], ["cancelled", day(2)]]);
        await expectMoney(page, has);
      },
      { expect: [api("/transfers/[reference]/cancel", 409)] },
    );
  });

  // ── Money in, on hold, and returned (Quinn) ──────────────────────────
  await w.group([S.cancel], async () => {
    const page = await newTab();
    const inText = `From ${WORKS.name}`;

    await w.step(S.bringIn, async () => {
      moveClock(day(3), "10:00");
      await signIn(page, quinn);
      await openMoveMoney(page, "external");
      await fillDetails(page, { direction: "in" });
      await w.design(page, "external details, money in");
      await review(page, { direction: "in", from: "Savings", linked: WORKS.name, amount: "800" });
      // Settles on Friday; the second business day after that is Tuesday.
      const rows = { From: LINKED, To: `Savings ${numbers.savings}`, Amount: "$800.00", "Added to your account, on hold": dateOf(day(3)), "Ready to use": dateOf(day(8)) };
      expect(await summary(page)).toEqual(rows);
      await w.design(page, "external review, money in");
      const reference = await send(page, "external");
      expect(await summary(page)).toMatchObject({ ...rows, From: WORKS.name });
      await w.design(page, "external done, money in");
      await expectMoney(page, has);
      await openAccount(page, "savings");
      await expect(pendingOn(page)).toContainText("$800.00 not added yet");
      runJobsAt(day(3), "16:01");
      has.post("savings", day(3), inText, 800_00);
      has.held.savings += 800_00;
      const steps: [string, string][] = [["pending", day(3)], ["processing", day(3)]];
      await expectMoney(page, has);
      await expectState(page, reference, "Processing", steps);
      await openAccount(page, "savings");
      expect((await rowsOn(page))[0]).toBe(has.rows("savings", 1)[0]);
      await expect(pendingOn(page)).toContainText("$800.00 on hold");
      await w.design(page, "money in, on hold");
      runJobsAt(day(4), "06:00");
      steps.push(["posted", day(4)]);
      await expectState(page, reference, "Posted", steps);
      await w.design(page, "posted, on hold");
      runJobsAt(day(7), "23:00");
      await expectMoney(page, has);
      await expectState(page, reference, "Posted", steps);
      await expect(page.getByTestId("transfer-next")).toContainText(`You can use it on ${weekdayOf(day(8))}`);
      runJobsAt(day(8), "06:00");
      has.held.savings -= 800_00;
      await expectMoney(page, has);
      await expectState(page, reference, "Posted", [...steps, ["finished", day(8)]]);
      await openAccount(page, "savings");
      await expect(page.getByTestId("pending-transfers")).toHaveCount(0);
    });

    await w.step(S.onHold, async () => {
      moveClock(day(8), "10:00");
      await submitExternal(page, { direction: "in", from: "Savings", linked: WORKS.name, amount: "300" });
      runJobsAt(day(8), "16:01");
      has.post("savings", day(8), inText, 300_00);
      has.held.savings += 300_00;
      await expectMoney(page, has);
      const free = has.available("savings");
      const message = `You have ${formatCents(free)} available in this account. Nothing moved.`;
      const sent = await sendsDuring(page, async () => {
        const amount = formatCents(free + 1);
        for (const [kind, details] of [
          ["internal", { from: "Savings", to: "Checking", amount }],
          ["p2p", { from: "Savings", recipient: harper.email, amount }],
          ["external", { direction: "out", from: "Savings", linked: WORKS.name, amount }],
        ] as const) {
          await openMoveMoney(page, kind);
          await fillDetails(page, details);
          await pressReview(page);
          await expect(errorAt(page, "amount")).toHaveText(message);
        }
        await w.design(page, "more than is available, with money on hold");
      });
      expect(sent).toEqual([]);
      // All that isn't on hold can go.
      await transfer(page, "internal", { from: "Savings", to: "Checking", amount: formatCents(free) });
      has.post("savings", day(8), `To checking ${numbers.checking}`, -free);
      has.post("checking", day(8), `From savings ${numbers.savings}`, free);
      await expectMoney(page, has);
      expect(has.available("savings")).toBe(0);
    });

    await w.step(S.returnedOut, async () => {
      moveClock(day(9), "10:00");
      const reference = await submitExternal(page, { direction: "out", from: "Checking", linked: NO_ACCOUNT.name, amount: "200" });
      has.held.checking += 200_00;
      await expectMoney(page, has);
      runJobsAt(day(9), "16:01");
      has.held.checking -= 200_00;
      has.post("checking", day(9), `To ${NO_ACCOUNT.name}`, -200_00);
      await expectMoney(page, has);
      runJobsAt(day(10), "06:00");
      const steps: [string, string][] = [["pending", day(9)], ["processing", day(9)], ["posted", day(10)]];
      await expectState(page, reference, "Posted", steps);
      // Friday: it comes back, and the $300.00 from step before is free.
      runJobsAt(day(11), "06:00");
      has.post("checking", day(11), `Returned: to ${NO_ACCOUNT.name}`, 200_00);
      has.held.savings -= 300_00;
      await expectMoney(page, has);
      await expectState(page, reference, "Returned", [...steps, ["returned", day(11)]]);
      await expect(page.getByTestId("transfer-reason")).toHaveText("It was returned because the other bank found no account there that takes money.");
      await w.design(page, "returned, money out");
      await openAccount(page, "checking");
      expect((await rowsOn(page)).slice(0, 3)).toEqual(has.rows("checking", 3));
      await w.design(page, "after a return");
      // Since Phase 5A (D55) money alerts are in the notification center; the Security page lists only security events.
      const alert = await openNewest(page, "transfer_returned");
      await expect(alert.title).toContainText("Transfer to another bank was returned");
      await expect(alert.body).toContainText(reference);
      await w.design(page, "a returned transfer in the notifications");
      const message = (await emailsTo(quinn.email)).find(({ text }) => text.includes(reference))!;
      expect(message.subject).toContain("returned");
      expect(message.text).toContain("found no account there that takes money");
      expect(message.text).toContain("$200.00 is back in");
      expect(message.text.trim().endsWith("Student project. Not a real financial institution.")).toBe(true);
      expect(/demo|https?:/i.test(`${message.subject} ${message.text}`)).toBe(false);
    });
  });

  // ── Taken back after the rest was spent (Harper) ─────────────────────
  await w.group([S.returnedOut], async () => {
    const page = await newTab();
    await w.step(S.returnedIn, async () => {
      const money = walletOf(harper);
      moveClock(day(11), "10:00");
      await signIn(page, harper);
      const savings = await numberOf(page, "savings");
      await link(page, NO_MONEY);
      const reference = await submitExternal(page, { direction: "in", from: "Checking", linked: NO_MONEY.name, amount: "700" });
      runJobsAt(day(11), "16:01");
      money.post("checking", day(11), `From ${NO_MONEY.name}`, 700_00);
      money.held.checking += 700_00;
      await expectMoney(page, money);
      await transfer(page, "internal", { from: "Checking", to: "Savings", amount: "100" });
      money.post("checking", day(11), `To savings ${savings}`, -100_00);
      money.post("savings", day(11), "From checking", 100_00);
      expect(money.available("checking")).toBe(0);
      await expectMoney(page, money);
      await openMoveMoney(page, "internal");
      await fillDetails(page, { from: "Checking", to: "Savings", amount: "0.01" });
      await pressReview(page);
      await expect(errorAt(page, "amount")).toHaveText("You have $0.00 available in this account. Nothing moved.");
      runJobsAt(day(14), "06:00");
      await expectMoney(page, money);
      runJobsAt(day(15), "06:00");
      money.held.checking -= 700_00;
      money.post("checking", day(15), `Returned: from ${NO_MONEY.name}`, -700_00);
      expect(money.current.checking).toBe(0);
      await expectMoney(page, money);
      await expectState(page, reference, "Returned", [["pending", day(11)], ["processing", day(11)], ["posted", day(14)], ["returned", day(15)]]);
      await expect(page.getByTestId("transfer-reason")).toHaveText("It was returned because there wasn't enough money in the account there.");
      await w.design(page, "returned, money in");
      await openAccount(page, "checking");
      const rows = await rowsOn(page);
      expect(rows.slice(0, 3)).toEqual(money.rows("checking", 3));
      // No balance in the history is below zero.
      expect(rows.filter((text) => /[−-]\$/.test(text.split(" | ").pop()!))).toEqual([]);
      await expect((await openNewest(page, "transfer_returned")).title).toContainText("Transfer from another bank was returned");
    });
  });

  // ── A week without jobs, errors and limits, sent once (Rowan) ────────
  const rowanHas = walletOf(rowan);
  await w.group([S.returnedIn], async () => {
    const page = await newTab();

    await w.step(S.catchUp, async () => {
      moveClock(day(15), "10:00");
      await signIn(page, rowan);
      await link(page, WORKS);
      const out = await submitExternal(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "60" });
      const incoming = await submitExternal(page, { direction: "in", from: "Savings", linked: WORKS.name, amount: "90" });
      rowanHas.held.checking += 60_00;
      moveClock(day(23), "10:00");
      await expectMoney(page, rowanHas);
      await expectState(page, out, "Pending", [["pending", day(15)]]);
      await expect(page.getByTestId("transfer-next")).toContainText("It is about to start and can't be cancelled any more.");
      runJobs();
      rowanHas.held.checking -= 60_00;
      rowanHas.post("checking", day(23), outText, -60_00);
      rowanHas.post("savings", day(23), `From ${WORKS.name}`, 90_00);
      await expectMoney(page, rowanHas);
      const steps: [string, string][] = [["pending", day(15)], ["processing", day(23)], ["posted", day(23)], ["finished", day(23)]];
      await expectState(page, out, "Posted", steps);
      await expectState(page, incoming, "Posted", steps);
      for (const type of ["checking", "savings"] as const) {
        await openAccount(page, type);
        expect((await rowsOn(page))[0]).toBe(rowanHas.rows(type, 1)[0]);
        await expect(page.getByTestId("pending-transfers")).toHaveCount(0);
      }
      // Another run has nothing left to do.
      runJobs();
      await expectMoney(page, rowanHas);
    });

    await w.step(
      S.limits,
      async () => {
        const sent = await sendsDuring(page, async () => {
          await openMoveMoney(page, "external");
          for (const amount of ["", "0", "1.234", "-5", "ten"]) {
            await fillDetails(page, { amount });
            await pressReview(page);
            await expect(errorAt(page, "amount")).toHaveText("Enter an amount above $0.00, like 25 or 25.50");
            await expect(page.locator("#transfer-amount")).toBeFocused();
          }
          await w.design(page, "external details with an error");
          for (const [direction, what] of [["out", "send to"], ["in", "bring from"]] as const) {
            await fillDetails(page, { direction, from: "Checking", amount: "5,000.01" });
            await pressReview(page);
            await expect(errorAt(page, "amount")).toHaveText(`You can ${what} other banks up to $5,000.00 at a time.`);
          }
          await fillDetails(page, { direction: "out", from: "Savings", amount: formatCents(rowanHas.available("savings") + 1) });
          await pressReview(page);
          await expect(errorAt(page, "amount")).toHaveText(`You have ${formatCents(rowanHas.available("savings"))} available in this account. Nothing moved.`);
        });
        expect(sent).toEqual([]);
        const whole = { direction: "in", from: "Savings", linked: WORKS.name, amount: "5,000" } as const;
        await submitExternal(page, whole);
        // Reviewed in two tabs, with room for one.
        const second = await w.openTab(page.context());
        await visit(second, "/move-money");
        await openMoveMoney(second, "external");
        await review(second, whole);
        await submitExternal(page, whole);
        await second.getByTestId("transfer-send").click();
        await expectTitle(second, TITLES.external);
        await expect(errorAt(second, "amount")).toHaveText("You can bring from other banks up to $10,000.00 a day. You have $0.00 left today.");
        await w.design(second, "refused by the server, over the daily limit");
        await second.close();
        const more = await sendsDuring(page, async () => {
          await openMoveMoney(page, "external");
          await fillDetails(page, { ...whole, amount: "0.01" });
          await pressReview(page);
          await expect(errorAt(page, "amount")).toHaveText("You can bring from other banks up to $10,000.00 a day. You have $0.00 left today.");
        });
        expect(more).toEqual([]);
        await openTransfers(page);
        await expect(page.getByTestId("transfer-row").filter({ hasText: "$5,000.00" })).toHaveCount(2);
        await expectMoney(page, rowanHas);
      },
      { expect: [api("/transfers/external", 422)] },
    );

    await w.step(
      S.once,
      async () => {
        const out = { direction: "out", from: "Checking", linked: WORKS.name } as const;
        const listed = async (amount: string) => {
          await openTransfers(page);
          await expect(page.getByTestId("transfer-row").filter({ hasText: amount })).toHaveCount(1);
        };
        const keys: string[] = [];
        page.on("request", (request) => {
          if (MONEY_POST.test(request.url())) keys.push(request.headers()["idempotency-key"]);
        });
        await openMoveMoney(page, "external");
        await review(page, { ...out, amount: "11.11" });
        await page.getByTestId("transfer-send").dblclick();
        await expectDone(page, "external");
        expect(keys).toHaveLength(1);
        rowanHas.held.checking += 11_11;
        await listed("$11.11");

        keys.length = 0;
        await openMoveMoney(page, "external");
        await review(page, { ...out, amount: "22.22" });
        let reference = "";
        await page.route(MONEY_POST, async (route) => {
          const answer = await route.fetch();
          reference = ((await answer.json()) as { data: { transfer: { reference: string } } }).data.transfer.reference;
          await route.abort("connectionfailed");
        });
        await page.getByTestId("transfer-send").click();
        await expect(page.getByTestId("transfer-unknown")).toContainText("We don't know yet whether this went through");
        await w.design(page, "external, result not known");
        await page.unroute(MONEY_POST);
        await page.getByRole("button", { name: "Try again" }).click();
        expect(await expectDone(page, "external")).toBe(reference);
        expect([keys.length, new Set(keys).size]).toEqual([2, 1]);
        rowanHas.held.checking += 22_22;
        await listed("$22.22");

        keys.length = 0;
        await openMoveMoney(page, "external");
        await review(page, { ...out, amount: "44.44" });
        await page.goBack();
        await expectTitle(page, TITLES.external);
        await expect(page.locator("#transfer-amount")).toHaveValue("44.44");
        await page.goForward();
        await expectTitle(page, "Review your transfer");
        await page.reload();
        await ready(page);
        await expectTitle(page, TITLES.external);
        await expect(page.locator("#transfer-amount")).toHaveValue("");
        expect(keys).toHaveLength(0);
        await review(page, { ...out, amount: "44.44" });
        await send(page, "external");
        await page.goBack();
        await expectTitle(page, TITLES.external);
        await page.goForward();
        await expectTitle(page, SENT.external);
        await page.reload();
        await ready(page);
        await expectTitle(page, TITLES.external);
        expect(keys).toHaveLength(1);
        rowanHas.held.checking += 44_44;
        await listed("$44.44");

        // Cancelling, with the answer lost on the way.
        const cancelPost = /\/api\/v1\/transfers\/[^/]+\/cancel$/;
        await openTransfer(page, reference);
        await page.route(cancelPost, async (route) => {
          await route.fetch();
          await route.abort("connectionfailed");
        });
        await cancelButton(page).click();
        await page.getByTestId("confirm").click();
        await expect(page.getByRole("dialog")).toContainText("The connection was lost before we got an answer.");
        await w.design(page, "cancel dialog, result not known");
        await page.unroute(cancelPost);
        await page.getByTestId("confirm").click();
        await expect(page.getByTestId("cancel-notice")).toHaveText("The transfer is cancelled. No money moved.");
        await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");
        rowanHas.held.checking -= 22_22;
        await expectMoney(page, rowanHas);
      },
      { expect: [api("/transfers/external", "net::ERR_CONNECTION_FAILED"), api("/transfers/[reference]/cancel", "net::ERR_CONNECTION_FAILED")] },
    );
  });

  // ── The list, the words and the linked accounts ──────────────────────
  await w.group([S.once], async () => {
    const page = await newTab();
    const other = await newTab();

    await w.step(
      S.transfersPage,
      async () => {
        await signIn(page, rowan);
        await transfer(page, "internal", { from: "Checking", to: "Savings", amount: "5" });
        const toHarper = await transfer(page, "p2p", { from: "Checking", recipient: harper.email, amount: "6", note: "For the books" });
        rowanHas.post("checking", day(23), "to savings", -5_00);
        rowanHas.post("savings", day(23), "from checking", 5_00);
        rowanHas.post("checking", day(23), "to Harper", -6_00);
        await openTransfers(page);
        const rows = page.getByTestId("transfer-row");
        await expect(rows).toHaveCount(9);
        await expect(rows.nth(0)).toContainText("To Harper W.");
        await expect(rows.nth(0)).toContainText("To another member");
        await expect(rows.nth(1)).toContainText("Between my accounts");
        expect(await rows.getByTestId("transfer-status").allInnerTexts()).toEqual(["Posted", "Posted", "Pending", "Cancelled", "Pending", "Pending", "Pending", "Posted", "Posted"]);
        await w.design(page);
        const filter = async (kind: string, status: string, count: number) => {
          await page.locator("#transfers-kind").selectOption({ label: kind });
          await page.locator("#transfers-status").selectOption({ label: status });
          await page.getByRole("button", { name: "Apply filters" }).click();
          await settle(page);
          if (count) await expect(rows).toHaveCount(count);
          else await expect(page.getByTestId("transfers-empty")).toContainText("No transfers match.");
        };
        await filter("To another member", "Any state", 1);
        await filter("From another bank", "Any state", 3);
        await filter("From another bank", "Pending", 2);
        await w.design(page, "filtered");
        // The filters are in the address.
        await page.reload();
        await ready(page);
        await expect(rows).toHaveCount(2);
        await filter("Any kind", "Cancelled", 1);
        await filter("Any kind", "Returned", 0);
        await w.design(page, "no match");
        await page.getByRole("button", { name: "Clear filters" }).click();
        await expect(rows).toHaveCount(9);
        await openTransfer(page, toHarper);
        expect(await summary(page)).toMatchObject({ Kind: "To another member", To: "Harper W.", Amount: "$6.00", Note: "For the books", Date: dateOf(day(23)) });
        await expect(page.getByTestId("transfer-steps")).toHaveCount(0);
        await w.design(page, "to a member");

        await signIn(other, skyler);
        await openTransfers(other);
        await expect(other.getByTestId("transfers-empty")).toContainText("You haven't moved any money yet.");
        await w.design(other, "empty");
        await visit(other, `/move-money/transfers/${toHarper}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        await w.design(other, "not found");
        expect(await other.content()).not.toContain("Harper");
        // The other side of it isn't Harper's transfer either.
        await visit(other, `/move-money/transfers/${first}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
      },
      { expect: [api("/transfers/[reference]", 404)] },
    );

    await w.step(
      S.remove,
      async () => {
        await link(other, ALSO_WORKS, "Spare");
        const reference = await submitExternal(other, { direction: "out", from: "Checking", linked: ALSO_WORKS.name, amount: "10" });
        const pressRemove = async () => {
          await openLinkedAccounts(other);
          await other.getByRole("button", { name: `Remove: ${ALSO_WORKS.name}` }).click();
          await expect(other.getByRole("dialog")).toBeVisible();
        };
        await pressRemove();
        await w.design(other, "remove dialog");
        await other.getByTestId("confirm").click();
        await expect(other.getByRole("dialog").getByRole("alert")).toHaveText("A transfer with this account isn't finished yet. You can remove the account after that.");
        await w.design(other, "remove refused");
        await other.getByRole("button", { name: "Keep it" }).click();
        await expect(other.getByTestId("linked-account")).toHaveCount(1);
        await openTransfer(other, reference);
        await pressCancel(other);
        await pressRemove();
        await other.getByTestId("confirm").click();
        await expect(other.getByTestId("linked-notice")).toHaveText("The account was removed.");
        await expect(other.getByTestId("linked-notice")).toBeFocused();
        await expect(other.getByTestId("linked-empty")).toBeVisible();
        await w.design(other, "removed");
        // What was made with it stays, and it can be linked again.
        await openTransfer(other, reference);
        expect((await summary(other)).To).toContain(ALSO_WORKS.name);
        await link(other, ALSO_WORKS);
      },
      { expect: [api("/linked-accounts/[id]", 409)] },
    );
  });

  await w.group([S.returnedOut, S.catchUp], async () => {
    const page = await newTab();

    await w.step(S.texts, async () => {
      await signIn(page, quinn);
      await openAccount(page, "checking");
      await openFilters(page);
      expect((await page.locator("#filter-type option").allInnerTexts()).sort()).toEqual(["Any type", "Opening deposit", "Returned transfer", "Transfer", "Transfer to another bank"]);
      const out = has.lines.checking.filter(({ text }) => text.startsWith("To ") && text.includes("Bank"));
      await page.locator("#filter-type").selectOption({ label: "Transfer to another bank" });
      await applyFilters(page);
      expect(await rowsOn(page)).toEqual(out.map((line) => has.row(line)));
      await w.design(page, "transfers to another bank");
      const csv = async () => parseCsv((await downloadCsv(page)).text).slice(1).map((cells) => [cells[1], cells[2]]);
      expect(await csv()).toEqual(out.map(({ text }) => [text, "Transfer to another bank"]));
      await clearFilters(page);
      await openFilters(page);
      await page.locator("#filter-search").fill("tarnwick");
      await applyFilters(page);
      expect((await rowsOn(page)).map((text) => text.split(" | ")[1])).toEqual([`Returned: to ${NO_ACCOUNT.name}`, `To ${NO_ACCOUNT.name}`]);
      expect(await csv()).toEqual([[`Returned: to ${NO_ACCOUNT.name}`, "Returned transfer"], [`To ${NO_ACCOUNT.name}`, "Transfer to another bank"]]);

      // January is a finished month by now.
      const period = holiday.slice(0, 7);
      const address = await openAccount(page, "checking");
      await page.getByRole("link", { name: "Statements" }).click();
      await page.getByTestId("statements").getByRole("link", { name: formatMonth(period) }).click();
      await expect(page.getByTestId("statement")).toBeVisible();
      await settle(page);
      expect(pathOf(page)).toBe(`${address}/statements/${period}`);
      const lines = has.lines.checking.filter(({ date }) => date.startsWith(period)).reverse();
      expect(lines.length).toBeGreaterThan(5);
      expect(await rowsOn(page)).toEqual(lines.map((line) => has.row(line)));
      const sum = (isCredit: boolean) => lines.filter(({ cents }) => cents > 0 === isCredit).reduce((total, { cents }) => total + Math.abs(cents), 0);
      const opening = quinn.deposits!.checking;
      expect(await page.getByTestId("statement-totals").locator("[data-amount]").allInnerTexts()).toEqual([opening, sum(true), sum(false), opening + sum(true) - sum(false)].map((cents) => formatCents(cents)));
      await w.design(page, "transfers with another bank");
      await openAccount(page, "savings");
      await openFilters(page);
      await expect(page.locator("#filter-type option", { hasText: "Transfer from another bank" })).toHaveCount(1);
    });

    await w.step(S.newRecipient, async () => {
      const to = { from: "Checking", recipient: rowan.email } as const;
      const refused = async (amount: string, message: RegExp) => {
        const sent = await sendsDuring(page, async () => {
          await openMoveMoney(page, "p2p");
          await fillDetails(page, { ...to, amount });
          await pressReview(page);
          await expect(errorAt(page, "amount")).toHaveText(message);
        });
        expect(sent).toEqual([]);
      };
      await refused("500.01", /You can send them \$500\.00 now\.$/);
      await transfer(page, "p2p", { ...to, amount: "200" });
      await refused("300.01", /You can send them \$300\.00 now\. This limit ends on .+ ET\.$/);
      await transfer(page, "p2p", { ...to, amount: "300" });
      await refused("0.01", /You can send them \$0\.00 now\./);
      moveClock(day(24), "11:30");
      await transfer(page, "p2p", { ...to, amount: "2,000" });
      has.post("checking", day(23), "To Rowan W.", -500_00);
      has.post("checking", day(24), "To Rowan W.", -2_000_00);
      await expectMoney(page, has);
    });

    await w.step(S.jobRoute, async () => {
      expect(jobsSecret.length).toBeGreaterThan(20);
      const reference = await submitExternal(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "33" });
      moveClock(day(24), "16:01");
      const address = "/api/internal/jobs/due";
      const headers = [{}, { authorization: "Bearer not-the-secret" }, { authorization: jobsSecret }, { cookie: `jobs=${jobsSecret}` }] as Record<string, string>[];
      for (const given of headers) {
        for (const method of ["GET", "POST"]) {
          // With this member's cookies, unless the header above takes their place.
          const answer = await page.request.fetch(address, { method, headers: given });
          expect([answer.status(), ((await answer.json()) as { data: unknown }).data]).toEqual([401, null]);
        }
      }
      await expectState(page, reference, "Pending", [["pending", day(24)]]);
      // The transfer jobs only, by name: without a list the route also runs
      // the 5A month jobs, which would post interest and fees into money this
      // spec and 4B keep by hand (owner, 2026-12-19; the API tests cover the
      // route without a list). A list that isn't right runs nothing.
      const secret = { authorization: `Bearer ${jobsSecret}` };
      const wrongList = await page.request.get(`${address}?jobs=schedules,payday`, { headers: secret });
      expect(wrongList.status()).toBe(400);
      await expectState(page, reference, "Pending", [["pending", day(24)]]);
      const answer = await page.request.get(`${address}?jobs=schedules,ach-cutoff,ach-settlement,ach-returns,hold-release`, { headers: secret });
      expect([answer.status(), answer.headers()["cache-control"]]).toEqual([200, expect.stringContaining("no-store")]);
      const { jobs } = ((await answer.json()) as { data: { jobs: Record<string, unknown>[] } }).data;
      expect(jobs.map(({ job }) => job)).toEqual(["schedules", "ach-cutoff", "ach-settlement", "ach-returns", "hold-release"]);
      // Counts only.
      expect(jobs.every((job) => Object.entries(job).every(([name, value]) => ["job", "status"].includes(name) || typeof value === "number"))).toBe(true);
      await expectState(page, reference, "Processing", [["pending", day(24)], ["processing", day(24)]]);
    });
  });

  // ── Keyboard only (Emerson) ──────────────────────────────────────────
  await w.group([S.jobRoute], async () => {
    const page = await newTab();
    await w.step(S.keyboard, async () => {
      moveClock(day(25), "10:00");
      const stops: FocusStop[] = [];
      const tabTo = async (what: string | RegExp) => {
        for (let i = 0; i < 60; i++) {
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
      // Into a group of choices, then down to the one that is meant.
      const pick = async (name: string) => {
        for (let i = 0; i < 12; i++) {
          if (await page.getByRole("radio", { name }).evaluate((el) => el === document.activeElement)) break;
          if (i === 0 && !(await page.evaluate(() => document.activeElement?.matches("input[type=radio]")))) await tabTo(/^input/);
          else await page.keyboard.press("ArrowDown");
        }
        await page.keyboard.press("Space");
        await expect(page.getByRole("radio", { name })).toBeChecked();
        const stop = await focusStop(page);
        if (stop) stops.push(stop);
      };
      await signIn(page, emerson);
      await press('a "Move money"');
      await expectTitle(page, "Move money");
      const headings = await watchHeadings(page);
      await press(/^button "To or from another bank/);
      await expect(page.getByTestId("none-linked")).toBeVisible();
      await settle(page);
      await press('a "Link an account"');
      await expectTitle(page, "Link an account");
      await expect(page.getByLabel("Find your bank")).toBeVisible();
      await settle(page);
      await tabTo("link-routingNumber");
      await page.keyboard.type("960000003");
      await expect(page.getByTestId("bank-found")).toHaveText(`This is ${WORKS.bank}.`);
      await page.keyboard.press("Tab");
      await pick(WORKS.type);
      await tabTo("link-accountNumber");
      await page.keyboard.type(WORKS.number);
      await tabTo("link-accountNumberAgain");
      await page.keyboard.type(WORKS.number);
      await tabTo("link-nickname");
      await page.keyboard.type("Keys only");
      await page.keyboard.press("Enter");
      await expectTitle(page, "Check the account");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await press('button "Link account"');
      await expectTitle(page, TITLES.external);
      await expect(page.locator("#transfer-amount")).toBeVisible();
      await settle(page);
      await tabTo("transfer-direction");
      await tabTo("transfer-amount");
      await page.keyboard.type("12.34");
      await press('button "Review"');
      await expectTitle(page, "Review your transfer");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await press('button "Send money"');
      await expectDone(page, "external");
      expect((await headings()).slice(-2)).toEqual(["Review your transfer", SENT.external].map((text) => `${text}: focused`));
      await press('a "View transfer"');
      await expect(page.getByTestId("transfer-steps")).toBeVisible();
      await settle(page);
      await press('button "Cancel transfer"');
      await expect(page.getByRole("dialog")).toBeVisible();
      // The harmless answer first; Escape closes; focus goes back.
      await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(cancelButton(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByTestId("confirm")).toBeFocused();
      const stop = await focusStop(page);
      if (stop) stops.push(stop);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("cancel-notice")).toBeFocused();
      await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
    });
  });

  // ── The narrowest phone, and the other states ────────────────────────
  await w.group([S.jobRoute], async () => {
    const page = await newTab();
    const references = { out: "", in: "" };

    await w.step(S.narrow, async () => {
      moveClock(day(25), "11:00");
      await page.setViewportSize({ width: 320, height: 640 });
      const at = (what: string) => w.design(page, `320 px, ${what}`);
      const nickname = "The widest nickname possible W";
      expect(nickname).toHaveLength(30);
      await signIn(page, max);
      await openLinkedAccounts(page);
      await at("nothing linked");
      await page.locator("main").getByRole("link", { name: "Link an account" }).click();
      await chooseSample(page, CLOSED, nickname);
      await at("bank and account");
      await pressReviewLink(page);
      await expectTitle(page, "Check the account");
      await at("review of the account");
      await page.getByRole("button", { name: "Link account" }).click();
      await expect(linkedRow(page, CLOSED)).toBeVisible();
      await at("longest nickname");
      await page.getByRole("button", { name: `Remove: ${CLOSED.name}` }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await at("remove dialog");
      await page.getByRole("button", { name: "Keep it" }).click();
      for (const direction of ["out", "in"] as const) {
        await openMoveMoney(page, "external");
        await fillDetails(page, { direction, from: "Savings", linked: CLOSED.name, amount: "5,000.00" });
        await at(`details, ${direction}`);
        await pressReview(page);
        await expectTitle(page, "Review your transfer");
        await at(`review, ${direction}`);
        references[direction] = await send(page, "external");
        await at(`done, ${direction}`);
      }
      await openAccount(page, "savings");
      await at("pending transfers");
      await openTransfer(page, references.out);
      await at("pending");
      await cancelButton(page).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await at("cancel dialog");
      await page.getByRole("button", { name: "Keep it" }).click();
      runJobsAt(day(25), "16:01");
      await openAccount(page, "savings");
      await at("money on hold");
      // The fourth week ends with the next holiday, on Monday.
      runJobsAt(day(28), "16:30");
      await openTransfer(page, references.in);
      await expect(page.getByTestId("transfer-status")).toHaveText("Processing");
      runJobsAt(day(29), "06:00");
      runJobsAt(day(30), "06:00");
      for (const direction of ["out", "in"] as const) {
        await expectState(page, references[direction], "Returned", [["pending", day(25)], ["processing", day(25)], ["posted", day(29)], ["returned", day(30)]]);
        await expect(page.getByTestId("transfer-reason")).toHaveText("It was returned because the account there is closed.");
        await at(`returned, ${direction}`);
      }
      await openTransfers(page);
      await at("transfers");
      await openAccount(page, "savings");
      await at("history with returns");
      await openNotifications(page);
      await at("notifications about returns");
      await page.setViewportSize(viewport);
    });

    await w.step(
      S.states,
      async () => {
        const body = (data: unknown, description = "") => JSON.stringify({ message: data ? "success" : "error", description, data });
        const detail = `/move-money/transfers/${references.out}`;
        const pages = [
          { path: "/move-money/transfers", url: "/api/v1/transfers", label: "Loading your transfers", shown: "transfer-list" },
          { path: detail, url: `/api/v1/transfers/${references.out}`, label: "Loading the transfer", shown: "transfer-steps" },
          { path: "/move-money/linked-accounts", url: "/api/v1/linked-accounts", label: "Loading your linked accounts", shown: "linked-list" },
          { path: "/move-money/linked-accounts/new", url: "/api/v1/linked-accounts/banks", label: "Loading banks", shown: null },
        ];
        for (const { path, url, label, shown } of pages) {
          await w.designWhileLoading(page, path, url, label);
          const match = (address: URL) => address.pathname === url;
          await page.route(match, (route) => route.fulfill({ status: 503, contentType: "application/json", body: body(null, "We're having trouble connecting right now.") }));
          await visit(page, path);
          await expect(page.getByTestId("load-error")).toContainText("We're having trouble connecting right now.");
          await w.design(page, "can't be loaded");
          await page.unroute(match);
          await page.getByRole("button", { name: "Try again" }).click();
          await expect(page.getByTestId("load-error")).toHaveCount(0);
          if (shown) await expect(page.getByTestId(shown)).toBeVisible();
          await settle(page);
        }
        // Nobody can freeze an account from a page: the answer is changed on
        // its way to show the page of a transfer that didn't start.
        const isDetail = (address: URL) => address.pathname === `/api/v1/transfers/${references.out}`;
        await page.route(isDetail, async (route) => {
          const answer = await route.fetch();
          const { data, ...rest } = (await answer.json()) as { data: { external: { steps: { date: string }[] } } };
          const external = { ...data.external, returnCode: null, failure: "account_not_open", steps: [data.external.steps[0], { status: "failed", date: data.external.steps[1].date }] };
          await route.fulfill({ response: answer, json: { ...rest, data: { ...data, status: "failed", external } } });
        });
        await visit(page, detail);
        await expect(page.getByTestId("transfer-status")).toHaveText("Failed");
        await expect(page.getByTestId("transfer-reason")).toHaveText("It didn't start because your account couldn't be used for transfers when it was due. No money moved.");
        expect(await stepsOn(page)).toEqual([`pending ${dateOf(day(25))}`, `failed ${dateOf(day(25))}`]);
        await w.design(page, "failed");
        await page.unroute(isDetail);

        await visit(page, "/move-money/linked-accounts");
        await openTransfers(page);
        await transferRow(page, references.out).getByRole("link").click();
        await expect(page.getByTestId("transfer-steps")).toBeVisible();
        await signOut(page);
        for (let i = 0; i < 3; i++) {
          await page.goBack();
          await expect(page).toHaveURL(/\/sign-in/);
          await ready(page);
          const seen = await page.content();
          expect([CLOSED.bank, references.out, "$5,000.00", "••••"].filter((text) => seen.includes(text))).toEqual([]);
        }
        await visit(page, detail);
        await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
      },
      { expect: pages503() },
    );
  });

  w.finish();
});

const pages503 = () => ["/transfers", "/transfers/[reference]", "/linked-accounts", "/linked-accounts/banks"].map((path) => api(path, 503));
