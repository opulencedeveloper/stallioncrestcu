import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { StaffRole } from "@/lib/server/staff/enum";
import { formatCents } from "@/utils/money";
import { expectHome, keyboardOn, pathOf, ready, requestsDuring, submitSignIn, visit } from "./actions";
import { openAccount, rowsOn } from "./account-actions";
import { addDays, holidayMonday } from "./external-actions";
import { setClock } from "./payment-actions";
import { Authenticator, confirmSetup, enterCode, recoveryCodes, submitStaffSignIn } from "./security-actions";
import { settle, Walkthrough } from "./support";

// Phase 7D browser walkthrough (the owner's Phase 7D prompt, task 1a). 7C
// found the Cash tabs cut off at 200% text on a phone; the Reversals page
// uses the same tabs. Every page with these tabs is checked at 320 px, at
// 200% text, and by keyboard, with the longest label each can show. Runs
// last, on the clock the earlier specs left: day D is a Monday in November,
// after 7C's October.

const S = {
  reversals: "The Reversals tabs at 320 px and at 200% text: every word shows, nothing scrolls sideways, and the keyboard reaches and switches both tabs",
  others: "Every other page with these tabs (Cash): the same at 320 px and at 200% text, and by keyboard",
  abroad: "Send money abroad (owner, 2026-12-25): the form, its errors with nothing sent, the rate, the review with the IBAN masked, and the transfer submitted",
  past: "A Manager adds past activity (owner, 2026-12-25): a credit and a debit on past dates, Finish; the member sees both in their history on those dates",
} as const;

// A sample IBAN (the registry's example for the United Kingdom).
const IBAN = "GB82WEST12345698765432";

const STAFF_MFA_API = "/api/v1/staff/auth/mfa";

interface Member {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  deposits: { checking: number; savings: number };
}
interface Staff {
  role: StaffRole;
  name: string;
  email: string;
  password: string;
}
interface Answer {
  status: number;
  json: { description?: string; data: Record<string, unknown> };
}
interface AccountRow {
  id: string;
  type: string;
  status: string;
}

test("phase 7d walkthrough", async ({ browser }, info) => {
  test.setTimeout(30 * 60_000);
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  let lastAddress = 100;
  const nextAddress = () => `198.51.100.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "7D", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));

  // ── Dates: the first Monday in November of 7C's year ─────────────────
  const D = (() => {
    for (let date = `${Number(holidayMonday().slice(0, 4)) + 2}-11-02`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();

  // ── People: the longest names, so each label is as long as it gets ──
  const max: Member = {
    firstName: "Maximiliana-Josephine",
    lastName: "Van der Westhuizen-Okonkwo",
    email: `maximiliana.${run}@example.com`,
    password: randomUUID(),
    deposits: { checking: 10_000_00, savings: 10_000_00 },
  };
  // Opened with nothing in it, so past activity can go back two years.
  const pia: Member = { firstName: "Pia", lastName: "Sevend", email: `pia.${run}@example.com`, password: randomUUID(), deposits: { checking: 0, savings: 0 } };
  const staffPeople: Staff[] = [
    { role: StaffRole.Teller, name: "Tobias Sevend" },
    { role: StaffRole.ComplianceAdmin, name: "Marisol Sevend" },
  ].map((each) => ({ ...each, email: `${each.name.split(" ")[0].toLowerCase()}.${run}@example.com`, password: randomUUID() }));
  const [teller, manager] = staffPeople;
  const apps = new Map<string, Authenticator>();

  const ask = (page: Page, route: string, method = "GET", body?: unknown, key?: string): Promise<Answer> =>
    page.evaluate(
      async ({ route, method, body, key }) => {
        const token = document.cookie.split("; ").find((part) => /^(__Host-)?sc_csrf=/.test(part))?.split("=")[1] ?? "";
        const headers: Record<string, string> = { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token) };
        if (key) headers["Idempotency-Key"] = key;
        const answer = await fetch(`/api/v1${route}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
        const text = await answer.text();
        return { status: answer.status, json: (text ? JSON.parse(text) : { data: {} }) as { description?: string; data: Record<string, unknown> } };
      },
      { route, method, body, key },
    );
  const staffSignIn = async (page: Page, who: Staff) => {
    await visit(page, "/staff/sign-in");
    expect((await submitStaffSignIn(page, who.email, who.password)).status()).toBe(200);
    if (!apps.has(who.email)) {
      await expect(page).toHaveURL(/\/staff\/setup-mfa$/);
      await ready(page);
      await page.getByRole("button", { name: "Show the QR code" }).click();
      await expect(page.getByTestId("mfa-qr")).toBeVisible();
      const app = new Authenticator(await page.getByTestId("mfa-key").innerText());
      apps.set(who.email, app);
      await confirmSetup(page, await app.next(page));
      await recoveryCodes(page);
      await page.getByRole("button", { name: "Continue to staff home" }).click();
    } else {
      await expect(page).toHaveURL(/\/staff\/mfa$/);
      await ready(page);
      expect((await enterCode(page, await apps.get(who.email)!.next(page), STAFF_MFA_API)).status()).toBe(200);
    }
    await expect(page).toHaveURL(/\/staff$/);
    await expect(page.getByTestId("staff-greeting")).toHaveText(`Welcome, ${who.name}`);
    await ready(page);
  };
  const staffTab = async (who: Staff) => {
    const page = await newTab();
    await staffSignIn(page, who);
    return page;
  };

  // Nothing cut off or sideways, the same check as 7C's narrow step: the
  // narrowest phone, then the run's own window with the text twice as large.
  // The tabs are buttons, so a tab pushed out of view or with its words cut
  // shows here.
  const look = async (on: Page, what: string, problems: string[]) => {
    for (const [way, size, text] of [["320 px", { width: 320, height: 640 }, ""], ["200% text", viewport, "200%"]] as const) {
      await on.setViewportSize(size);
      await on.evaluate((fontSize) => void (document.documentElement.style.fontSize = fontSize), text);
      await w.design(on, `${way}, ${what}`);
      const { over, cut, tabs, arrows } = await on.evaluate(() => ({
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cut: [...document.querySelectorAll<HTMLElement>("main :is(p, li, dd, dt, h1, h2, h3, a, button, label, legend, summary)")]
          .filter((el) => el.getClientRects().length > 0 && !el.closest("[inert], [aria-hidden=true]"))
          .filter((el) => (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") || el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
          .map((el) => (el.textContent ?? "").trim().slice(0, 40)),
        // Each tab whole inside the part of the tab row that shows (a
        // scrolling row is wider than what shows) and inside the window.
        tabs: [...document.querySelectorAll<HTMLElement>('main [role="tab"]')].map((tab) => {
          const shown = (tab.closest<HTMLElement>(".MuiTabs-root") ?? tab.parentElement!).getBoundingClientRect();
          const box = tab.getBoundingClientRect();
          return {
            label: (tab.textContent ?? "").trim(),
            whole: box.left >= shown.left - 0.5 && box.right <= shown.right + 0.5 && box.right <= document.documentElement.clientWidth + 0.5 && tab.scrollWidth <= tab.clientWidth + 1,
          };
        }),
        // Scroll arrows beside the tabs mean some of the row is out of view.
        arrows: document.querySelectorAll("main .MuiTabs-scrollButtons").length,
      }));
      if (over > 0) problems.push(`${pathOf(on)} ${way}, ${what}: ${over} px sideways`);
      problems.push(...cut.map((words) => `${pathOf(on)} ${way}, ${what}: cut off "${words}"`));
      if (tabs.length !== 2) problems.push(`${pathOf(on)} ${way}, ${what}: ${tabs.length} tabs, expected 2`);
      for (const tab of tabs) if (!tab.whole) problems.push(`${pathOf(on)} ${way}, ${what}: tab "${tab.label}" not shown whole`);
      if (arrows) problems.push(`${pathOf(on)} ${way}, ${what}: scroll arrows beside the tabs`);
    }
    await on.setViewportSize(viewport);
    await on.evaluate(() => void (document.documentElement.style.fontSize = ""));
  };
  // At 200% text: Tab to the selected tab, the arrow to the other, Enter to
  // open it, and back. Every stop's focus ring visible and clear of bars.
  const byKeyboard = async (on: Page, prefix: "reversals" | "cash", route: string, problems: string[]) => {
    await on.evaluate(() => void (document.documentElement.style.fontSize = "200%"));
    const keys = keyboardOn(on);
    const queue = on.getByTestId(`${prefix}-tab-queue`);
    const all = on.getByTestId(`${prefix}-tab-all`);
    await keys.to(queue);
    await on.keyboard.press("ArrowRight");
    await expect(all).toBeFocused();
    await on.keyboard.press("Enter");
    await expect(on).toHaveURL(new RegExp(`${route}\\?view=all$`));
    await expect(all).toHaveAttribute("aria-selected", "true");
    await expect(all).toBeFocused();
    await on.keyboard.press("ArrowLeft");
    await expect(queue).toBeFocused();
    await on.keyboard.press("Enter");
    await expect(on).toHaveURL(new RegExp(`${route}$`));
    await expect(queue).toHaveAttribute("aria-selected", "true");
    await settle(on);
    problems.push(...keys.problems().map((problem) => `${route} keyboard: ${problem}`));
    await on.evaluate(() => void (document.documentElement.style.fontSize = ""));
  };

  // ── D: the people of this spec, and one request waiting on each page ─
  setClock(D, "09:00");
  for (const who of [max, pia]) execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify(staffPeople) } });
  setClock(D, "10:00");

  await w.group([], async () => {
    // $1,500.00 from checking to savings, which the teller asks to reverse
    // and a Manager must approve; and a $2,000.00 cash withdrawal waiting the
    // same way (deposits post at once, owner 2026-12-25).
    const maxPage = await newTab();
    await visit(maxPage, "/sign-in");
    expect((await submitSignIn(maxPage, max.email, max.password)).status()).toBe(200);
    await expectHome(maxPage, max);
    const accounts = (await ask(maxPage, "/accounts")).json.data.accounts as AccountRow[];
    const open = (type: string) => accounts.find((account) => account.type === type && account.status === "open")!;
    const moved = await ask(maxPage, "/transfers/internal", "POST", { fromAccountId: open("checking").id, toAccountId: open("savings").id, amountCents: 1_500_00 }, randomUUID());
    expect(moved.status).toBe(201);
    const reference = (moved.json.data.transfer as { reference: string }).reference;
    const tellerPage = await staffTab(teller);
    const asked = await ask(tellerPage, "/staff/reversals", "POST", { reference, reason: "posted_in_error" }, randomUUID());
    expect(asked.status).toBe(202);
    const found = await ask(tellerPage, `/staff/members?${new URLSearchParams({ q: max.email })}`);
    const memberId = (found.json.data.members as { id: string }[])[0].id;
    const memberAccounts = (await ask(tellerPage, `/staff/members/${memberId}`)).json.data.accounts as AccountRow[];
    const savings = memberAccounts.find((account) => account.type === "savings" && account.status === "open")!;
    const cash = await ask(tellerPage, "/staff/cash", "POST", { member: memberId, accountId: savings.id, direction: "withdrawal", amountCents: 2_000_00, idChecked: true }, randomUUID());
    expect(cash.status).toBe(202);
    const managerPage = await staffTab(manager);

    await w.step(S.reversals, async () => {
      const problems: string[] = [];
      await visit(managerPage, "/staff/reversals");
      await expect(managerPage.getByTestId("reversals-tab-queue")).toHaveText(/^Waiting for approval \(\d+\)$/);
      await expect(managerPage.getByTestId("reversal-row").first()).toBeVisible();
      await settle(managerPage);
      await look(managerPage, "reversals, queue", problems);
      await visit(managerPage, "/staff/reversals?view=all");
      await expect(managerPage.getByTestId("reversal-row").first()).toBeVisible();
      await settle(managerPage);
      await look(managerPage, "reversals, all", problems);
      await visit(managerPage, "/staff/reversals");
      await expect(managerPage.getByTestId("reversal-row").first()).toBeVisible();
      await settle(managerPage);
      await byKeyboard(managerPage, "reversals", "/staff/reversals", problems);
      expect(problems).toEqual([]);
    });

    await w.step(S.others, async () => {
      const problems: string[] = [];
      await visit(managerPage, "/staff/cash");
      await expect(managerPage.getByTestId("cash-tab-queue")).toHaveText(/^Waiting for approval \(\d+\)$/);
      await expect(managerPage.getByTestId("cash-row").first()).toBeVisible();
      await settle(managerPage);
      await look(managerPage, "cash, queue", problems);
      await visit(managerPage, "/staff/cash?view=all");
      await expect(managerPage.getByTestId("cash-row").first()).toBeVisible();
      await settle(managerPage);
      await look(managerPage, "cash, all", problems);
      await visit(managerPage, "/staff/cash");
      await expect(managerPage.getByTestId("cash-row").first()).toBeVisible();
      await settle(managerPage);
      await byKeyboard(managerPage, "cash", "/staff/cash", problems);
      expect(problems).toEqual([]);
    });
  });

  await w.group([], async () => {
    await w.step(S.abroad, async () => {
      const page = await newTab();
      await visit(page, "/sign-in");
      expect((await submitSignIn(page, max.email, max.password)).status()).toBe(200);
      await expectHome(page, max);
      await visit(page, "/move-money/international");
      await expect(page.locator("#abroad-country")).toBeVisible();
      await settle(page);
      await w.design(page, "send money abroad");
      const review = page.getByRole("button", { name: "Review", exact: true });
      const sent = await requestsDuring(page, /\/api\/v1\/transfers\/international$/, async () => {
        await review.click();
        await expect(page.locator("#abroad-bankName-helper-text")).toHaveText("Enter the bank's name");
        await expect(page.locator("#abroad-amount-helper-text")).toHaveText("Enter an amount, like 25 or 25.50");
        await settle(page);
        await w.design(page, "send money abroad, errors");
      });
      expect(sent).toEqual([]);
      await page.locator("#abroad-fromId").selectOption({ index: 1 });
      await page.locator("#abroad-country").selectOption("GB");
      await page.locator("#abroad-bankName").fill("Harbour Bank");
      await page.locator("#abroad-swift").fill("HRBRGB2L");
      await page.locator("#abroad-recipientName").fill("Alex Morgan");
      await page.locator("#abroad-iban").fill(IBAN);
      await page.locator("#abroad-amount").fill("250.00");
      await expect(page.getByTestId("abroad-quote")).toContainText("1 US dollar = 0.7900 GBP");
      await review.click();
      await expect(page.getByTestId("abroad-review")).toBeVisible();
      await expect(page.getByTestId("abroad-review")).toContainText("Alex Morgan");
      await expect(page.getByTestId("abroad-review")).not.toContainText(IBAN);
      await settle(page);
      await w.design(page, "send money abroad, review");
      await page.getByRole("button", { name: "Send $250.00" }).click();
      await expect(page.getByTestId("abroad-done")).toBeVisible();
      await settle(page);
      await w.design(page, "send money abroad, submitted");
      await page.close();
    });

    await w.step(S.past, async () => {
      const managerPage = await staffTab(manager);
      const found = await ask(managerPage, `/staff/members?${new URLSearchParams({ q: pia.email })}`);
      const piaId = (found.json.data.members as { id: string }[])[0].id;
      await visit(managerPage, `/staff/members/${piaId}`);
      await managerPage.getByTestId("member-past-activity").click();
      await expect(managerPage).toHaveURL(new RegExp(`/staff/members/${piaId}/past-activity`));
      await expect(managerPage.getByTestId("past-account-option").first()).toBeVisible();
      await settle(managerPage);
      await w.design(managerPage, "add past activity");
      const add = async (direction: string, amount: string, date: string, description: string) => {
        await managerPage.getByRole("radio", { name: direction, exact: true }).check();
        await managerPage.getByTestId("past-amount").fill(amount);
        await managerPage.getByTestId("past-date").fill(date);
        await managerPage.getByTestId("past-description").fill(description);
        const answer = managerPage.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/past-activity") && response.request().method() === "POST");
        await managerPage.getByTestId("past-add").click();
        expect((await answer).status()).toBe(201);
      };
      await managerPage.getByTestId("past-account-option").filter({ hasText: "Checking" }).locator("input").check();
      await add("Credit (money in)", "2400.00", addDays(D, -60), "Payroll – Acme Corp");
      await add("Debit (money out)", "86.40", addDays(D, -30), "Grocery store");
      await expect(managerPage.getByTestId("past-added").getByRole("listitem")).toHaveCount(2);
      await settle(managerPage);
      await w.design(managerPage, "add past activity, two added");
      await managerPage.getByTestId("past-finish").click();
      await expect(managerPage.getByTestId("past-finish")).toHaveCount(0);
      await settle(managerPage);
      await w.design(managerPage, "add past activity, finished");
      // The member: both entries in the history, on their dates.
      const piaPage = await newTab();
      await visit(piaPage, "/sign-in");
      expect((await submitSignIn(piaPage, pia.email, pia.password)).status()).toBe(200);
      await expectHome(piaPage, pia);
      await openAccount(piaPage, "checking");
      await expect(piaPage.getByTestId("transactions-shown")).toBeVisible();
      const rows = await rowsOn(piaPage);
      const day = (date: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
      expect(rows).toEqual([
        [day(addDays(D, -30)), "Grocery store", "Debit", formatCents(-86_40, { sign: "always" }), formatCents(2_313_60)].join(" | "),
        [day(addDays(D, -60)), "Payroll – Acme Corp", "Credit", formatCents(2_400_00, { sign: "always" }), formatCents(2_400_00)].join(" | "),
      ]);
    });
  });

  w.finish();
});
