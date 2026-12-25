import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { formatMonth } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { parseCsv } from "../support/csv";
import type { PastMember } from "../support/history";
import type { WalkthroughHistory } from "../support/walkthrough-history";
import { applyFilters, clearFilters, downloadCsv, openAccount, openFilters, rowsOn } from "./account-actions";
import { expectHome, focusStop, memberNav, pathOf, ready, requestsDuring, signOut, submitSignIn, visit, type FocusStop } from "./actions";
import { addDays, dateOf, expectMoney, holidayMonday, link, openTransfer, openTransfers, stepsOn, transferRow, Wallet, weekdayOf, WORKS } from "./external-actions";
import { emailsTo } from "./mailbox";
import { openNewest } from "./notification-actions";
import {
  addPayee, billerName, businessDayOn, CARD_CLOSED, chooseBiller, datesOn, ELECTRIC, ELECTRIC_TOO, expectSchedule, INSURANCE, jobsAt, lastDayOf, memorialDay, nextBusinessDay, openPayees, openSchedule,
  openSchedules, payeeOption, payeeRow, PHONE_RETURNS, pressAddPayee, RENT, scheduleAction, scheduleRow, setClock, setUpSchedule, upcomingOn, WATER,
} from "./payment-actions";
import { settle, Walkthrough } from "./support";
import { errorAt, expectDone, expectTitle, fillDetails, MONEY_POST, openMoveMoney, pressReview, review, reviewTitle, send, SENT, summary, TITLES, type Details, watchHeadings } from "./transfer-actions";
import { siteNotice } from "@/resources/layout";

// Phase 4B browser walkthrough (PROJECT_SPEC.md, architecture.md §10):
// payees at invented billers, bill payments, and transfers on a later date
// or repeating. Runs after 4A, whose clock ends in February, and moves it on
// through one year: the last days of February and March, the weeks around
// Memorial Day, June and July, Labor Day. Every story has its own weeks, so
// no run of the jobs belongs to two of them. Sloane, Dakota, Tatum, Reese,
// Ellis and Blake were created right after the reset
// (tests/support/walkthrough-history.ts).

const S = {
  payee: "Add a payee: kind of bill, biller, account, nickname; the same one again is refused",
  payBefore: "Pay a bill before the cut-off: the review names Delivered by, available goes down, current stays, pending",
  settle: "Cut-off and delivery: state, dates, balances, history and pages after each step",
  holidayPay: "Pay after the cut-off, before a weekend with a Monday holiday: it happens on the dates shown",
  cancel: "Cancel while pending gives back the money; after the cut-off there is no Cancel",
  returned: "A returned payment: the money is back, with the reason, an alert and an email",
  failed: "A payment that fails at the cut-off because the account isn't open: nothing moves, with an alert and an email",
  onDate: "A transfer between own accounts on a later date: nothing moves until that day, then it does, dated that day",
  weekly: "A weekly transfer to another member: three dates run, each once",
  monthly: "A monthly payment on the last day of the month, through the end of February",
  saturday: "A recurring transfer to another bank on Saturdays: it goes on Monday, or Tuesday when Monday is a holiday, and the screens say so",
  skipped: "A date without enough money is skipped, nothing moves, with the reason, an alert and an email; the next date still runs",
  newLimit: "A schedule to someone new has no limit (owner, 2026-12-25): a date within 24 hours of a first send goes through, and so does the next",
  change: "Change the amount and the next date, skip the next date, then cancel: each only for dates still to come",
  ends: "A schedule that ends after 3 transfers shows as finished after the third",
  catchUp: "Nothing ran for two weeks: one run makes each missed date once, in order, with today's date, and moves the bill payments on",
  limits: "Form errors and dates out of range: nothing is saved or sent; no limit on the amount (owner, 2026-12-25)",
  once: "Double click, lost answer and Try again, Back and reload: one payment and one schedule",
  pages: "Payees and schedules pages: lists, details, empty states; another member's payee and schedule are not found",
  texts: "Statement, search, CSV and the transfers page show bill payments and scheduled transfers",
  remove: "Remove a payee: refused while a payment or a schedule uses it, then works",
  keyboard: "Keyboard only: adding a payee, paying, scheduling and cancelling, focus always visible",
  narrow: "320 px wide with the largest amounts and the longest names and nicknames: nothing is cut off",
} as const;

const api = (path: string, status: number | string) => ({ path: `/api/v1${path}`, status });
const SCHEDULE_POST = /\/api\/v1\/schedules$/;
const ANY_WRITE = /\/api\/v1\/(transfers\/(internal|member|external|billpay)|schedules)$/;
const WORD_FOR_ACCOUNT_NUMBERS = /routing number:|account number:/i;

test("phase 4b walkthrough", async ({ browser }, info) => {
  const viewport = info.project.use.viewport!;
  const { sloane, dakota, tatum, reese, ellis, blake, max } = JSON.parse(process.env.WALKTHROUGH_HISTORY ?? "null") as WalkthroughHistory;
  let lastAddress = 40;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "4B", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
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
  const timing = (page: Page) => page.getByTestId("external-timing");
  const pendingOn = (page: Page) => page.getByTestId("pending-transfers").getByTestId("transfer-row");
  const sendsDuring = (page: Page, body: () => Promise<void>) => requestsDuring(page, MONEY_POST, body);
  const schedulesDuring = (page: Page, body: () => Promise<void>) => requestsDuring(page, SCHEDULE_POST, body);
  const freeze = (who: PastMember, status: "frozen" | "open") =>
    execFileSync("npm", ["run", "--silent", "db:walkthrough-account-status"], { env: { ...process.env, WALKTHROUGH_ACCOUNT_STATUS: JSON.stringify({ email: who.email, type: "checking", status }) } });
  // An address of the API, as the member's own browser asks it.
  const ask = (page: Page, path: string, method = "GET", body?: unknown) =>
    page.evaluate(
      async ({ path, method, body }) => {
        const token = document.cookie.split("; ").find((part) => /^(__Host-)?sc_csrf=/.test(part))?.split("=")[1] ?? "";
        const answer = await fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token) }, ...(body ? { body: JSON.stringify(body) } : {}) });
        const text = await answer.text();
        return { status: answer.status, json: (text ? JSON.parse(text) : { data: {} }) as { data: Record<string, unknown> } };
      },
      { path, method, body },
    );
  // The schedule a transfer was made by: its page links there.
  const transferOfDate = async (page: Page, date: string) => {
    const link = page.getByTestId("schedule-dates").locator(`li[data-date="${date}"]`).getByRole("link");
    return (await link.innerText()).replace("Transfer ", "");
  };

  // Dates. The year of 4A's January holiday; Memorial Day and Labor Day in it.
  const year = Number(holidayMonday().slice(0, 4));
  const memorial = memorialDay(year);
  const labor = (() => {
    for (let date = `${year}-09-01`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const HOLIDAYS = [memorial, labor];
  const m = (offset: number) => addDays(memorial, offset);
  const l = (offset: number) => addDays(labor, offset);
  // A week after Memorial Day: the weeks of the schedules within the credit union.
  const j = (offset: number) => addDays(memorial, 7 + offset);
  const business = (date: string) => businessDayOn(date, HOLIDAYS);
  const afterBusiness = (date: string) => nextBusinessDay(date, HOLIDAYS);

  // ── A monthly payment on the last day (Dakota, February and March) ───
  await w.group([], async () => {
    const page = await newTab();
    const lastFeb = lastDayOf(`${year}-02`);
    const lastMar = `${year}-03-31`;
    const ELECTRIC_BILL = payeeOption(ELECTRIC_TOO, "Electric");

    await w.step(S.monthly, async () => {
      setClock(`${year}-02-21`, "10:00");
      await signIn(page, dakota);
      await addPayee(page, ELECTRIC_TOO, "Electric");
      await openMoveMoney(page, "billpay");
      const plan: Details = { payee: ELECTRIC_BILL, amount: "85.40", repeat: { frequency: "monthly", monthDay: "last", startDate: lastFeb, endCount: 2 } };
      await fillDetails(page, plan);
      await w.design(page, "bill pay, repeating");
      await pressReview(page);
      await expectTitle(page, "Review your schedule");
      await settle(page);
      const first = business(lastFeb);
      expect(await summary(page)).toMatchObject({
        To: ELECTRIC_BILL,
        Amount: "$85.40",
        When: `Every month on the last day, starting ${weekdayOf(lastFeb)}. The next one: ${weekdayOf(lastFeb)}.`,
        Ends: `It ends after 2 payments. The last one: ${weekdayOf(lastMar)}.`,
      });
      const shown = page.getByTestId("schedule-timing");
      await expect(shown).toContainText(`The first one leaves your account on ${weekdayOf(first)} and is delivered by ${weekdayOf(afterBusiness(first))}.`);
      if (first === lastFeb) await expect(page.getByTestId("not-business-day")).not.toHaveAttribute("data-applies", "yes");
      else await expect(page.getByTestId("not-business-day")).toHaveAttribute("data-applies", "yes");
      await w.design(page, "review, repeating payment");
      // Looking is not setting up.
      expect((await schedulesDuring(page, () => openSchedules(page))).filter((request) => request.startsWith("POST"))).toHaveLength(0);
      await expect(page.getByTestId("schedules-empty")).toBeVisible();
      await w.design(page, "no schedules");
      await openMoveMoney(page, "billpay");
      await review(page, plan);
      const id = await setUpSchedule(page);
      await w.design(page, "schedule set up");
      await openSchedules(page);
      await expect(scheduleRow(page, id).getByTestId("schedule-next")).toHaveText(
        `Next: ${weekdayOf(lastFeb)}${first === lastFeb ? "" : `, sent ${weekdayOf(first)}, the next business day`}`,
      );
      await w.design(page, "one active schedule");
      await openSchedule(page, id);
      expect(await upcomingOn(page)).toEqual([lastFeb, lastMar]);
      await expect(page.getByTestId("schedule-dates")).toHaveCount(0);
      await w.design(page, "a schedule before its first date");

      // Its day comes: a payment like any other, made by the schedule.
      jobsAt(lastFeb, "06:00");
      await expectSchedule(page, id, "Active", [`${lastFeb} made`]);
      expect(await upcomingOn(page)).toEqual([lastMar]);
      await w.design(page, "a schedule with a date made");
      const reference = await transferOfDate(page, lastFeb);
      await page.getByTestId("schedule-dates").getByRole("link").click();
      await expect(page.getByTestId("transfer-reference")).toHaveText(reference);
      await expect(page.getByTestId("transfer-status")).toHaveText("Pending");
      await expect(page.getByTestId("made-by-schedule")).toBeVisible();
      expect(await summary(page)).toMatchObject({ Amount: "$85.40", "Delivered by": dateOf(afterBusiness(first)) });
      await w.design(page, "a payment made by a schedule");
      jobsAt(first, "16:01");
      jobsAt(afterBusiness(first), "06:00");
      await openTransfer(page, reference);
      await expect(page.getByTestId("transfer-status")).toHaveText("Posted");
      expect(await stepsOn(page)).toEqual([`pending ${dateOf(lastFeb)}`, `processing ${dateOf(first)}`, `posted ${dateOf(afterBusiness(first))}`]);
      await page.getByTestId("made-by-schedule").click();
      await expect(page.getByTestId("schedule-next-steps")).toBeVisible();
      expect(pathOf(page)).toBe(`/move-money/schedules/${id}`);

      // February had 28 or 29 days; March has 31: the last of each.
      jobsAt(lastMar, "06:00");
      await expectSchedule(page, id, "Finished", [`${lastFeb} made`, `${lastMar} made`]);
      await expect(page.getByTestId("schedule-next-steps")).toContainText("Its last date came. Nothing more will be made.");
      await expect(page.locator("main").getByRole("button", { name: "Skip next" })).toHaveCount(0);
      await w.design(page, "a finished schedule");
    });
  });

  // ── Payees and bill payments (Sloane, three weeks before Memorial Day)
  const has = walletOf(sloane);
  const POWER = payeeOption(ELECTRIC, "Power bill");
  const PHONE = payeeOption(PHONE_RETURNS, "Phone");
  const numbers = { checking: "", savings: "" };
  let first = "";

  await w.group([], async () => {
    const page = await newTab();

    await w.step(
      S.payee,
      async () => {
        setClock(m(-21), "10:00");
        await signIn(page, sloane);
        numbers.checking = await numberOf(page, "checking");
        numbers.savings = await numberOf(page, "savings");
        await openPayees(page);
        await expect(page.getByTestId("payees-empty")).toBeVisible();
        await w.design(page, "no payees");
        // From the payment, and back to it afterwards.
        await memberNav(page).getByRole("link", { name: "Move money" }).click();
        await expect(page.getByRole("button", { name: TITLES.billpay })).toBeVisible();
        await w.design(page, "four choices");
        await page.getByRole("button", { name: TITLES.billpay }).click();
        await expect(page.getByTestId("none-payees")).toBeVisible();
        await w.design(page, "no payee yet");
        await page.getByTestId("none-payees").getByRole("link", { name: "Add a payee" }).click();
        await expectTitle(page, "Add a payee");
        await expect(page.getByRole("radio").first()).toBeVisible();
        await settle(page);
        // Chosen from a list: the nickname is the only thing typed.
        await expect(page.locator("main input:not([type=radio])")).toHaveCount(1);
        expect(await page.locator("main").innerText()).not.toMatch(WORD_FOR_ACCOUNT_NUMBERS);
        await w.design(page, "kinds of bill");
        await pressAddPayee(page);
        await expect(page.locator("#category-error")).toHaveText("Choose a kind of bill");
        await page.getByRole("radio", { name: "Electricity", exact: true }).check();
        await pressAddPayee(page);
        await expect(page.locator("#billerId-error")).toHaveText("Choose a biller");
        await page.getByRole("radio", { name: ELECTRIC.name, exact: true }).check();
        await pressAddPayee(page);
        await expect(page.locator("#accountId-error")).toHaveText("Choose an account");
        await w.design(page, "no account chosen");

        // The same choice open in a second tab.
        const second = await w.openTab(page.context());
        await visit(second, "/move-money/payees/new");
        await expect(second.getByRole("radio").first()).toBeVisible();
        await chooseBiller(second, ELECTRIC);

        await chooseBiller(page, ELECTRIC, "Power bill");
        await pressAddPayee(page);
        await expectTitle(page, TITLES.billpay);
        await expect.poll(() => pathOf(page)).toBe("/move-money?kind=billpay");
        await expect(page.locator("#transfer-payeeId option")).toHaveText([POWER]);

        await pressAddPayee(second);
        await expect(second.getByTestId("payee-error")).toHaveText("You added this payee already.");
        await w.design(second, "added already");
        await visit(second, "/move-money/payees/new");
        await second.getByRole("radio", { name: "Electricity", exact: true }).check();
        await second.getByRole("radio", { name: ELECTRIC.name, exact: true }).check();
        await expect(second.getByRole("radio", { name: `Account ••••${ELECTRIC.last4} (added already)` })).toBeDisabled();
        await second.close();

        await addPayee(page, PHONE_RETURNS);
        await addPayee(page, INSURANCE, "Insurance");
        await w.design(page, "payees");
        await page.getByRole("button", { name: `Add nickname: ${billerName(PHONE_RETURNS)}` }).click();
        await page.getByRole("textbox", { name: "Nickname" }).fill("Phone");
        await w.design(page, "editing a nickname");
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByTestId("payees-notice")).toHaveText("The nickname is saved.");
        await expect(payeeRow(page, PHONE_RETURNS).getByTestId("payee-nickname")).toHaveText("Phone");
      },
      { expect: [api("/payees", 409)] },
    );

    await w.step(S.payBefore, async () => {
      await openMoveMoney(page, "billpay");
      await w.design(page, "bill pay details");
      await review(page, { payee: POWER, amount: "120" });
      const rows = { From: `Checking ${numbers.checking}`, To: POWER, Amount: "$120.00", "Leaves your account": dateOf(m(-21)), "Delivered by": dateOf(m(-20)) };
      expect(await summary(page)).toEqual(rows);
      await expect(timing(page)).toContainText(`delivered by ${weekdayOf(m(-20))}`);
      await w.design(page, "bill pay review");
      // Looking is not paying.
      await expectMoney(page, has);
      await openMoveMoney(page, "billpay");
      await review(page, { payee: POWER, amount: "120" });
      first = await send(page, "billpay");
      expect(await summary(page)).toMatchObject({ ...rows, Reference: first });
      await w.design(page, "payment submitted");
      has.held.checking += 120_00;
      await expectMoney(page, has);
      await openAccount(page, "checking");
      await expect(page.getByTestId("available")).toHaveText(formatCents(has.available("checking")));
      await expect(page.getByTestId("current")).toHaveText(formatCents(has.current.checking));
      await expect(pendingOn(page)).toHaveCount(1);
      await expect(pendingOn(page)).toContainText("Power bill");
      await expect(pendingOn(page)).toContainText("$120.00 on hold");
      await expect(pendingOn(page).getByTestId("transfer-status")).toHaveText("Pending");
      await w.design(page, "a pending payment");
      await openTransfer(page, first);
      await expect(page.getByTestId("transfer-status")).toHaveText("Pending");
      expect(await stepsOn(page)).toEqual([`pending ${dateOf(m(-21))}`]);
      await expect(page.locator("main").getByRole("button", { name: "Cancel payment" })).toBeVisible();
      await w.design(page, "pending payment");
    });

    const openingRow = (type: "checking" | "savings") => has.row({ date: sloane.openedOn, text: "Opening deposit", cents: sloane.deposits![type], balanceCents: sloane.deposits![type] });
    const historyIsRight = async () => {
      await expectMoney(page, has);
      await openAccount(page, "checking");
      expect(await rowsOn(page)).toEqual([...has.rows("checking"), openingRow("checking")]);
    };
    const expectPayment = async (reference: string, state: string, steps: [string, string][]) => {
      await openTransfer(page, reference);
      await expect(page.getByTestId("transfer-status")).toHaveText(state);
      expect(await stepsOn(page)).toEqual(steps.map(([step, date]) => `${step} ${dateOf(date)}`));
    };

    await w.step(S.settle, async () => {
      jobsAt(m(-21), "16:01");
      has.held.checking -= 120_00;
      has.post("checking", m(-21), "To Power bill", -120_00);
      await historyIsRight();
      await expectPayment(first, "Processing", [["pending", m(-21)], ["processing", m(-21)]]);
      await expect(page.locator("main").getByRole("button", { name: "Cancel payment" })).toHaveCount(0);
      await w.design(page, "processing payment");
      jobsAt(m(-20), "06:00");
      await historyIsRight();
      await expectPayment(first, "Posted", [["pending", m(-21)], ["processing", m(-21)], ["posted", m(-20)]]);
      await w.design(page, "delivered");
      jobsAt(m(-19), "06:00");
      await historyIsRight();
      await expectPayment(first, "Posted", [["pending", m(-21)], ["processing", m(-21)], ["posted", m(-20)], ["finished", m(-19)]]);
    });

    await w.step(S.cancel, async () => {
      setClock(m(-19), "10:00");
      const whole = { payee: POWER, amount: "5,000" };
      const pay = async () => {
        await openMoveMoney(page, "billpay");
        await review(page, whole);
        return send(page, "billpay");
      };
      const a = await pay();
      const b = await pay();
      has.held.checking += 10_000_00;
      // Past the old $10,000.00 a day: no limit, so the review (owner, 2026-12-25).
      await openMoveMoney(page, "billpay");
      await fillDetails(page, { payee: POWER, amount: "0.01" });
      expect(await sendsDuring(page, () => pressReview(page))).toHaveLength(0);
      await expectTitle(page, "Review your payment");
      await w.design(page, "review past the old day limit");
      await openTransfer(page, a);
      await page.locator("main").getByRole("button", { name: "Cancel payment" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await w.design(page, "cancel payment dialog");
      await page.getByTestId("confirm").click();
      await expect(page.getByTestId("cancel-notice")).toBeVisible();
      await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");
      // Its steps with their dates: pending, then cancelled (put back in 5A).
      // While the dialog fades out the rest of the page is hidden from
      // assistive technology, so the steps are read once it has gone.
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(await stepsOn(page)).toEqual([`pending ${dateOf(m(-19))}`, `cancelled ${dateOf(m(-19))}`]);
      await w.design(page, "cancelled payment");
      has.held.checking -= 5_000_00;
      await expectMoney(page, has);
      // Its part of the day's limit is back.
      const c = await pay();
      await openTransfer(page, c);
      await page.locator("main").getByRole("button", { name: "Cancel payment" }).click();
      await page.getByTestId("confirm").click();
      await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");
      jobsAt(m(-19), "16:01");
      has.held.checking -= 5_000_00;
      has.post("checking", m(-19), "To Power bill", -5_000_00);
      await historyIsRight();
      await expectPayment(b, "Processing", [["pending", m(-19)], ["processing", m(-19)]]);
      await expect(page.locator("main").getByRole("button", { name: "Cancel payment" })).toHaveCount(0);
    });

    await w.step(S.returned, async () => {
      setClock(m(-18), "10:00");
      await openMoveMoney(page, "billpay");
      await review(page, { payee: PHONE, amount: "45.67" });
      const reference = await send(page, "billpay");
      has.held.checking += 45_67;
      jobsAt(m(-18), "16:01");
      has.held.checking -= 45_67;
      has.post("checking", m(-18), "To Phone", -45_67);
      jobsAt(m(-17), "06:00");
      await expectPayment(reference, "Posted", [["pending", m(-18)], ["processing", m(-18)], ["posted", m(-17)]]);
      // Delivered on a Friday: it comes back on Monday.
      jobsAt(m(-14), "06:00");
      has.post("checking", m(-14), "Returned: to Phone", 45_67);
      await historyIsRight();
      await expectPayment(reference, "Returned", [["pending", m(-18)], ["processing", m(-18)], ["posted", m(-17)], ["returned", m(-14)]]);
      await expect(page.getByTestId("transfer-reason")).toHaveText("It was returned because the biller found no account with that number.");
      await w.design(page, "returned payment");
      // Since Phase 5A (D55) money alerts are in the notification center; the Security page lists only security events.
      const alert = await openNewest(page, "bill_payment_returned");
      await expect(alert.title).toContainText("Bill payment was returned");
      await expect(alert.body).toContainText(`Your payment of $45.67 from checking ${numbers.checking} to ${billerName(PHONE_RETURNS)} was returned on ${dateOf(m(-14))}`);
      await w.design(page, "notification about a returned payment");
      await expect.poll(async () => (await emailsTo(sloane.email)).filter(({ subject }) => /returned/i.test(subject)).length).toBe(1);
      const [message] = (await emailsTo(sloane.email)).filter(({ subject }) => /returned/i.test(subject));
      expect(message.text).toContain(reference);
      expect(message.text.trim().endsWith(siteNotice)).toBe(true);
      expect(/demo/i.test(`${message.subject} ${message.text}`.split(siteNotice).join(" "))).toBe(false);
    });

    await w.step(S.failed, async () => {
      setClock(m(-14), "10:00");
      const insurance = payeeOption(INSURANCE, "Insurance");
      await openMoveMoney(page, "billpay");
      await review(page, { payee: insurance, amount: "30" });
      const reference = await send(page, "billpay");
      // The walkthrough's own script: no page freezes an account before Phase 6.
      freeze(sloane, "frozen");
      try {
        jobsAt(m(-14), "16:01");
      } finally {
        freeze(sloane, "open");
      }
      await expectPayment(reference, "Failed", [["pending", m(-14)], ["failed", m(-14)]]);
      await expect(page.getByTestId("transfer-reason")).toContainText("It didn't start because");
      await w.design(page, "failed payment");
      await historyIsRight();
      await expect((await openNewest(page, "bill_payment_failed")).title).toContainText("Bill payment didn't start");
      await expect.poll(async () => (await emailsTo(sloane.email)).filter(({ subject }) => /didn.t start/i.test(subject)).length).toBe(1);
    });
  });

  // ── After the cut-off on the Friday before Memorial Day (Sloane) ─────
  await w.group([S.payee], async () => {
    const page = await newTab();

    await w.step(S.holidayPay, async () => {
      setClock(m(-3), "17:00");
      await signIn(page, sloane);
      await openMoveMoney(page, "billpay");
      await review(page, { payee: POWER, amount: "50.25" });
      // Not today, not Saturday, Sunday or the holiday: Tuesday.
      await expect(timing(page)).toContainText(`Submitted after 4:00 PM ET, so it starts on ${weekdayOf(m(1))}.`);
      expect(await summary(page)).toMatchObject({ "Leaves your account": dateOf(m(1)), "Delivered by": dateOf(m(2)) });
      await w.design(page, "payment review after the cut-off");
      const late = await send(page, "billpay");
      has.held.checking += 50_25;
      jobsAt(m(-2), "06:00");
      jobsAt(m(0), "16:01");
      await openTransfer(page, late);
      await expect(page.getByTestId("transfer-status")).toHaveText("Pending");
      jobsAt(m(1), "16:01");
      has.held.checking -= 50_25;
      has.post("checking", m(1), "To Power bill", -50_25);
      jobsAt(m(2), "06:00");
      await openTransfer(page, late);
      await expect(page.getByTestId("transfer-status")).toHaveText("Posted");
      expect(await stepsOn(page)).toEqual([`pending ${dateOf(m(-3))}`, `processing ${dateOf(m(1))}`, `posted ${dateOf(m(2))}`]);
      await expectMoney(page, has);
    });
  });

  // ── Schedules within the credit union (June and July) ────────────────
  await w.group([], async () => {
    const page = await newTab();
    const dakotaNumbers = { checking: "", savings: "" };
    const ids = { weekly: "" };

    await w.step(S.onDate, async () => {
      setClock(j(0), "10:00");
      await signIn(page, dakota);
      dakotaNumbers.checking = await numberOf(page, "checking");
      dakotaNumbers.savings = await numberOf(page, "savings");
      await openMoveMoney(page, "internal");
      await fillDetails(page, { from: "Checking", to: "Savings", amount: "250", date: j(3) });
      await w.design(page, "on a date");
      await pressReview(page);
      await expectTitle(page, "Review your schedule");
      expect(await summary(page)).toMatchObject({ Amount: "$250.00", When: `Once, on ${weekdayOf(j(3))}.` });
      await expect(page.getByTestId("schedule-timing")).toContainText("Each one moves on its date, also on a weekend or a holiday.");
      await w.design(page, "review, on a date");
      const id = await setUpSchedule(page);
      await openAccount(page, "savings");
      const before = await rowsOn(page);
      jobsAt(j(1), "06:00");
      await openAccount(page, "savings");
      expect(await rowsOn(page)).toEqual(before);
      await expectSchedule(page, id, "Active", []);
      jobsAt(j(3), "06:00");
      await expectSchedule(page, id, "Finished", [`${j(3)} made`]);
      await openAccount(page, "savings");
      const [newest] = await rowsOn(page);
      expect(newest.split(" | ").slice(0, 1).concat(newest.split(" | ").slice(2, 4))).toEqual([dateOf(j(3)), "Credit", "+$250.00"]);
    });

    await w.step(S.weekly, async () => {
      setClock(j(3), "10:00");
      await openMoveMoney(page, "p2p");
      await review(page, { from: "Checking", recipient: reese.email, amount: "40", note: "Weekly share", repeat: { frequency: "weekly", startDate: j(4), endCount: 3 } });
      expect(await summary(page)).toMatchObject({ Amount: "$40.00", When: `Every week on ${weekdayOf(j(4)).split(",")[0]}, starting ${weekdayOf(j(4))}. The next one: ${weekdayOf(j(4))}.`, Ends: `It ends after 3 transfers. The last one: ${weekdayOf(j(18))}.` });
      await w.design(page, "review, weekly to a member");
      ids.weekly = await setUpSchedule(page);
      for (const date of [j(4), j(11), j(18)]) {
        jobsAt(date, "06:00");
        // A second run on the same day makes nothing more.
        jobsAt(date, "07:00");
      }
      const made = [j(4), j(11), j(18)].map((date) => `${date} made`);
      await expectSchedule(page, ids.weekly, "Finished", made);
      const references = await Promise.all([j(4), j(11), j(18)].map((date) => transferOfDate(page, date)));
      expect(new Set(references).size).toBe(3);
      const reeseTab = await newTab();
      await signIn(reeseTab, reese);
      await openAccount(reeseTab, "checking");
      const fromDakota = (await rowsOn(reeseTab)).filter((row) => row.includes("Dakota"));
      expect(fromDakota.map((row) => row.split(" | ")[0])).toEqual([j(18), j(11), j(4)].map(dateOf));
      await reeseTab.close();
    });

    await w.step(S.ends, async () => {
      await openSchedules(page);
      await expect(page.getByTestId("schedules-finished").locator(`[data-schedule="${ids.weekly}"]`)).toBeVisible();
      await expect(scheduleRow(page, ids.weekly).getByTestId("schedule-status")).toHaveText("Finished");
      await expect(scheduleRow(page, ids.weekly).getByTestId("schedule-next")).toHaveCount(0);
      await w.design(page, "finished schedules");
      await openSchedule(page, ids.weekly);
      await expect(page.getByTestId("schedule-next-steps")).toContainText("Its last date came. Nothing more will be made.");
      await expect(page.locator("main").getByRole("button", { name: "Cancel schedule" })).toHaveCount(0);
      await expect(page.locator("main").getByRole("link", { name: "Change" })).toHaveCount(0);
    });

    await w.step(S.skipped, async () => {
      setClock(j(18), "10:00");
      const short = await newTab();
      await signIn(short, tatum);
      await openMoveMoney(short, "internal");
      await review(short, { from: "Checking", to: "Savings", amount: "80", repeat: { frequency: "weekly", startDate: j(19), endCount: 2 } });
      const id = await setUpSchedule(short);
      jobsAt(j(19), "06:00");
      await expectSchedule(short, id, "Active", [`${j(19)} skipped`]);
      await expect(short.getByTestId("skip-reason")).toHaveText("Skipped: there wasn't enough money available in the account.");
      await w.design(short, "a skipped date");
      await expectMoney(short, walletOf(tatum));
      const alert = await openNewest(short, "schedule_skipped");
      await expect(alert.title).toContainText("A scheduled transfer was skipped");
      await expect(alert.body).toContainText(`wasn't made on ${dateOf(j(19))}: there wasn't enough money available in the account`);
      await w.design(short, "notification about a skipped date");
      await expect.poll(async () => (await emailsTo(tatum.email)).filter(({ subject }) => /skipped/i.test(subject)).length).toBe(1);
      const [message] = (await emailsTo(tatum.email)).filter(({ subject }) => /skipped/i.test(subject));
      expect(message.text.trim().endsWith(siteNotice)).toBe(true);
      expect(/demo/i.test(`${message.subject} ${message.text}`.split(siteNotice).join(" "))).toBe(false);
      // Money comes in by hand; the next date runs.
      setClock(j(19), "10:00");
      await openMoveMoney(short, "internal");
      await review(short, { from: "Savings", to: "Checking", amount: "40" });
      await send(short, "internal");
      jobsAt(j(26), "06:00");
      await expectSchedule(short, id, "Finished", [`${j(19)} skipped`, `${j(26)} made`]);
      const left = walletOf(tatum);
      left.current.checking += 40_00 - 80_00;
      left.current.savings += -40_00 + 80_00;
      await expectMoney(short, left);
      await short.close();
    });

    await w.step(S.newLimit, async () => {
      setClock(j(26), "10:00");
      await openMoveMoney(page, "p2p");
      await review(page, { from: "Checking", recipient: ellis.email, amount: "300" });
      await send(page, "p2p");
      await openMoveMoney(page, "p2p");
      // Two dates of $150.00: the same $300.00 out as when the first was
      // skipped over the old $500.00 limit, so later balances are unchanged.
      await review(page, { from: "Checking", recipient: ellis.email, amount: "150", repeat: { frequency: "weekly", startDate: j(27), endCount: 2 } });
      const id = await setUpSchedule(page);
      // Within 24 hours of the first send: made all the same.
      jobsAt(j(27), "06:00");
      await expectSchedule(page, id, "Active", [`${j(27)} made`]);
      jobsAt(j(34), "06:00");
      await expectSchedule(page, id, "Finished", [`${j(27)} made`, `${j(34)} made`]);
    });

    await w.step(S.change, async () => {
      setClock(j(34), "10:00");
      await openMoveMoney(page, "internal");
      await review(page, { from: "Savings", to: "Checking", amount: "10", repeat: { frequency: "weekly", startDate: j(35) } });
      const id = await setUpSchedule(page);
      jobsAt(j(35), "06:00");
      await expectSchedule(page, id, "Active", [`${j(35)} made`]);
      expect((await upcomingOn(page))[0]).toBe(j(42));
      // A new amount and a day later.
      await page.locator("main").getByRole("link", { name: "Change" }).click();
      await expectTitle(page, "Change the schedule");
      await settle(page);
      await w.design(page, "change a schedule");
      await page.locator("#change-amount").fill("12");
      await page.locator("#change-nextDate").fill(j(43));
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await w.design(page, "save changes dialog");
      await page.getByTestId("confirm").click();
      await expect(page.getByTestId("schedule-next-steps")).toBeVisible();
      await settle(page);
      expect(pathOf(page)).toBe(`/move-money/schedules/${id}`);
      expect(await upcomingOn(page)).toEqual(expect.arrayContaining([j(43), j(50)]));
      expect(await summary(page)).toMatchObject({ Amount: "$12.00" });
      // What it made stays as it was.
      const madeFirst = await transferOfDate(page, j(35));
      await openTransfer(page, madeFirst);
      expect(await summary(page)).toMatchObject({ Amount: "$10.00" });
      jobsAt(j(42), "06:00");
      await expectSchedule(page, id, "Active", [`${j(35)} made`]);
      jobsAt(j(43), "06:00");
      await expectSchedule(page, id, "Active", [`${j(35)} made`, `${j(43)} made`]);
      await openTransfer(page, await transferOfDate(page, j(43)));
      expect(await summary(page)).toMatchObject({ Amount: "$12.00" });
      // Skip the next one.
      setClock(j(43), "10:00");
      await openSchedule(page, id);
      await page.locator("main").getByRole("button", { name: "Skip next", exact: true }).click();
      await expect(page.getByRole("dialog")).toContainText(`Nothing is made on ${weekdayOf(j(50))}.`);
      await w.design(page, "skip dialog");
      await page.getByTestId("confirm").click();
      await expect(page.getByTestId("schedule-notice")).toBeVisible();
      await settle(page);
      expect(await datesOn(page)).toEqual([`${j(35)} made`, `${j(43)} made`, `${j(50)} skipped`]);
      await expect(page.getByTestId("skip-reason")).toHaveText("Skipped: you skipped it.");
      expect((await upcomingOn(page))[0]).toBe(j(57));
      await w.design(page, "a date skipped by the member");
      // Then cancel it: nothing more.
      await scheduleAction(page, "Cancel schedule");
      await expect(page.getByTestId("schedule-status")).toHaveText("Cancelled");
      await expect(page.getByTestId("schedule-next-steps")).toContainText("You cancelled it. Nothing more will be made.");
      await w.design(page, "a cancelled schedule");
      jobsAt(j(50), "06:00");
      jobsAt(j(57), "06:00");
      await expectSchedule(page, id, "Cancelled", [`${j(35)} made`, `${j(43)} made`, `${j(50)} skipped`]);
    });
  });

  // ── To another bank on Saturdays, around Labor Day (Dakota) ──────────
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.saturday, async () => {
      setClock(l(-11), "10:00");
      await signIn(page, dakota);
      await link(page, WORKS);
      await openMoveMoney(page, "external");
      await review(page, { direction: "out", from: "Checking", linked: WORKS.name, amount: "75", repeat: { frequency: "weekly", startDate: l(-9), endCount: 2 } });
      await expect(page.getByTestId("schedule-timing")).toContainText(`The first one leaves your account on ${weekdayOf(l(-7))} and reaches the other bank on ${weekdayOf(l(-6))}.`);
      await expect(page.getByTestId("not-business-day")).toHaveAttribute("data-applies", "yes");
      await w.design(page, "review, Saturdays to another bank");
      const id = await setUpSchedule(page);
      await openSchedules(page);
      await expect(scheduleRow(page, id).getByTestId("schedule-next")).toHaveText(`Next: ${weekdayOf(l(-9))}, sent ${weekdayOf(l(-7))}, the next business day`);
      jobsAt(l(-9), "06:00");
      await expectSchedule(page, id, "Active", [`${l(-9)} made`]);
      const firstOne = await transferOfDate(page, l(-9));
      // The next Saturday is before Labor Day: Tuesday.
      await expect(page.getByTestId("schedule-timing")).toContainText(`The next one leaves your account on ${weekdayOf(l(1))} and reaches the other bank on ${weekdayOf(l(2))}.`);
      await openSchedules(page);
      await expect(scheduleRow(page, id).getByTestId("schedule-next")).toHaveText(`Next: ${weekdayOf(l(-2))}, sent ${weekdayOf(l(1))}, the next business day`);
      await w.design(page, "next date after a holiday");
      await openTransfer(page, firstOne);
      await expect(page.getByTestId("made-by-schedule")).toContainText(`For its date ${weekdayOf(l(-9))}`);
      jobsAt(l(-7), "16:01");
      jobsAt(l(-6), "06:00");
      await openTransfer(page, firstOne);
      expect(await stepsOn(page)).toEqual([`pending ${dateOf(l(-9))}`, `processing ${dateOf(l(-7))}`, `posted ${dateOf(l(-6))}`]);
      jobsAt(l(-2), "06:00");
      await expectSchedule(page, id, "Finished", [`${l(-9)} made`, `${l(-2)} made`]);
      const second = await transferOfDate(page, l(-2));
      // Not on the holiday: Tuesday.
      jobsAt(l(0), "16:01");
      await openTransfer(page, second);
      await expect(page.getByTestId("transfer-status")).toHaveText("Pending");
      jobsAt(l(1), "16:01");
      jobsAt(l(2), "06:00");
      await openTransfer(page, second);
      expect(await stepsOn(page)).toEqual([`pending ${dateOf(l(-2))}`, `processing ${dateOf(l(1))}`, `posted ${dateOf(l(2))}`]);
    });
  });

  // ── Two weeks with no runs (Dakota and Sloane) ───────────────────────
  await w.group([], async () => {
    const page = await newTab();
    const payer = await newTab();

    await w.step(S.catchUp, async () => {
      setClock(l(3), "10:00");
      await signIn(page, dakota);
      await openMoveMoney(page, "internal");
      await review(page, { from: "Checking", to: "Savings", amount: "5", repeat: { frequency: "weekly", startDate: l(4) } });
      const id = await setUpSchedule(page);
      await signIn(payer, sloane);
      await openMoveMoney(payer, "billpay");
      await review(payer, { payee: POWER, amount: "20" });
      const payment = await send(payer, "billpay");
      has.post("checking", l(17), "To Power bill", -20_00);
      // Nothing runs until two weeks later; then once.
      jobsAt(l(17), "10:00");
      await expectSchedule(page, id, "Active", [`${l(4)} made`, `${l(11)} made`]);
      expect((await upcomingOn(page))[0]).toBe(l(18));
      await openAccount(page, "savings");
      const rows = await rowsOn(page);
      expect(rows.slice(0, 2).map((row) => row.split(" | ")[0])).toEqual([dateOf(l(17)), dateOf(l(17))]);
      await openTransfer(payer, payment);
      await expect(payer.getByTestId("transfer-status")).toHaveText("Posted");
      expect(await stepsOn(payer)).toEqual([`pending ${dateOf(l(3))}`, `processing ${dateOf(l(17))}`, `posted ${dateOf(l(17))}`, `finished ${dateOf(l(17))}`]);
      await openSchedule(page, id);
      await scheduleAction(page, "Cancel schedule");
    });
  });

  // ── Forms, once only, pages and words (after the last run) ───────────
  await w.group([], async () => {
    const page = await newTab();
    const other = await newTab();

    await w.step(S.limits, async () => {
      setClock(l(17), "11:00");
      await signIn(page, sloane);
      const nothingSent = async (details: Details, field: string, text: string) => {
        await openMoveMoney(page, "billpay");
        await fillDetails(page, details);
        expect(await requestsDuring(page, ANY_WRITE, () => pressReview(page))).toHaveLength(0);
        await expect(errorAt(page, field)).toHaveText(text);
      };
      // A payee is always chosen: the first one, until another is.
      await nothingSent({ payee: POWER, amount: "0" }, "amount", "Enter an amount above $0.00, like 25 or 25.50");
      await w.design(page, "bill pay errors");
      // Past the old $5,000.00 a payment: the review, nothing sent.
      await openMoveMoney(page, "billpay");
      await fillDetails(page, { payee: POWER, amount: "5,000.01" });
      await expect(errorAt(page, "amount")).toHaveText("Any amount, up to your available balance.");
      expect(await requestsDuring(page, ANY_WRITE, () => pressReview(page))).toHaveLength(0);
      await expectTitle(page, "Review your payment");
      await nothingSent({ payee: POWER, amount: "10", date: l(17) }, "date", "Choose a date from tomorrow on");
      await nothingSent({ payee: POWER, amount: "10", date: addDays(l(17), 366) }, "date", "Choose a date within 365 days");
      await nothingSent({ payee: POWER, amount: "10", repeat: { frequency: "monthly", monthDay: "15", startDate: addDays(l(17), 3) } }, "startDate", "Choose a date on day 15 of a month");
      await w.design(page, "schedule errors");
      await nothingSent({ payee: POWER, amount: "10", repeat: { frequency: "weekly", startDate: addDays(l(17), 3), endCount: 0 } }, "endCount", "Enter a number from 1 to 120");
      await nothingSent({ payee: POWER, amount: "10", repeat: { frequency: "weekly", startDate: addDays(l(17), 3), endDate: addDays(l(17), 2) } }, "endDate", "Choose an end date on or after the first date");
      // A schedule isn't held to today's money: each date is checked on its day.
      await openMoveMoney(page, "billpay");
      await review(page, { payee: POWER, amount: "5,000", date: addDays(l(17), 2) });
      await expect(page.getByTestId("schedule-timing")).toContainText("Nothing is held or counted until its date.");
      await expectMoney(page, has);
    });

    await w.step(
      S.once,
      async () => {
        const keys: string[] = [];
        page.on("request", (request) => {
          if (MONEY_POST.test(request.url()) || (SCHEDULE_POST.test(request.url()) && request.method() === "POST")) keys.push(request.headers()["idempotency-key"]);
        });
        const listed = async (amount: string, count: number) => {
          await openTransfers(page);
          await expect(page.getByTestId("transfer-row").filter({ hasText: amount })).toHaveCount(count);
        };
        // A payment, pressed twice.
        await openMoveMoney(page, "billpay");
        await review(page, { payee: POWER, amount: "11.11" });
        await page.getByTestId("transfer-send").dblclick();
        await expectDone(page, "billpay");
        expect(keys).toHaveLength(1);
        await listed("$11.11", 1);

        // A schedule whose answer is lost.
        keys.length = 0;
        await openMoveMoney(page, "billpay");
        await review(page, { payee: POWER, amount: "22.22", repeat: { frequency: "monthly", monthDay: "1", startDate: `${year}-10-01`, endCount: 1 } });
        let id = "";
        await page.route(SCHEDULE_POST, async (route) => {
          const answer = await route.fetch();
          id = ((await answer.json()) as { data: { schedule: { id: string } } }).data.schedule.id;
          await route.abort("connectionfailed");
        });
        await page.getByTestId("transfer-send").click();
        await expect(page.getByTestId("transfer-unknown")).toBeVisible();
        await w.design(page, "schedule, result not known");
        await page.unroute(SCHEDULE_POST);
        await page.getByRole("button", { name: "Try again" }).click();
        expect(await setUpScheduleAgain(page)).toBe(id);
        expect([keys.length, new Set(keys).size]).toEqual([2, 1]);
        await openSchedules(page);
        await expect(page.getByTestId("schedule-row").filter({ hasText: "$22.22" })).toHaveCount(1);

        // Back and reload, for a schedule.
        keys.length = 0;
        await openMoveMoney(page, "billpay");
        const twice = { payee: POWER, amount: "33.33", date: addDays(l(17), 5) };
        await review(page, twice);
        await page.goBack();
        await expectTitle(page, TITLES.billpay);
        await expect(page.locator("#transfer-amount")).toHaveValue("33.33");
        await page.goForward();
        await expectTitle(page, reviewTitle(twice));
        await page.reload();
        await ready(page);
        await expectTitle(page, TITLES.billpay);
        expect(keys).toHaveLength(0);
        await review(page, twice);
        await setUpSchedule(page);
        await page.goBack();
        await page.goForward();
        await page.reload();
        await ready(page);
        expect(keys).toHaveLength(1);
        await openSchedules(page);
        await expect(page.getByTestId("schedule-row").filter({ hasText: "$33.33" })).toHaveCount(1);
      },
      { expect: [api("/schedules", "net::ERR_CONNECTION_FAILED")] },
    );

    async function setUpScheduleAgain(tab: Page) {
      await expectTitle(tab, "Schedule set up");
      await settle(tab);
      const href = await tab.locator("main").getByRole("link", { name: "View schedule" }).getAttribute("href");
      return href!.split("/").pop()!;
    }

    await w.step(
      S.pages,
      async () => {
        await signIn(other, blake);
        await openPayees(other);
        await expect(other.getByTestId("payees-empty")).toBeVisible();
        await openSchedules(other);
        await expect(other.getByTestId("schedules-empty")).toBeVisible();
        await w.design(other, "no schedules yet");
        // Sloane's payee and schedule, from Blake's browser.
        const { json } = await ask(page, "/payees");
        const [payee] = json.data.payees as { id: string }[];
        const { json: listed } = await ask(page, "/schedules");
        const [schedule] = listed.data.schedules as { id: string }[];
        expect((await ask(other, `/payees/${payee.id}`, "PUT", { nickname: "Mine now" })).status).toBe(404);
        expect((await ask(other, `/payees/${payee.id}`, "DELETE")).status).toBe(404);
        expect((await ask(other, `/schedules/${schedule.id}`)).status).toBe(404);
        await visit(other, `/move-money/schedules/${schedule.id}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        await w.design(other, "schedule not found");
        expect(await other.content()).not.toContain("Power bill");
        await visit(other, `/move-money/schedules/${schedule.id}/change`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        // Sloane's own lists.
        await openPayees(page);
        await expect(page.getByTestId("payee")).toHaveCount(3);
        await openSchedules(page);
        await expect(page.getByTestId("schedules-active").getByTestId("schedule-row")).toHaveCount(2);
        await w.design(page, "schedules");
      },
      { expect: [api("/payees/[id]", 404), api("/schedules/[id]", 404)] },
    );

    await w.step(S.texts, async () => {
      await openTransfers(page);
      await page.locator("#transfers-kind").selectOption({ label: "Bill payments" });
      await page.locator("#transfers-status").selectOption({ label: "Any state" });
      await page.getByRole("button", { name: "Apply filters" }).click();
      await settle(page);
      const rows = page.getByTestId("transfer-row");
      await expect(rows.first()).toBeVisible();
      expect(await rows.count()).toBeGreaterThanOrEqual(8);
      await expect(transferRow(page, first)).toContainText("Power bill");
      await w.design(page, "bill payments");
      await openAccount(page, "checking");
      await openFilters(page);
      expect(await page.locator("#filter-type option").allInnerTexts()).toEqual(expect.arrayContaining(["Bill payment", "Returned bill payment"]));
      await page.locator("#filter-type").selectOption({ label: "Bill payment" });
      await applyFilters(page);
      const paid = await rowsOn(page);
      expect(paid.length).toBeGreaterThanOrEqual(4);
      expect(paid.every((row) => row.split(" | ")[1].startsWith("To "))).toBe(true);
      const csv = async () => parseCsv((await downloadCsv(page)).text).slice(1).map((cells) => [cells[1], cells[2]]);
      expect((await csv()).every(([, type]) => type === "Bill payment")).toBe(true);
      await clearFilters(page);
      await openFilters(page);
      await page.locator("#filter-search").fill("phone");
      await applyFilters(page);
      expect((await rowsOn(page)).map((text) => text.split(" | ")[1])).toEqual(["Returned: to Phone", "To Phone"]);
      expect(await csv()).toEqual([["Returned: to Phone", "Returned bill payment"], ["To Phone", "Bill payment"]]);
      await w.design(page, "search for a payee");
      // A finished month's statement (May).
      await clearFilters(page);
      await page.getByRole("link", { name: "Statements" }).click();
      await page.getByTestId("statements").getByRole("link", { name: formatMonth(`${year}-05`) }).click();
      await expect(page.getByTestId("statement")).toBeVisible();
      await settle(page);
      const statement = (await rowsOn(page)).map((row) => row.split(" | ")[1]);
      expect(statement).toEqual(expect.arrayContaining(["To Power bill", "To Phone", "Returned: to Phone"]));
      await w.design(page, "statement with bill payments");
      // Transfers a schedule made say so, and link to it.
      const third = await newTab();
      await signIn(third, dakota);
      await openTransfers(third);
      await expect(third.getByTestId("row-scheduled").first()).toBeVisible();
      await w.design(third, "transfers made by schedules");
      await third.close();
    });

    await w.step(
      S.remove,
      async () => {
        await openMoveMoney(page, "billpay");
        await review(page, { payee: payeeOption(INSURANCE, "Insurance"), amount: "1" });
        const pending = await send(page, "billpay");
        const pressRemove = async () => {
          await openPayees(page);
          await page.getByRole("button", { name: `Remove: ${billerName(INSURANCE)}` }).click();
          await expect(page.getByRole("dialog")).toBeVisible();
          await page.getByTestId("confirm").click();
        };
        await pressRemove();
        await expect(page.getByRole("dialog").getByRole("alert")).toContainText(`(reference ${pending}) isn't finished yet`);
        await w.design(page, "remove refused");
        await page.getByRole("button", { name: "Keep it" }).click();
        await openTransfer(page, pending);
        await page.locator("main").getByRole("button", { name: "Cancel payment" }).click();
        await page.getByTestId("confirm").click();
        await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");
        await openMoveMoney(page, "billpay");
        await review(page, { payee: payeeOption(INSURANCE, "Insurance"), amount: "2", date: addDays(l(17), 4) });
        const id = await setUpSchedule(page);
        await pressRemove();
        await expect(page.getByRole("dialog").getByRole("alert")).toContainText("uses this payee. Cancel that schedule first.");
        await page.getByRole("button", { name: "Keep it" }).click();
        await openSchedule(page, id);
        await scheduleAction(page, "Cancel schedule");
        await pressRemove();
        await expect(page.getByTestId("payees-notice")).toHaveText("The payee was removed.");
        await expect(page.getByTestId("payee")).toHaveCount(2);
        await w.design(page, "payee removed");
        // What was made with it stays.
        await openTransfer(page, pending);
        expect((await summary(page)).To).toContain(INSURANCE.name);
      },
      { expect: [api("/payees/[id]", 409)] },
    );
  });

  // ── Keyboard only (Reese) ────────────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.keyboard, async () => {
      setClock(l(17), "12:00");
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
      const pick = async (name: string) => {
        for (let i = 0; i < 12; i++) {
          if (await page.getByRole("radio", { name, exact: true }).evaluate((el) => el === document.activeElement)) break;
          if (i === 0 && !(await page.evaluate(() => document.activeElement?.matches("input[type=radio]")))) await tabTo(/^input/);
          else await page.keyboard.press("ArrowDown");
        }
        await page.keyboard.press("Space");
        await expect(page.getByRole("radio", { name, exact: true })).toBeChecked();
        const stop = await focusStop(page);
        if (stop) stops.push(stop);
      };
      await signIn(page, reese);
      await press('a "Move money"');
      await expectTitle(page, "Move money");
      const headings = await watchHeadings(page);
      await press(/^button "Pay a bill/);
      await expect(page.getByTestId("none-payees")).toBeVisible();
      await settle(page);
      await press('a "Add a payee"');
      await expectTitle(page, "Add a payee");
      await expect(page.getByRole("radio").first()).toBeVisible();
      await settle(page);
      await pick(WATER.category);
      await page.keyboard.press("Tab");
      await pick(WATER.name);
      await page.keyboard.press("Tab");
      await pick(`Account ••••${WATER.last4}`);
      await tabTo("payee-nickname");
      await page.keyboard.type("Keys only");
      await page.keyboard.press("Enter");
      await expectTitle(page, TITLES.billpay);
      await expect(page.locator("#transfer-amount")).toBeVisible();
      await settle(page);
      await tabTo("transfer-amount");
      await page.keyboard.type("12.34");
      await press('button "Review"');
      await expectTitle(page, "Review your payment");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await press('button "Pay bill"');
      await expectDone(page, "billpay");
      expect((await headings()).slice(-2)).toEqual(["Review your payment", SENT.billpay].map((text) => `${text}: focused`));
      await press('a "View transfer"');
      await expect(page.getByTestId("transfer-steps")).toBeVisible();
      await settle(page);
      await press('button "Cancel payment"');
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByTestId("confirm")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("cancel-notice")).toBeFocused();
      await expect(page.getByTestId("transfer-status")).toHaveText("Cancelled");

      // A schedule, then cancelling it.
      await press('a "Move money"');
      await expectTitle(page, "Move money");
      await press(/^button "Between my accounts/);
      await expect(page.locator("#transfer-amount")).toBeVisible();
      await settle(page);
      await tabTo("transfer-amount");
      await page.keyboard.type("3");
      await tabTo("transfer-when");
      await pick("Repeating");
      // Every month on day 1 unless changed: January 1, the same typed
      // whichever order the browser puts day and month in.
      await tabTo("transfer-startDate");
      await page.keyboard.type(`0101${year + 1}`);
      await expect(page.locator("#transfer-startDate")).toHaveValue(`${year + 1}-01-01`);
      await press('button "Review"');
      await expectTitle(page, "Review your schedule");
      await press('button "Set up schedule"');
      await expectTitle(page, "Schedule set up");
      await press('a "View schedule"');
      await expect(page.getByTestId("schedule-next-steps")).toBeVisible();
      await settle(page);
      await press('button "Cancel schedule"');
      await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("schedule-notice")).toBeFocused();
      await expect(page.getByTestId("schedule-status")).toHaveText("Cancelled");
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
    });
  });

  // ── The narrowest phone (Maxine) ─────────────────────────────────────
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.narrow, async () => {
      setClock(l(17), "13:00");
      await page.setViewportSize({ width: 320, height: 640 });
      const at = (what: string) => w.design(page, `320 px, ${what}`);
      const nickname = "The widest nickname possible W";
      expect(nickname).toHaveLength(30);
      await signIn(page, max);
      await openPayees(page);
      await at("no payees");
      await page.locator("main").getByRole("link", { name: "Add a payee" }).click();
      await expect(page.getByRole("radio").first()).toBeVisible();
      await chooseBiller(page, RENT, nickname);
      await at("billers");
      await pressAddPayee(page);
      await expect(payeeRow(page, RENT)).toBeVisible();
      await addPayee(page, CARD_CLOSED);
      await at("longest names");
      const widest = payeeOption(RENT, nickname);
      await openMoveMoney(page, "billpay");
      await fillDetails(page, { payee: widest, amount: "5,000.00", repeat: { frequency: "monthly", monthDay: "last", startDate: lastDayOf(addDays(l(17), 20).slice(0, 7)), endDate: addDays(l(17), 360) } });
      await at("repeating payment details");
      await pressReview(page);
      await expectTitle(page, "Review your schedule");
      await at("repeating payment review");
      const id = await setUpSchedule(page);
      await at("schedule set up");
      await openSchedules(page);
      await at("schedules");
      await openSchedule(page, id);
      await at("schedule");
      await page.locator("main").getByRole("button", { name: "Cancel schedule" }).click();
      await at("cancel dialog");
      await page.getByRole("button", { name: "Keep it" }).click();
      await page.locator("main").getByRole("link", { name: "Change" }).click();
      await expectTitle(page, "Change the schedule");
      await settle(page);
      await at("change");
      await openMoveMoney(page, "internal");
      // The largest a transfer between own accounts can be, from the largest balance.
      await review(page, { from: "Savings", to: "Checking", amount: "25,000.00", date: addDays(l(17), 1) });
      await at("largest amount on a date");
      await openMoveMoney(page, "billpay");
      await review(page, { payee: widest, amount: "5,000.00" });
      const reference = await send(page, "billpay");
      await at("payment submitted");
      await openTransfer(page, reference);
      await at("pending payment");
      await page.setViewportSize(viewport);

      // Nothing of the member's after sign-out.
      await signOut(page);
      for (let i = 0; i < 3; i++) {
        await page.goBack();
        await expect(page).toHaveURL(/\/sign-in/);
        await ready(page);
        const seen = await page.content();
        expect([nickname, reference, "$5,000.00", "••••"].filter((text) => seen.includes(text))).toEqual([]);
      }
      await visit(page, `/move-money/schedules/${id}`);
      await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
      await visit(page, "/move-money/payees");
      await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
    });
  });

  w.finish();
});
