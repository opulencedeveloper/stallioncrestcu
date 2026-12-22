import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { StaffRole } from "@/lib/server/staff/enum";
import { expectHome, keyboardOn, pathOf, ready, submitSignIn, visit } from "./actions";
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
} as const;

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
  execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(max) } });
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify(staffPeople) } });
  setClock(D, "10:00");

  await w.group([], async () => {
    // $1,500.00 from checking to savings, which the teller asks to reverse
    // and a Manager must approve; and $2,000.00 cash waiting the same way.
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
    const cash = await ask(tellerPage, "/staff/cash", "POST", { member: memberId, accountId: savings.id, direction: "deposit", amountCents: 2_000_00 }, randomUUID());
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

  w.finish();
});
