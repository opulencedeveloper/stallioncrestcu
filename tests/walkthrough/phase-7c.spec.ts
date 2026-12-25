import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { StaffRole } from "@/lib/server/staff/enum";
import { formatCents } from "@/utils/money";
import { OLD_NAME_WORDS } from "../support/banned-words";
import { parseCsv } from "../support/csv";
import { downloadCsv } from "./account-actions";
import { expectBalances, expectHome, focusStop, pathOf, ready, requestsDuring, submitSignIn, visit, type FocusStop } from "./actions";
import { expectDrawn, getCheck, openDeposit } from "./check-actions";
import { addDays, holidayMonday, runAllJobs } from "./external-actions";
import { emailsTo } from "./mailbox";
import { openNewest, openNotifications } from "./notification-actions";
import { lastDayOf, setClock } from "./payment-actions";
import { Authenticator, confirmSetup, enterCode, recoveryCodes, requestReset, submitStaffSignIn } from "./security-actions";
import { settle, Walkthrough } from "./support";
import { expectTitle } from "./transfer-actions";
import { NO_LIMIT_CENTS } from "@/constants/limits";
import { siteNotice } from "@/resources/layout";

// Phase 7C browser walkthrough (PROJECT_SPEC.md, design.md §15 and §16,
// architecture.md D103 to D111): the product's name and logo, and cash
// deposits and withdrawals at the counter, with a Manager who isn't the
// requester at $1,000.00 or more for one member in a day. Runs last, on the
// clock the earlier specs left: day C is a Monday in September, two years
// after the 6B and 7B stories; the statement step moves to October.

const S = {
  name: "Every kind of page, an email and the drawn check say Tavren Holt and never the old name; every title ends with it",
  logo: "The new logo on every kind of page, on light and dark surfaces; the icons answer; no shield anywhere",
  deposit: "A teller deposits $500.00: the review, a reference and the new balance; the member sees it in history, on Home, in notifications and by email, never the staff note",
  withdraw: "A teller withdraws: the ID check is required, more than available is refused, the held amount is respected, then a withdrawal posts",
  amounts: "The two amounts must match; zero and letters are refused, any larger amount is allowed (owner, 2026-12-25); a double click, Back and a reload post once",
  approval: "A teller's $1,200.00 waits: the balance unchanged and the member sees nothing; a Manager approves and the balance changes",
  ownManager: "A Manager's own $1,000.00 withdrawal: no approve control and the API refuses; a second Manager approves",
  sameDay: "A $600.00 withdrawal posts at once, then $500.00 for the same member the same day waits for a Manager; a $1,500.00 deposit posts at once",
  rejectCancel: "A Manager rejects a request with a reason and the requester cancels another: no money moves",
  spent: "Approving after the member spent the money is refused, naming what is available",
  locked: "A locked member: a deposit works, a withdrawal is refused, a certificate is never offered",
  reversal: "A cash deposit is reversed by someone else; its requester is refused; the member can't dispute cash",
  cashPage: "The Cash page: today's totals for a teller and for a Manager; support sees no Cash item, button or page, and the API refuses",
  audit: "The audit log shows each cash action in the right words, without note text or a secret",
  inputs: "Every input on the new staff pages is on the allowed list; no balance input anywhere (STAFF-009)",
  keyboard: "Keyboard only through a deposit and an approval, every stop visible",
  narrow: "320 px wide and at 200% text on every new page with the longest names and the largest amounts: nothing is cut off",
  statement: "The statement and the CSV show the cash lines",
} as const;

const BRAND_NAME = "Tavren Holt";
const FOOTER = "Tavren Holt";
const STAFF_MFA_API = "/api/v1/staff/auth/mfa";
const CASH = "/api/v1/staff/cash";
const NOTE = "Counted twice at window 2";
const LOGO_T_PATH = "M5 7H43V16H29V42H20V25C20 20 16.5 16 11.5 16H5Z";
const FORBIDDEN_INPUT = /balance|holds|version|closedThrough/i;
const api = (route: string, status: number) => ({ path: `/api/v1${route}`, status });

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
  maskedNumber: string;
  balanceCents: number;
  availableCents: number;
  status: string;
}
interface Row {
  reference: string;
  type: string;
  direction: string;
  amountCents: number;
  description?: string;
  disputable?: boolean;
}
interface CashAnswer {
  id: string;
  status: string;
  direction: string;
  amountCents: number;
  reference: string | null;
}
// What posted today, for the totals of the Cash page.
interface Posted {
  by: string;
  direction: "deposit" | "withdrawal";
  cents: number;
}

test("phase 7c walkthrough", async ({ browser }, info) => {
  test.setTimeout(60 * 60_000);
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  let lastAddress = 200;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "7C", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));

  // ── Dates ────────────────────────────────────────────────────────────
  const C = (() => {
    for (let date = `${Number(holidayMonday().slice(0, 4)) + 2}-09-14`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const month = C.slice(0, 7);

  // ── People ───────────────────────────────────────────────────────────
  const person = (firstName: string, checking = 1_000_00, savings = 1_000_00): Member => ({
    firstName,
    lastName: "Sevenc",
    email: `${firstName.toLowerCase()}.${run}@example.com`,
    password: randomUUID(),
    deposits: { checking, savings },
  });
  const create = (who: Member) => execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  const ada = person("Ada");
  const ben = person("Ben", 2_000_00);
  const cleo = person("Cleo");
  const dev = person("Dev");
  const eve = person("Eve");
  const finn = person("Finn", 1_500_00);
  const gus = person("Gus", 1_000_00, 2_000_00);
  const hal = person("Hal");
  const kit = person("Kit");
  const max = { ...person("Maximiliana-Josephine", 10_000_00, 99_999_999_99), lastName: "Van der Westhuizen-Okonkwo", email: `maximiliana.${run}@example.com` };
  const members = [ada, ben, cleo, dev, eve, finn, gus, hal, kit, max];
  const staffPeople: Staff[] = [
    { role: StaffRole.Teller, name: "Tobin Sevenc" },
    { role: StaffRole.Support, name: "Suri Sevenc" },
    { role: StaffRole.ComplianceAdmin, name: "Mara Sevenc" },
    { role: StaffRole.ComplianceAdmin, name: "Milo Sevenc" },
    // A second teller for the last steps: a teller may send 30 cash
    // requests in 15 minutes (staffCashAccount), and Tobin is near that.
    { role: StaffRole.Teller, name: "Tamsin Sevenc" },
  ].map((each) => ({ ...each, email: `${each.name.split(" ")[0].toLowerCase()}.${run}@example.com`, password: randomUUID() }));
  const [tobin, suri, mara, milo, tamsin] = staffPeople;
  const apps = new Map<string, Authenticator>();
  const posted: Posted[] = [];
  const keysUsed: string[] = [];

  // ── Helpers ──────────────────────────────────────────────────────────
  const signIn = async (page: Page, who: Member) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, who.password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
  };
  const memberTab = async (who: Member) => {
    const page = await newTab();
    await signIn(page, who);
    return page;
  };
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
  const reasonOf = (answer: Answer) => (answer.json.data as { reason?: string } | null)?.reason;
  const accountsOf = async (page: Page) => (await ask(page, "/accounts")).json.data.accounts as AccountRow[];
  const accountOf = async (page: Page, type: string) => (await accountsOf(page)).find((account) => account.type === type && account.status === "open")!;
  const rowsOf = async (page: Page, accountId: string) => (await ask(page, `/accounts/${accountId}/transactions`)).json.data.transactions as Row[];
  const openHistory = async (page: Page, accountId: string) => {
    await visit(page, `/accounts/${accountId}`);
    await expect(page.getByTestId("transactions-shown")).toBeVisible();
    await settle(page);
  };
  const rowOn = (page: Page, reference: string) => page.locator('[data-testid="transaction"]:visible').filter({ has: page.locator(".tabular", { hasText: new RegExp(`^${reference}$`) }) });
  const short = (who: Member) => `${who.firstName} ${who.lastName[0]}.`;
  const cashKinds = (page: Page) => page.locator('[data-testid="notification-item"][data-kind^="cash_"]');

  // ── Staff ────────────────────────────────────────────────────────────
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
    await expect(page.getByTestId("staff-tools")).toBeVisible();
    await ready(page);
  };
  // One signed-in tab per staff member within a group (a group closes its
  // browsers when it ends).
  const staffTabs = new Map<string, Page>();
  const staffTabFor = async (who: Staff) => {
    const open = staffTabs.get(who.email);
    if (open && !open.isClosed()) return open;
    const page = await newTab();
    await staffSignIn(page, who);
    staffTabs.set(who.email, page);
    return page;
  };
  const staffNav = (page: Page) => page.getByRole("navigation", { name: "Staff console" });
  const dialog = (page: Page) => page.getByRole("dialog");
  const memberIds = new Map<string, string>();
  const idOf = async (page: Page, who: Member) => {
    if (!memberIds.has(who.email)) {
      const answer = await ask(page, `/staff/members?${new URLSearchParams({ q: who.email })}`);
      expect(answer.status).toBe(200);
      memberIds.set(who.email, (answer.json.data.members as { id: string }[])[0].id);
    }
    return memberIds.get(who.email)!;
  };
  const staffAccounts = async (page: Page, memberId: string) => (await ask(page, `/staff/members/${memberId}`)).json.data.accounts as AccountRow[];
  const staffAccount = async (page: Page, memberId: string, type: string) => (await staffAccounts(page, memberId)).find((account) => account.type === type && account.status === "open")!;
  const openMember = async (page: Page, memberId: string) => {
    await visit(page, `/staff/members/${memberId}`);
    await expect(page.getByTestId("member-account-list")).toBeVisible();
    await settle(page);
  };
  // The form, from the member's page.
  const openCashForm = async (page: Page, memberId: string, direction: "deposit" | "withdrawal") => {
    await openMember(page, memberId);
    await page.getByTestId(direction === "deposit" ? "member-cash-deposit" : "member-cash-withdraw").click();
    await expect(page).toHaveURL(new RegExp(`/staff/members/${memberId}/cash/new\\?direction=${direction}$`));
    await expectTitle(page, direction === "deposit" ? "Deposit cash" : "Withdraw cash");
    await expect(page.getByTestId("cash-account-option").first().or(page.getByTestId("cash-blocked"))).toBeVisible();
    await settle(page);
  };
  const fillCash = async (page: Page, account: "Checking" | "Savings", amount: string, again = amount, extra: { note?: string; idChecked?: boolean } = {}) => {
    await page.getByTestId("cash-account-option").filter({ hasText: account }).locator("input").check();
    await page.getByTestId("cash-amount").fill(amount);
    await page.getByTestId("cash-again").fill(again);
    if (extra.note) await page.getByTestId("cash-note").fill(extra.note);
    if (extra.idChecked) await page.getByTestId("cash-id-check").locator("input").check();
  };
  const toReview = async (page: Page) => {
    await page.getByTestId("cash-continue").click();
    await expect(page.getByTestId("cash-review")).toBeVisible();
    await expectTitle(page, "Check the details");
    await settle(page);
  };
  const confirmCash = async (page: Page) => {
    const answer = page.waitForResponse((response) => new URL(response.url()).pathname === CASH && response.request().method() === "POST");
    await page.getByTestId("cash-confirm").click();
    return answer;
  };
  // By API, as this staff member: the key is new unless given.
  const postCash = async (page: Page, body: Record<string, unknown>, key = randomUUID()) => {
    keysUsed.push(key);
    return ask(page, "/staff/cash", "POST", body, key);
  };
  const cashOf = (answer: Answer) => answer.json.data.request as CashAnswer;
  const openRequest = async (page: Page, requestId: string) => {
    await visit(page, `/staff/cash/${requestId}`);
    await expect(page.getByTestId("cash-status")).toBeVisible();
    await settle(page);
  };
  const approveOnPage = async (page: Page, note?: string) => {
    await page.getByTestId("cash-approve").click();
    await expect(dialog(page).getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
    if (note) await dialog(page).getByTestId("action-note").fill(note);
    await dialog(page).getByTestId("action-confirm").click();
  };

  // ── C: the people of this spec ───────────────────────────────────────
  setClock(C, "09:00");
  for (const who of members) create(who);
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify(staffPeople) } });
  setClock(C, "10:00");

  // ── The name and the logo ────────────────────────────────────────────
  await w.group([], async () => {
    const visitor = await newTab();
    const adaPage = await memberTab(ada);
    const taraPage = await staffTabFor(tobin);
    const adaId = await idOf(taraPage, ada);
    const adaChecking = await accountOf(adaPage, "checking");
    // One of each kind: public, sign-in, member, staff, not found.
    const kinds: [Page, string][] = [
      [visitor, "/"],
      [visitor, "/help"],
      [visitor, "/sign-in"],
      [visitor, "/sign-up"],
      [visitor, "/forgot-password"],
      [visitor, "/staff/sign-in"],
      [visitor, "/no-such-page"],
      [adaPage, "/dashboard"],
      [adaPage, "/accounts"],
      [adaPage, `/accounts/${adaChecking.id}`],
      [adaPage, "/move-money"],
      [adaPage, "/cards"],
      [adaPage, "/security"],
      [adaPage, "/notifications"],
      [taraPage, "/staff"],
      [taraPage, "/staff/members"],
      [taraPage, `/staff/members/${adaId}`],
      [taraPage, "/staff/cash"],
    ];
    const open = async (page: Page, route: string) => {
      await visit(page, route);
      await expect(page.locator("main")).toBeVisible();
      await expect(page.locator("main .MuiSkeleton-root")).toHaveCount(0);
      await settle(page);
    };

    await w.step(S.name, async () => {
      const problems: string[] = [];
      for (const [page, route] of kinds) {
        await open(page, route);
        const { title, description, text } = await page.evaluate(() => ({
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
          text: document.body.innerText,
        }));
        if (!title.endsWith(BRAND_NAME)) problems.push(`${pathOf(page)}: title "${title}"`);
        for (const [where, words] of [["title", title], ["description", description], ["text", text]]) if (OLD_NAME_WORDS.test(words)) problems.push(`${pathOf(page)}: old name in the ${where}`);
        await expect(page.getByText(FOOTER).filter({ visible: true }).first()).toBeVisible();
      }
      // An email: the password reset code.
      await visit(visitor, "/forgot-password");
      await requestReset(visitor, ada.email);
      await expect.poll(async () => (await emailsTo(ada.email)).filter((message) => message.template === "password_reset_code").length).toBe(1);
      const [reset] = (await emailsTo(ada.email)).filter((message) => message.template === "password_reset_code");
      expect(reset.subject).toBe(`Your ${BRAND_NAME} password reset code`);
      expect(OLD_NAME_WORDS.test(`${reset.subject} ${reset.text}`)).toBe(false);
      expect(reset.text.trim().endsWith(siteNotice)).toBe(true);
      // The drawn check, its text version too.
      await openDeposit(adaPage);
      const check = await getCheck(adaPage, "25.00");
      await expectDrawn(adaPage, check);
      const drawn = await adaPage.locator("main").innerText();
      if (OLD_NAME_WORDS.test(drawn) || OLD_NAME_WORDS.test(JSON.stringify(check))) problems.push("the drawn check says the old name");
      expect(problems).toEqual([]);
    }, { expect: [{ path: "/no-such-page", status: 404 }] });

    await w.step(S.logo, async () => {
      const problems: string[] = [];
      const surfaces = new Set<string>();
      for (const [page, route] of kinds) {
        await open(page, route);
        const logos = await page.locator('[data-testid="logo"]:visible').evaluateAll((els) =>
          els.map((el) => {
            const mark = el.querySelector('[data-testid="logo-mark"]') as SVGSVGElement;
            const word = el.querySelector('[data-testid="logo-word"]');
            const box = mark.getBoundingClientRect();
            return {
              path: mark.querySelector("path")?.getAttribute("d") ?? "",
              fill: mark.querySelector("path")?.getAttribute("fill") ?? "",
              coin: mark.querySelector("circle")?.getAttribute("fill") ?? "",
              size: Math.round(box.width),
              word: word ? (word.textContent ?? "") : null,
              label: mark.getAttribute("aria-label"),
            };
          }),
        );
        if (!logos.length) problems.push(`${pathOf(page)}: no logo`);
        for (const logo of logos) {
          if (logo.path !== LOGO_T_PATH) problems.push(`${pathOf(page)}: another drawing`);
          if (!["#1B3A6B", "#FFFFFF"].includes(logo.fill) || logo.coin !== "#D9A92B") problems.push(`${pathOf(page)}: colours ${logo.fill} ${logo.coin}`);
          if (![28, 36].includes(logo.size)) problems.push(`${pathOf(page)}: ${logo.size} px`);
          if ((logo.word ?? logo.label) !== BRAND_NAME) problems.push(`${pathOf(page)}: named "${logo.word ?? logo.label}"`);
        }
        // Light: the navy T on the white bars; dark: the white T on the dark bands and panels.
        for (const logo of logos) surfaces.add(logo.fill === "#FFFFFF" ? "dark" : "light");
        if (OLD_NAME_WORDS.test(await page.content())) problems.push(`${pathOf(page)}: the old name, a shield or a crest in the source`);
        await w.design(page, "logo");
      }
      // The card face carries the logo too (white, on the card).
      await open(adaPage, "/cards");
      await expect(adaPage.locator('[data-testid="logo"]:visible').first()).toBeVisible();
      // The icons answer, with the same drawing.
      const icons = await Promise.all(
        ["/icon.svg", "/apple-icon.png", "/favicon.ico"].map(async (path) => {
          const answer = await visitor.request.get(path);
          const body = await answer.body();
          return { path, status: answer.status(), type: answer.headers()["content-type"] ?? "", size: body.length, text: path.endsWith(".svg") ? body.toString("utf8") : "" };
        }),
      );
      expect(icons.map(({ path, status }) => [path, status])).toEqual([["/icon.svg", 200], ["/apple-icon.png", 200], ["/favicon.ico", 200]]);
      expect(icons.map(({ type }) => type.split(";")[0])).toEqual(["image/svg+xml", "image/png", expect.stringMatching(/^image\/(x-icon|vnd\.microsoft\.icon)$/)]);
      expect(icons[0].text).toContain(LOGO_T_PATH);
      expect(OLD_NAME_WORDS.test(icons[0].text)).toBe(false);
      expect([...surfaces].sort()).toEqual(["dark", "light"]);
      for (const icon of icons) expect(icon.size, icon.path).toBeGreaterThan(100);
      const linked = await visitor.locator('head link[rel~="icon"], head link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
      expect(linked.some((href) => href.startsWith("/icon.svg"))).toBe(true);
      expect(linked.some((href) => href.startsWith("/apple-icon.png"))).toBe(true);
      expect(problems).toEqual([]);
    }, { expect: [{ path: "/no-such-page", status: 404 }] });
  });

  // ── C: cash at the counter ───────────────────────────────────────────
  const req: Record<string, string> = {};
  const refs: Record<string, string> = {};
  await w.group([], async () => {
    await w.step(S.deposit, async () => {
      const taraPage = await staffTabFor(tobin);
      const adaId = await idOf(taraPage, ada);
      const checking = await staffAccount(taraPage, adaId, "checking");
      await openMember(taraPage, adaId);
      await expect(taraPage.getByTestId("member-cash-deposit")).toHaveText("Deposit cash");
      await expect(taraPage.getByTestId("member-cash-withdraw")).toHaveText("Withdraw cash");
      await w.design(taraPage, "member with cash buttons");
      await openCashForm(taraPage, adaId, "deposit");
      await expect(taraPage.getByTestId("cash-member")).toHaveText("Ada Sevenc");
      await expect(taraPage.getByTestId("cash-account-option")).toHaveText([`Checking ${checking.maskedNumber} · $1,000.00 available`, /^Savings ••••\d{4} · \$1,000\.00 available$/]);
      await expect(taraPage.getByTestId("cash-id-check")).toHaveCount(0);
      await w.design(taraPage, "deposit form");
      await fillCash(taraPage, "Checking", "500.00", "500.00", { note: NOTE });
      await toReview(taraPage);
      const review = taraPage.getByTestId("cash-review");
      for (const line of ["Ada Sevenc", `Checking ${checking.maskedNumber}`, "Deposit", "$500.00", "Available now", "$1,000.00", NOTE]) await expect(review).toContainText(line);
      await expect(taraPage.getByTestId("cash-approver")).toHaveText("Posts now.");
      await expect(taraPage.getByTestId("cash-confirm")).toHaveText("Deposit $500.00");
      await w.design(taraPage, "deposit review");
      expect((await confirmCash(taraPage)).status()).toBe(201);
      await expectTitle(taraPage, "Cash deposit posted");
      await expect(taraPage.getByTestId("cash-reference")).toHaveText(/^[A-Z0-9-]{6,}$/);
      await expect(taraPage.getByTestId("cash-available")).toHaveText("$1,500.00");
      refs.ada500 = await taraPage.getByTestId("cash-reference").innerText();
      posted.push({ by: tobin.email, direction: "deposit", cents: 500_00 });
      await w.design(taraPage, "deposit posted");

      // The member: history, Home, notifications and email; never the note.
      const adaPage = await memberTab(ada);
      await expectBalances(adaPage, { checking: "$1,500.00", savings: "$1,000.00" });
      await expect(adaPage.locator('section[aria-labelledby="recent-title"]')).toContainText("Cash deposit");
      await openHistory(adaPage, checking.id);
      const row = rowOn(adaPage, refs.ada500);
      await expect(row).toContainText("Cash deposit");
      await expect(row).toContainText("+$500.00");
      const notice = await openNewest(adaPage, "cash_deposit");
      await expect(notice.title).toHaveText("Cash deposit");
      await expect(notice.body).toHaveText(`$500.00 was deposited in cash to your checking ${checking.maskedNumber}.`);
      await expect.poll(async () => (await emailsTo(ada.email)).filter((message) => message.text.includes("$500.00 was deposited in cash")).length).toBe(1);
      const [email] = (await emailsTo(ada.email)).filter((message) => message.text.includes("$500.00 was deposited in cash"));
      expect(email.subject).toBe(`Cash deposit · ${BRAND_NAME}`);
      expect(email.text.trim().endsWith(siteNotice)).toBe(true);
      expect(email.text).not.toContain(NOTE);
      const seen = [await adaPage.content(), JSON.stringify(await rowsOf(adaPage, checking.id)), JSON.stringify((await ask(adaPage, "/notifications")).json)];
      expect(seen.filter((text) => text.includes(NOTE))).toEqual([]);
      await adaPage.close();
    });

    await w.step(
      S.withdraw,
      async () => {
        const taraPage = await staffTabFor(tobin);
        const adaId = await idOf(taraPage, ada);
        const checking = await staffAccount(taraPage, adaId, "checking");
        // $300.00 held: $1,200.00 of the $1,500.00 is available.
        const held = await ask(taraPage, `/staff/members/${adaId}/holds`, "POST", { accountId: checking.id, amountCents: 300_00, reason: "account_review" }, randomUUID());
        expect(held.status, held.json.description).toBe(201);
        await openCashForm(taraPage, adaId, "withdrawal");
        await expect(taraPage.getByTestId("cash-account-option").filter({ hasText: "Checking" })).toHaveText(`Checking ${checking.maskedNumber} · $1,200.00 available`);
        await w.design(taraPage, "withdrawal form");
        // The ID check left empty.
        const none = await requestsDuring(taraPage, /\/api\/v1\/staff\/cash$/, async () => {
          await fillCash(taraPage, "Checking", "1250.00");
          await taraPage.getByTestId("cash-continue").click();
          await expect(taraPage.locator("#cash-idCheck-error")).toHaveText("Check the member's ID before paying out cash.");
          await expect(taraPage.locator("#cash-idCheck")).toBeFocused();
        });
        expect(none).toHaveLength(0);
        await w.design(taraPage, "withdrawal, ID not checked");
        // More than available: the hold counts.
        await taraPage.getByTestId("cash-id-check").locator("input").check();
        await toReview(taraPage);
        await expect(taraPage.getByTestId("cash-approver")).toHaveText("A Manager must approve this.");
        expect((await confirmCash(taraPage)).status()).toBe(422);
        await expect(taraPage.getByTestId("cash-refused")).toHaveText("This account has only $1,200.00 available. Nothing moved.");
        await expect(taraPage.getByTestId("cash-refused")).toBeFocused();
        await w.design(taraPage, "withdrawal refused");
        const byApi = await postCash(taraPage, { member: adaId, accountId: checking.id, direction: "withdrawal", amountCents: 1_200_01, idChecked: true });
        expect([byApi.status, reasonOf(byApi), byApi.json.data.availableCents]).toEqual([422, "insufficient_funds", 1_200_00]);
        const noId = await postCash(taraPage, { member: adaId, accountId: checking.id, direction: "withdrawal", amountCents: 100_00 });
        expect(noId.status).toBe(400);
        // $200.00 posts.
        await taraPage.reload();
        await expect(taraPage.getByTestId("cash-account-option").first()).toBeVisible();
        await fillCash(taraPage, "Checking", "200.00", "200.00", { idChecked: true });
        await toReview(taraPage);
        await expect(taraPage.getByTestId("cash-review")).toContainText("ID checked");
        await expect(taraPage.getByTestId("cash-approver")).toHaveText("Posts now.");
        await expect(taraPage.getByTestId("cash-confirm")).toHaveText("Withdraw $200.00");
        expect((await confirmCash(taraPage)).status()).toBe(201);
        await expectTitle(taraPage, "Cash withdrawal posted");
        await expect(taraPage.getByTestId("cash-available")).toHaveText("$1,000.00");
        refs.ada200 = await taraPage.getByTestId("cash-reference").innerText();
        posted.push({ by: tobin.email, direction: "withdrawal", cents: 200_00 });
        await w.design(taraPage, "withdrawal posted");
        const after = await staffAccount(taraPage, adaId, "checking");
        expect([after.balanceCents, after.availableCents]).toEqual([1_300_00, 1_000_00]);
      },
      { expect: [api("/staff/cash", 422), api("/staff/cash", 400)] },
    );

    await w.step(
      S.amounts,
      async () => {
        const taraPage = await staffTabFor(tobin);
        const adaId = await idOf(taraPage, ada);
        const checking = await staffAccount(taraPage, adaId, "checking");
        await openCashForm(taraPage, adaId, "deposit");
        const sent = await requestsDuring(taraPage, /\/api\/v1\/staff\/cash$/, async () => {
          await fillCash(taraPage, "Checking", "25.00", "52.00");
          await taraPage.getByTestId("cash-continue").click();
          await expect(taraPage.locator("#cash-again-helper-text")).toHaveText("The two amounts don't match");
          await expect(taraPage.locator("#cash-again")).toBeFocused();
          await w.design(taraPage, "amounts don't match");
          for (const amount of ["0", "0.00", "abc", "12a"]) {
            await taraPage.getByTestId("cash-amount").fill(amount);
            await taraPage.getByTestId("cash-again").fill(amount);
            await taraPage.getByTestId("cash-continue").click();
            await expect(taraPage.locator("#cash-amount-helper-text"), amount).toHaveText("Enter an amount above $0.00");
            await expect(taraPage.locator("#cash-amount")).toBeFocused();
          }
          await w.design(taraPage, "amount refused");
        });
        expect(sent).toHaveLength(0);
        // The server refuses them too, and a balance.
        for (const amountCents of [0, -1, NO_LIMIT_CENTS + 1, 12.5, "12a"]) {
          const answer = await postCash(taraPage, { member: adaId, accountId: checking.id, direction: "deposit", amountCents });
          expect(answer.status, String(amountCents)).toBe(400);
        }
        // $25,000.00 is allowed: a deposit has no limit (owner, 2026-12-25).
        await taraPage.getByTestId("cash-amount").fill("25000");
        await taraPage.getByTestId("cash-again").fill("25000.00");
        await toReview(taraPage);
        await expect(taraPage.getByTestId("cash-review-amount")).toHaveText("$25,000.00");
        await expect(taraPage.getByTestId("cash-approver")).toHaveText("Posts now.");
        await taraPage.getByTestId("cash-back").click();
        await expect(taraPage.getByTestId("cash-amount")).toHaveValue("25000");
        // A double click posts once; Back, Forward and a reload post nothing more.
        await taraPage.getByTestId("cash-amount").fill("25.00");
        await taraPage.getByTestId("cash-again").fill("25.00");
        await toReview(taraPage);
        const posts = await requestsDuring(taraPage, /\/api\/v1\/staff\/cash$/, async () => {
          await taraPage.getByTestId("cash-confirm").dblclick();
          await expectTitle(taraPage, "Cash deposit posted");
          await settle(taraPage);
          await taraPage.goBack();
          await expect(taraPage).toHaveURL(new RegExp(`/staff/members/${adaId}$`));
          await settle(taraPage);
          await taraPage.goForward();
          await expectTitle(taraPage, "Deposit cash");
          await settle(taraPage);
          await taraPage.reload();
          await expectTitle(taraPage, "Deposit cash");
          await settle(taraPage);
        });
        expect(posts.filter((request) => request.startsWith("POST "))).toHaveLength(1);
        posted.push({ by: tobin.email, direction: "deposit", cents: 25_00 });
        const mine = (await ask(taraPage, "/staff/cash?view=mine")).json.data.requests as (CashAnswer & { member: { id: string } })[];
        expect(mine.filter((each) => each.member.id === adaId && each.amountCents === 25_00)).toHaveLength(1);
        // The same key twice: one posting, the same answer.
        const key = randomUUID();
        const first = await postCash(taraPage, { member: adaId, accountId: checking.id, direction: "deposit", amountCents: 10_00 }, key);
        const again = await postCash(taraPage, { member: adaId, accountId: checking.id, direction: "deposit", amountCents: 10_00 }, key);
        expect([first.status, again.status]).toEqual([201, 201]);
        expect(cashOf(again).reference).toBe(cashOf(first).reference);
        posted.push({ by: tobin.email, direction: "deposit", cents: 10_00 });
        const other = await postCash(taraPage, { member: adaId, accountId: checking.id, direction: "deposit", amountCents: 11_00 }, key);
        expect([other.status, reasonOf(other)]).toEqual([422, "key_mismatch"]);
        const adaRows = await rowsOf(await memberTab(ada), checking.id);
        expect(adaRows.filter((row) => row.type === "cash_deposit").map((row) => row.amountCents).sort((a, b) => a - b)).toEqual([10_00, 25_00, 500_00]);
      },
      { expect: [api("/staff/cash", 400), api("/staff/cash", 422)] },
    );
  });

  await w.group([], async () => {
    await w.step(S.approval, async () => {
      const taraPage = await staffTabFor(tobin);
      const benId = await idOf(taraPage, ben);
      const checking = await staffAccount(taraPage, benId, "checking");
      await openCashForm(taraPage, benId, "withdrawal");
      await fillCash(taraPage, "Checking", "1200.00", "1,200.00", { idChecked: true, note: NOTE });
      await toReview(taraPage);
      await expect(taraPage.getByTestId("cash-approver")).toHaveText("A Manager must approve this.");
      await w.design(taraPage, "review, needs a Manager");
      expect((await confirmCash(taraPage)).status()).toBe(202);
      await expectTitle(taraPage, "Waiting for a Manager");
      await expect(taraPage.getByTestId("cash-waiting")).toHaveText("Nothing moves until then.");
      await w.design(taraPage, "waiting for a Manager");
      await taraPage.getByTestId("cash-see-request").click();
      await expect(taraPage).toHaveURL(/\/staff\/cash\/[^/?]+$/);
      req.ben1200 = taraPage.url().split("/").pop()!;
      await expect(taraPage.getByTestId("cash-status")).toHaveText("Waiting");
      await expect(taraPage.getByTestId("cash-request-waiting")).toHaveText("Waiting for a Manager to approve it. Nothing has moved.");
      await expect(taraPage.getByTestId("cash-approve")).toHaveCount(0);
      await expect(taraPage.getByTestId("cash-cancel")).toBeVisible();
      await expect(taraPage.getByTestId("cash-effect")).toHaveText(`Checking ${checking.maskedNumber}: Available $2,000.00 → $800.00`);
      await settle(taraPage);
      await w.design(taraPage, "request, teller");
      const teller = await ask(taraPage, `/staff/cash/${req.ben1200}/approve`, "POST", {}, randomUUID());
      expect(teller.status).toBe(403);
      // Nothing moved and the member sees nothing.
      const benPage = await memberTab(ben);
      await expectBalances(benPage, { checking: "$2,000.00", savings: "$1,000.00" });
      expect((await rowsOf(benPage, checking.id)).filter((row) => row.type.startsWith("cash_"))).toEqual([]);
      await openNotifications(benPage);
      await expect(cashKinds(benPage)).toHaveCount(0);
      // A Manager: the queue, the request, Approve.
      const maraPage = await staffTabFor(mara);
      await staffNav(maraPage).getByRole("link", { name: "Cash" }).click();
      await expect(maraPage).toHaveURL(/\/staff\/cash$/);
      await expect(maraPage.getByTestId("cash-tab-queue")).toHaveText(/^Waiting for approval \(\d+\)$/);
      const queued = maraPage.locator(`[data-testid="cash-row"][data-request="${req.ben1200}"]`);
      await expect(queued).toContainText("$1,200.00");
      await expect(queued).toContainText("Withdrawal");
      await expect(queued).toContainText(short(ben));
      await expect(queued).toContainText("Asked by Tobin S.");
      await settle(maraPage);
      await w.design(maraPage, "cash, Manager queue");
      await queued.getByRole("link").click();
      await expect(maraPage.getByTestId("cash-approve")).toBeVisible();
      await expect(maraPage.getByTestId("cash-request-waiting")).toHaveText("Waiting for a Manager to approve it. Nothing has moved.");
      await settle(maraPage);
      await w.design(maraPage, "request, Manager");
      await maraPage.getByTestId("cash-approve").click();
      await expect(dialog(maraPage)).toContainText(`Post a $1,200.00 withdrawal from checking ${checking.maskedNumber} now. The member is told.`);
      await w.design(maraPage, "approve dialog");
      await dialog(maraPage).getByRole("button", { name: "Cancel", exact: true }).click();
      await approveOnPage(maraPage, "ID seen, counted with the teller");
      await expect(dialog(maraPage)).toHaveCount(0);
      await expect(maraPage.getByTestId("cash-status")).toHaveText("Posted");
      await expect(maraPage.getByTestId("cash-request-reference")).toHaveText(/^[A-Z0-9-]{6,}$/);
      await expect(maraPage.getByTestId("cash-steps")).toContainText("Approved and posted by Mara S.");
      await settle(maraPage);
      await w.design(maraPage, "request posted");
      posted.push({ by: tobin.email, direction: "withdrawal", cents: 1_200_00 });
      await visit(benPage, "/dashboard");
      await expectBalances(benPage, { checking: "$800.00", savings: "$1,000.00" });
      const notice = await openNewest(benPage, "cash_withdrawal");
      await expect(notice.body).toHaveText(`$1,200.00 was withdrawn in cash from your checking ${checking.maskedNumber}.`);
      await expect(benPage.locator("main")).not.toContainText(NOTE);
      await benPage.close();
    }, { expect: [api("/staff/cash/[id]/approve", 403)] });

    await w.step(
      S.ownManager,
      async () => {
        const maraPage = await staffTabFor(mara);
        const cleoId = await idOf(maraPage, cleo);
        const checking = await staffAccount(maraPage, cleoId, "checking");
        await openCashForm(maraPage, cleoId, "withdrawal");
        await fillCash(maraPage, "Checking", "1000.00", "1000.00", { idChecked: true });
        await toReview(maraPage);
        await expect(maraPage.getByTestId("cash-approver")).toHaveText("A second Manager must approve this.");
        expect((await confirmCash(maraPage)).status()).toBe(202);
        await expectTitle(maraPage, "Waiting for another Manager");
        await w.design(maraPage, "waiting for another Manager");
        await maraPage.getByTestId("cash-see-request").click();
        await expect(maraPage.getByTestId("cash-status")).toHaveText("Waiting");
        req.cleo1000 = maraPage.url().split("/").pop()!;
        await expect(maraPage.getByTestId("cash-request-waiting")).toHaveText("You asked for this, so another Manager must approve it.");
        await expect(maraPage.getByTestId("cash-approve")).toHaveCount(0);
        await expect(maraPage.getByTestId("cash-reject")).toHaveCount(0);
        await expect(maraPage.getByTestId("cash-cancel")).toBeVisible();
        await settle(maraPage);
        await w.design(maraPage, "own request, Manager");
        const own = await ask(maraPage, `/staff/cash/${req.cleo1000}/approve`, "POST", {}, randomUUID());
        expect([own.status, reasonOf(own)]).toEqual([403, "requester_cannot_approve"]);
        expect((await staffAccount(maraPage, cleoId, "checking")).balanceCents).toBe(1_000_00);
        // The second Manager.
        const miloPage = await staffTabFor(milo);
        await openRequest(miloPage, req.cleo1000);
        await expect(miloPage.getByTestId("cash-steps")).toContainText("Asked by Mara S.");
        await approveOnPage(miloPage);
        await expect(miloPage.getByTestId("cash-status")).toHaveText("Posted");
        await expect(miloPage.getByTestId("cash-steps")).toContainText("Approved and posted by Milo S.");
        posted.push({ by: mara.email, direction: "withdrawal", cents: 1_000_00 });
        const after = await staffAccount(miloPage, cleoId, "checking");
        expect(after.balanceCents).toBe(0);
        expect(after.id).toBe(checking.id);
      },
      { expect: [api("/staff/cash/[id]/approve", 403)] },
    );

    await w.step(S.sameDay, async () => {
      const taraPage = await staffTabFor(tobin);
      const devId = await idOf(taraPage, dev);
      await openCashForm(taraPage, devId, "withdrawal");
      await fillCash(taraPage, "Savings", "600.00", "600.00", { idChecked: true });
      await toReview(taraPage);
      await expect(taraPage.getByTestId("cash-approver")).toHaveText("Posts now.");
      expect((await confirmCash(taraPage)).status()).toBe(201);
      await expect(taraPage.getByTestId("cash-available")).toHaveText("$400.00");
      posted.push({ by: tobin.email, direction: "withdrawal", cents: 600_00 });
      await taraPage.getByTestId("cash-done").getByRole("link", { name: "Back to the member" }).click();
      await openCashForm(taraPage, devId, "withdrawal");
      await fillCash(taraPage, "Checking", "500.00", "500.00", { idChecked: true });
      await toReview(taraPage);
      // $600.00 already today, from savings: $1,100.00 with this one. The day is per member.
      await expect(taraPage.getByTestId("cash-approver")).toHaveText("A Manager must approve this.");
      expect((await confirmCash(taraPage)).status()).toBe(202);
      await expectTitle(taraPage, "Waiting for a Manager");
      // A deposit the same day is counted on its own and never waits: $1,500.00 posts.
      const savings = await staffAccount(taraPage, devId, "savings");
      const into = await postCash(taraPage, { member: devId, accountId: savings.id, direction: "deposit", amountCents: 1_500_00 });
      expect(into.status, into.json.description).toBe(201);
      posted.push({ by: tobin.email, direction: "deposit", cents: 1_500_00 });
      expect((await staffAccount(taraPage, devId, "savings")).balanceCents).toBe(1_900_00);
    });

    await w.step(S.rejectCancel, async () => {
      const taraPage = await staffTabFor(tobin);
      const eveId = await idOf(taraPage, eve);
      const checking = await staffAccount(taraPage, eveId, "checking");
      // Withdrawals of $1,000.00: each waits for a Manager (deposits post at once).
      const first = await postCash(taraPage, { member: eveId, accountId: checking.id, direction: "withdrawal", amountCents: 1_000_00, idChecked: true, note: NOTE });
      expect(first.status).toBe(202);
      req.eveFirst = cashOf(first).id;
      const second = await postCash(taraPage, { member: eveId, accountId: checking.id, direction: "withdrawal", amountCents: 1_000_00, idChecked: true });
      expect(second.status).toBe(202);
      req.eveSecond = cashOf(second).id;
      // Rejected by a Manager with a reason.
      const miloPage = await staffTabFor(milo);
      await openRequest(miloPage, req.eveFirst);
      await miloPage.getByTestId("cash-reject").click();
      await expect(dialog(miloPage).getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
      await dialog(miloPage).getByTestId("action-confirm").click();
      await expect(dialog(miloPage).getByTestId("action-reason")).toBeFocused();
      await dialog(miloPage).getByTestId("action-reason").selectOption("other");
      await dialog(miloPage).getByTestId("action-confirm").click();
      await expect(dialog(miloPage).locator("#action-note-helper-text")).toHaveText("Add a note when the reason is Other");
      await w.design(miloPage, "reject dialog, errors");
      await dialog(miloPage).getByTestId("action-reason").selectOption("wrong_amount");
      await dialog(miloPage).getByTestId("action-note").fill("The member counted $1,050.00");
      await dialog(miloPage).getByTestId("action-confirm").click();
      await expect(dialog(miloPage)).toHaveCount(0);
      await expect(miloPage.getByTestId("cash-status")).toHaveText("Rejected");
      await expect(miloPage.locator("main")).toContainText("Wrong amount");
      await settle(miloPage);
      await w.design(miloPage, "request rejected");
      // The requester sees why, and cancels the other.
      await openRequest(taraPage, req.eveFirst);
      await expect(taraPage.locator("main")).toContainText("Wrong amount");
      await expect(taraPage.locator("main")).toContainText("The member counted $1,050.00");
      await expect(taraPage.getByTestId("cash-cancel")).toHaveCount(0);
      await openRequest(taraPage, req.eveSecond);
      await taraPage.getByTestId("cash-cancel").click();
      await expect(dialog(taraPage)).toContainText(`Cancel a $1,000.00 withdrawal from checking ${checking.maskedNumber}. Nothing moves.`);
      await w.design(taraPage, "cancel dialog");
      await dialog(taraPage).getByTestId("action-confirm").click();
      await expect(dialog(taraPage)).toHaveCount(0);
      await expect(taraPage.getByTestId("cash-status")).toHaveText("Cancelled");
      await expect(taraPage.getByTestId("cash-steps")).toContainText("Cancelled by the requester");
      await settle(taraPage);
      await w.design(taraPage, "request cancelled");
      // No money moved, nothing told.
      const evePage = await memberTab(eve);
      await expectBalances(evePage, { checking: "$1,000.00", savings: "$1,000.00" });
      await openNotifications(evePage);
      await expect(cashKinds(evePage)).toHaveCount(0);
      await evePage.close();
    });

    await w.step(
      S.spent,
      async () => {
        const taraPage = await staffTabFor(tobin);
        const finnId = await idOf(taraPage, finn);
        const checking = await staffAccount(taraPage, finnId, "checking");
        const waiting = await postCash(taraPage, { member: finnId, accountId: checking.id, direction: "withdrawal", amountCents: 1_200_00, idChecked: true });
        expect(waiting.status).toBe(202);
        req.finn1200 = cashOf(waiting).id;
        // Finn moves $800.00 to savings: $700.00 left in checking.
        const finnPage = await memberTab(finn);
        const savings = await accountOf(finnPage, "savings");
        const moved = await ask(finnPage, "/transfers/internal", "POST", { fromAccountId: checking.id, toAccountId: savings.id, amountCents: 800_00 }, randomUUID());
        expect(moved.status, moved.json.description).toBe(201);
        const maraPage = await staffTabFor(mara);
        await openRequest(maraPage, req.finn1200);
        await expect(maraPage.getByTestId("cash-effect")).toContainText(`Checking ${checking.maskedNumber}: Available $700.00 → `);
        await approveOnPage(maraPage);
        await expect(dialog(maraPage).getByTestId("action-error")).toHaveText("This account has only $700.00 available. Nothing moved.");
        await w.design(maraPage, "approve refused");
        await dialog(maraPage).getByRole("button", { name: "Cancel", exact: true }).click();
        await maraPage.reload();
        await expect(maraPage.getByTestId("cash-status")).toHaveText("Waiting");
        await visit(finnPage, "/dashboard");
        await expectBalances(finnPage, { checking: "$700.00", savings: "$1,800.00" });
        await finnPage.close();
      },
      { expect: [api("/staff/cash/[id]/approve", 422)] },
    );

    await w.step(
      S.locked,
      async () => {
        // A certificate, opened before the lock.
        const gusPage = await memberTab(gus);
        const gusSavings = await accountOf(gusPage, "savings");
        const opened = await ask(gusPage, "/certificates", "POST", { fromAccountId: gusSavings.id, amountCents: 1_000_00, maturity: { action: "renew" }, termsAccepted: true }, randomUUID());
        expect(opened.status, opened.json.description).toBe(201);
        const certificate = opened.json.data.certificate as { id: string };
        await gusPage.close();
        const suriPage = await staffTabFor(suri);
        const gusId = await idOf(suriPage, gus);
        const locked = await ask(suriPage, `/staff/members/${gusId}/lock`, "POST", { reason: "account_review", note: null }, randomUUID());
        expect(locked.status, locked.json.description).toBe(200);
        // The withdrawal form says why, and the API refuses.
        const taraPage = await staffTabFor(tobin);
        const checking = await staffAccount(taraPage, gusId, "checking");
        await openCashForm(taraPage, gusId, "withdrawal");
        await expect(taraPage.getByTestId("cash-blocked")).toContainText("This member's online banking is locked, so cash can't be withdrawn. A deposit is possible.");
        await expect(taraPage.getByTestId("cash-amount")).toHaveCount(0);
        await w.design(taraPage, "withdrawal, member locked");
        const out = await postCash(taraPage, { member: gusId, accountId: checking.id, direction: "withdrawal", amountCents: 50_00, idChecked: true });
        expect([out.status, reasonOf(out)]).toEqual([409, "member_locked"]);
        // A deposit works; the certificate is never offered.
        await taraPage.getByTestId("cash-direction-deposit").locator("input").check();
        await expect(taraPage.getByTestId("cash-blocked")).toHaveCount(0);
        await expect(taraPage.getByTestId("cash-account-option")).toHaveCount(2);
        await expect(taraPage.getByTestId("cash-account-option")).toHaveText([/^Checking /, /^Savings /]);
        await fillCash(taraPage, "Checking", "100.00");
        await toReview(taraPage);
        expect((await confirmCash(taraPage)).status()).toBe(201);
        await expect(taraPage.getByTestId("cash-available")).toHaveText("$1,100.00");
        posted.push({ by: tobin.email, direction: "deposit", cents: 100_00 });
        const quote = (await ask(taraPage, `/staff/cash/quote?member=${gusId}`)).json.data as { accounts: { type: string }[] };
        expect(quote.accounts.map(({ type }) => type)).toEqual(["checking", "savings"]);
        const toCertificate = await postCash(taraPage, { member: gusId, accountId: certificate.id, direction: "deposit", amountCents: 50_00 });
        expect([[404, 422].includes(toCertificate.status), reasonOf(toCertificate)]).toEqual([true, "account_not_allowed"]);
      },
      { expect: [api("/staff/cash", 409), api("/staff/cash", 422), api("/staff/cash", 404)] },
    );

    await w.step(
      S.reversal,
      async () => {
        const taraPage = await staffTabFor(tobin);
        const halId = await idOf(taraPage, hal);
        const checking = await staffAccount(taraPage, halId, "checking");
        const deposit = await postCash(taraPage, { member: halId, accountId: checking.id, direction: "deposit", amountCents: 300_00 });
        expect(deposit.status).toBe(201);
        posted.push({ by: tobin.email, direction: "deposit", cents: 300_00 });
        refs.hal300 = cashOf(deposit).reference!;
        // Its requester: refused, on the page and by the API.
        const quote = await ask(taraPage, `/staff/reversals/quote?reference=${refs.hal300}`);
        expect([quote.status, (quote.json.data as { reversible?: boolean }).reversible, (quote.json.data as { refusal?: string }).refusal]).toEqual([200, false, "cash_requester"]);
        const own = await ask(taraPage, "/staff/reversals", "POST", { reference: refs.hal300, reason: "posted_in_error" }, randomUUID());
        expect([own.status, reasonOf(own)]).toEqual([403, "cash_requester"]);
        await visit(taraPage, `/staff/members/${halId}/reversals/new?reference=${refs.hal300}`);
        await expect(taraPage.getByTestId("reverse-why")).toHaveText("You asked for this cash, so someone else must reverse it.");
        await settle(taraPage);
        await w.design(taraPage, "reverse cash, its requester");
        // A Manager reverses it.
        const maraPage = await staffTabFor(mara);
        await visit(maraPage, `/staff/members/${halId}/reversals/new?reference=${refs.hal300}`);
        await expect(maraPage.getByTestId("reversal-reference")).toHaveText(refs.hal300);
        await expect(maraPage.locator("main")).toContainText("Cash deposit");
        await maraPage.getByTestId("reverse-reason").selectOption("posted_in_error");
        await maraPage.getByTestId("reverse-review").click();
        await expect(dialog(maraPage)).toContainText("Cash at the counter");
        await w.design(maraPage, "reverse cash, confirm");
        await dialog(maraPage).getByTestId("reverse-confirm").click();
        await expect(maraPage.getByTestId("reversal-status")).toHaveText("Posted");
        // The member: back to $1,000.00; cash can't be disputed.
        const halPage = await memberTab(hal);
        await expectBalances(halPage, { checking: "$1,000.00", savings: "$1,000.00" });
        const rows = await rowsOf(halPage, checking.id);
        expect(rows.find((row) => row.reference === refs.hal300)?.disputable).toBe(false);
        const disputed = await ask(halPage, "/disputes", "POST", { accountId: checking.id, reference: refs.hal300, reason: "not_received", amountCents: 300_00, description: "I never handed over this cash." }, randomUUID());
        expect([disputed.status, reasonOf(disputed)]).toEqual([422, "not_disputable"]);
        await halPage.close();
        const adaPage = await memberTab(ada);
        const adaChecking = await accountOf(adaPage, "checking");
        expect((await rowsOf(adaPage, adaChecking.id)).find((row) => row.reference === refs.ada200)?.disputable).toBe(false);
        const out = await ask(adaPage, "/disputes", "POST", { accountId: adaChecking.id, reference: refs.ada200, reason: "not_received", amountCents: 200_00, description: "I was never paid this cash." }, randomUUID());
        expect([out.status, reasonOf(out)]).toEqual([422, "not_disputable"]);
        await openHistory(adaPage, adaChecking.id);
        await expect(rowOn(adaPage, refs.ada200).getByRole("link", { name: "Dispute this transaction" })).toHaveCount(0);
        await adaPage.close();
      },
      { expect: [api("/staff/reversals", 403), api("/disputes", 422)] },
    );

    await w.step(
      S.cashPage,
      async () => {
        const sum = (list: Posted[], direction: Posted["direction"]) => list.filter((each) => each.direction === direction).reduce((total, each) => total + each.cents, 0);
        const expectTotals = async (page: Page, list: Posted[], heading: string) => {
          await expect(page.locator("#cash-today-title")).toHaveText(heading);
          await expect(page.getByTestId("cash-in")).toHaveText(formatCents(sum(list, "deposit")));
          await expect(page.getByTestId("cash-out")).toHaveText(formatCents(sum(list, "withdrawal")));
          await expect(page.getByTestId("cash-difference")).toHaveText(formatCents(sum(list, "deposit") - sum(list, "withdrawal")));
        };
        // A teller: their own.
        const taraPage = await staffTabFor(tobin);
        await visit(taraPage, "/staff");
        await expect(taraPage.getByTestId("staff-tool-cash")).toContainText("Deposit and withdraw cash for members, and see today's totals.");
        await staffNav(taraPage).getByRole("link", { name: "Cash" }).click();
        await expect(taraPage).toHaveURL(/\/staff\/cash$/);
        await expectTotals(taraPage, posted.filter(({ by }) => by === tobin.email), "Your cash today");
        await expect(taraPage.getByRole("heading", { name: "Your requests" })).toBeVisible();
        await expect(taraPage.getByTestId("cash-tab-queue")).toHaveCount(0);
        await expect(taraPage.getByTestId("cash-row").first()).toBeVisible();
        const statuses = await taraPage.getByTestId("cash-status").allInnerTexts();
        expect(new Set(statuses)).toEqual(new Set(["Posted", "Waiting", "Rejected", "Cancelled"]));
        await settle(taraPage);
        await w.design(taraPage, "cash, teller");
        // A Manager: everyone's; the queue oldest first, then All.
        const maraPage = await staffTabFor(mara);
        await visit(maraPage, "/staff");
        await expect(maraPage.getByTestId("staff-tool-cash")).toContainText("Approve cash requests and see today's totals.");
        await visit(maraPage, "/staff/cash");
        await expectTotals(maraPage, posted, "Everyone's cash today");
        const list = (await ask(maraPage, "/staff/cash?view=queue")).json.data as { requests: { id: string; requestedAt: string }[]; waiting: number };
        await expect(maraPage.getByTestId("cash-tab-queue")).toHaveText(`Waiting for approval (${list.waiting})`);
        await expect(maraPage.getByTestId("cash-waiting")).toHaveText(list.waiting === 1 ? "1 waiting, oldest first." : `${list.waiting} waiting, oldest first.`);
        const times = list.requests.map(({ requestedAt }) => Date.parse(requestedAt));
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(await maraPage.getByTestId("cash-row").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-request")))).toEqual(list.requests.map(({ id }) => id));
        await maraPage.getByTestId("cash-tab-all").click();
        await expect(maraPage).toHaveURL(/\/staff\/cash\?view=all$/);
        await expect(maraPage.locator(`[data-testid="cash-row"][data-request="${req.eveFirst}"]`)).toContainText("Rejected");
        await settle(maraPage);
        await w.design(maraPage, "cash, all");
        // Support: no item, no buttons, no page; the API refuses.
        const suriPage = await staffTabFor(suri);
        await visit(suriPage, "/staff");
        await expect(staffNav(suriPage).getByRole("link")).toHaveText(["Home", "Members", "Audit log"]);
        await expect(suriPage.getByTestId("staff-nav-cash")).toHaveCount(0);
        await expect(suriPage.getByTestId("staff-tool-cash")).toHaveCount(0);
        const adaId = await idOf(suriPage, ada);
        await openMember(suriPage, adaId);
        await expect(suriPage.getByTestId("member-cash-deposit")).toHaveCount(0);
        await expect(suriPage.getByTestId("member-cash-withdraw")).toHaveCount(0);
        for (const route of ["/staff/cash", `/staff/cash/${req.ben1200}`, `/staff/members/${adaId}/cash/new?direction=deposit`]) {
          await visit(suriPage, route);
          await expect(suriPage.getByTestId("staff-no-permission"), route).toBeVisible();
          await w.design(suriPage, "no permission");
        }
        const checking = await staffAccount(suriPage, adaId, "checking");
        const refused = [
          await ask(suriPage, "/staff/cash"),
          await ask(suriPage, `/staff/cash/${req.ben1200}`),
          await ask(suriPage, `/staff/cash/quote?member=${adaId}`),
          await postCash(suriPage, { member: adaId, accountId: checking.id, direction: "deposit", amountCents: 10_00 }),
          await ask(suriPage, `/staff/cash/${req.finn1200}/approve`, "POST", {}, randomUUID()),
          await ask(suriPage, `/staff/cash/${req.finn1200}/reject`, "POST", { reason: "not_justified" }, randomUUID()),
          await ask(suriPage, `/staff/cash/${req.finn1200}/cancel`, "POST", {}, randomUUID()),
        ];
        expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 403));
      },
      { expect: [api("/staff/cash", 403), api("/staff/cash/[id]", 403), api("/staff/cash/quote", 403), api("/staff/cash/[id]/approve", 403), api("/staff/cash/[id]/reject", 403), api("/staff/cash/[id]/cancel", 403)] },
    );

    await w.step(S.audit, async () => {
      const maraPage = await staffTabFor(mara);
      const words: [string, string][] = [
        ["cash.posted", "Posted cash at the counter"],
        ["cash.requested", "Asked for cash approval"],
        ["cash.approved", "Approved cash at the counter"],
        ["cash.rejected", "Rejected a cash request"],
        ["cash.cancelled", "Cancelled a cash request"],
        ["cash.refused", "Cash refused"],
        ["cash.listed", "Viewed cash requests"],
        ["cash.viewed", "Viewed a cash request"],
        ["cash.quoted", "Opened the cash form"],
      ];
      await visit(maraPage, "/staff/audit");
      await expect(maraPage.getByTestId("audit-list")).toBeVisible();
      await settle(maraPage);
      const rows = maraPage.getByTestId("audit-row");
      const secrets = [...keysUsed, NOTE, "ID seen, counted with the teller", "The member counted $1,050.00"];
      for (const [action, text] of words) {
        await maraPage.getByTestId("audit-action-filter").selectOption(action);
        await maraPage.getByTestId("audit-apply").click();
        await expect(maraPage).toHaveURL(new RegExp(`action=${action.replace(".", "\\.")}`));
        await expect(rows.first()).toBeVisible();
        expect(await rows.evaluateAll((items, wanted) => items.filter((item) => item.getAttribute("data-action") !== wanted).length, action)).toBe(0);
        await expect(rows.first()).toContainText(text);
        if (!["cash.listed", "cash.refused", "cash.quoted"].includes(action)) await expect(rows.first()).toContainText("Cash request");
        const answer = await ask(maraPage, `/staff/audit?action=${action}`);
        const seen = JSON.stringify(answer.json) + (await maraPage.locator("main").innerText());
        expect(secrets.filter((secret) => seen.includes(secret)), action).toEqual([]);
        expect(seen).not.toMatch(/sc_(csrf|session|refresh)|Idempotency/i);
      }
      // A refusal's detail: who, when, from where, and why in words.
      await maraPage.getByTestId("audit-action-filter").selectOption("cash.refused");
      await maraPage.getByTestId("audit-apply").click();
      await rows.first().getByRole("button").first().click();
      const detail = rows.first().getByTestId("audit-detail");
      await expect(detail).toBeVisible();
      await expect(detail).toContainText(/IP address\s*203\.0\.113\.\d+/);
      await w.design(maraPage, "audit log, cash refused");
    });
  });

  // ── C: inputs, keyboard, 320 px and 200% text ────────────────────────
  await w.group([S.deposit], async () => {
    await w.step(
      S.inputs,
      async () => {
        const inputsOn = (page: Page, where = "main") =>
          page
            .locator(`${where} input, ${where} textarea, ${where} select`)
            .evaluateAll((els) => [...new Set(els.filter((el) => el.getAttribute("aria-hidden") !== "true" && (el as HTMLInputElement).type !== "hidden").map((el) => el.id || el.getAttribute("name") || el.tagName.toLowerCase()))].sort());
        const outside: string[] = [];
        const check = async (page: Page, who: Staff, route: string, allowed: string[], found: string[]) => {
          for (const input of found) if (!allowed.includes(input) || FORBIDDEN_INPUT.test(input)) outside.push(`${who.role} ${route}: ${input}`);
        };
        const DEPOSIT = ["cash-account", "account", "direction", "cash-amount", "cash-again", "cash-note"];
        const taraPage = await staffTabFor(tamsin);
        const maraPage = await staffTabFor(mara);
        const kitId = await idOf(taraPage, kit);
        const pending = await postCash(taraPage, { member: kitId, accountId: (await staffAccount(taraPage, kitId, "checking")).id, direction: "withdrawal", amountCents: 1_000_00, idChecked: true });
        expect(pending.status).toBe(202);
        req.kit1000 = cashOf(pending).id;
        for (const [who, page] of [
          [tamsin, taraPage],
          [mara, maraPage],
        ] as const) {
          for (const [route, allowed] of [
            [`/staff/members/${kitId}`, []],
            [`/staff/members/${kitId}/cash/new?direction=deposit`, DEPOSIT],
            [`/staff/members/${kitId}/cash/new?direction=withdrawal`, [...DEPOSIT, "cash-idCheck"]],
            ["/staff/cash", []],
            ["/staff/cash?view=all", []],
            [`/staff/cash/${req.kit1000}`, []],
            // A decided one, when the earlier group made it: Tobin's, so
            // only a Manager may open it (a teller sees their own, D110).
            ...(req.eveFirst && who === mara ? [[`/staff/cash/${req.eveFirst}`, []]] : []),
          ] as [string, string[]][]) {
            await visit(page, route);
            await expect(page.locator("main")).toBeVisible();
            await expect(page.locator("main .MuiSkeleton-root")).toHaveCount(0);
            await settle(page);
            await check(page, who, route, allowed, await inputsOn(page));
          }
        }
        // The dialogs: a reason and a note at most.
        await openRequest(maraPage, req.kit1000);
        for (const [button, allowed] of [
          ["cash-approve", ["action-note"]],
          ["cash-reject", ["action-note", "action-reason"]],
        ] as const) {
          await maraPage.getByTestId(button).click();
          await expect(dialog(maraPage)).toBeVisible();
          await check(maraPage, mara, button, [...allowed], await inputsOn(maraPage, '[role="dialog"]'));
          await dialog(maraPage).getByRole("button", { name: "Cancel", exact: true }).click();
        }
        await openRequest(taraPage, req.kit1000);
        await taraPage.getByTestId("cash-cancel").click();
        await check(taraPage, tamsin, "cash-cancel", [], await inputsOn(taraPage, '[role="dialog"]'));
        await dialog(taraPage).getByRole("button", { name: "Cancel", exact: true }).click();
        expect(outside).toEqual([]);
        // A balance in a cash request: an unknown field.
        const checking = await staffAccount(taraPage, kitId, "checking");
        const withBalance = [
          await postCash(taraPage, { member: kitId, accountId: checking.id, direction: "deposit", amountCents: 10_00, balanceCents: 1_000_00 }),
          await ask(maraPage, `/staff/cash/${req.kit1000}/approve`, "POST", { balanceCents: 1_000_00 }, randomUUID()),
          await ask(maraPage, `/staff/cash/${req.kit1000}/reject`, "POST", { reason: "not_justified", availableCents: 1_000_00 }, randomUUID()),
        ];
        expect(withBalance.map(({ status }) => status)).toEqual([400, 400, 400]);
        for (const answer of withBalance) expect(JSON.stringify(answer.json)).toMatch(/balanceCents|availableCents/);
        expect(((await ask(maraPage, `/staff/cash/${req.kit1000}`)).json.data.request as { status: string }).status).toBe("pending");
      },
      { expect: [api("/staff/cash", 400), api("/staff/cash/[id]/approve", 400), api("/staff/cash/[id]/reject", 400)] },
    );

    await w.step(S.keyboard, async () => {
      const stops: FocusStop[] = [];
      const keys = (page: Page) => {
        const tabTo = async (what: string | RegExp) => {
          for (let i = 0; i < 120; i++) {
            await page.keyboard.press("Tab");
            const stop = await focusStop(page);
            if (!stop) continue;
            stops.push(stop);
            if (typeof what === "string" ? stop.what === what || stop.id === what : what.test(stop.what)) return;
          }
          throw new Error(`Not reached with Tab: ${what}; stops: ${stops.slice(-20).map((stop) => stop.what).join(", ")}`);
        };
        const press = async (what: string | RegExp) => {
          await tabTo(what);
          await page.keyboard.press("Enter");
        };
        return { tabTo, press };
      };
      // A deposit: Kit's $40.00 to checking.
      const taraPage = await staffTabFor(tamsin);
      const kitId = await idOf(taraPage, kit);
      await openMember(taraPage, kitId);
      const tara_ = keys(taraPage);
      await tara_.press('a "Deposit cash"');
      await expectTitle(taraPage, "Deposit cash");
      await expect(taraPage.getByTestId("cash-account-option").first()).toBeVisible();
      await settle(taraPage);
      await tara_.tabTo("cash-account");
      await taraPage.keyboard.press("Space");
      await expect(taraPage.locator("#cash-account")).toBeChecked();
      await tara_.tabTo("cash-amount");
      await taraPage.keyboard.type("40.00");
      await tara_.tabTo("cash-again");
      await taraPage.keyboard.type("40.00");
      await tara_.tabTo("cash-note");
      await taraPage.keyboard.type("Rolled coins");
      await tara_.press('button "Continue"');
      await expectTitle(taraPage, "Check the details");
      await expect(taraPage.getByRole("heading", { level: 1 })).toBeFocused();
      await tara_.press('button "Deposit $40.00"');
      await expectTitle(taraPage, "Cash deposit posted");
      posted.push({ by: tamsin.email, direction: "deposit", cents: 40_00 });
      // An approval: Kit's $1,000.00.
      const miloPage = await staffTabFor(milo);
      await openRequest(miloPage, req.kit1000);
      const milo_ = keys(miloPage);
      await milo_.press('button "Approve"');
      await expect(dialog(miloPage).getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
      await milo_.tabTo("action-note");
      await miloPage.keyboard.type("Counted with the teller");
      await milo_.press('button "Approve"');
      await expect(dialog(miloPage)).toHaveCount(0);
      await expect(miloPage.getByTestId("cash-status")).toHaveText("Posted");
      posted.push({ by: tamsin.email, direction: "withdrawal", cents: 1_000_00 });
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
    });

    await w.step(S.narrow, async () => {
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
            cut: [...document.querySelectorAll<HTMLElement>("main :is(p, li, dd, dt, h1, h2, h3, a, button, label, legend, summary), [role=dialog] :is(p, h2, button, label)")]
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
      // The longest name, the largest amounts: $10,000.00 out of savings that
      // holds $99,999,999.99, which waits for a Manager.
      const taraPage = await staffTabFor(tamsin);
      const maxId = await idOf(taraPage, max);
      await openMember(taraPage, maxId);
      await look(taraPage, "member with cash buttons");
      await openCashForm(taraPage, maxId, "withdrawal");
      await taraPage.getByTestId("cash-continue").click();
      await expect(taraPage.locator("#cash-account")).toBeFocused();
      await look(taraPage, "withdrawal form, errors");
      await fillCash(taraPage, "Savings", "10000.00", "10000.00", { idChecked: true, note: "A long note for staff about a large withdrawal counted twice by two people at the counter" });
      await look(taraPage, "withdrawal form, filled");
      await toReview(taraPage);
      await look(taraPage, "withdrawal review");
      expect((await confirmCash(taraPage)).status()).toBe(202);
      await look(taraPage, "withdrawal waiting");
      await taraPage.getByTestId("cash-see-request").click();
      await expect(taraPage.getByTestId("cash-status")).toHaveText("Waiting");
      req.max10000 = taraPage.url().split("/").pop()!;
      await settle(taraPage);
      await look(taraPage, "request, teller");
      await visit(taraPage, "/staff/cash");
      await expect(taraPage.getByTestId("cash-row").first()).toBeVisible();
      await settle(taraPage);
      await look(taraPage, "cash, teller");
      const maraPage = await staffTabFor(mara);
      await visit(maraPage, "/staff/cash");
      await expect(maraPage.locator(`[data-testid="cash-row"][data-request="${req.max10000}"]`)).toContainText("$10,000.00");
      await settle(maraPage);
      await look(maraPage, "cash, queue");
      await openRequest(maraPage, req.max10000);
      await look(maraPage, "request, Manager");
      await maraPage.getByTestId("cash-reject").click();
      await expect(dialog(maraPage)).toBeVisible();
      await look(maraPage, "reject dialog");
      await dialog(maraPage).getByRole("button", { name: "Cancel", exact: true }).click();
      await approveOnPage(maraPage);
      await expect(maraPage.getByTestId("cash-status")).toHaveText("Posted");
      posted.push({ by: tamsin.email, direction: "withdrawal", cents: 10_000_00 });
      await settle(maraPage);
      await look(maraPage, "request posted");
      await visit(maraPage, "/staff/cash?view=all");
      await expect(maraPage.getByTestId("cash-row").first()).toBeVisible();
      await settle(maraPage);
      await look(maraPage, "cash, all");
      // A deposit that posts at once, done page.
      await openCashForm(taraPage, maxId, "deposit");
      await fillCash(taraPage, "Checking", "99999.99", "99999.99");
      await toReview(taraPage);
      expect((await confirmCash(taraPage)).status()).toBe(201);
      posted.push({ by: tamsin.email, direction: "deposit", cents: 99_999_99 });
      await look(taraPage, "deposit posted");
      // The refusal, in its alert: more than the balance.
      await openCashForm(taraPage, maxId, "withdrawal");
      await fillCash(taraPage, "Checking", "200000000.00", "200000000.00", { idChecked: true });
      await toReview(taraPage);
      expect((await confirmCash(taraPage)).status()).toBe(422);
      await expect(taraPage.getByTestId("cash-refused")).toBeFocused();
      await look(taraPage, "withdrawal refused");
      expect(problems).toEqual([]);
    }, { expect: [api("/staff/cash", 422)] });
  });

  // ── October: the statement and the CSV ───────────────────────────────
  await w.group([S.deposit, S.withdraw], async () => {
    await w.step(S.statement, async () => {
      // The jobs of the days since: the month's interest and fee, and the
      // drawn check of the first step deleted when it's due (D101).
      setClock(addDays(lastDayOf(month), 2), "06:00");
      const printed = runAllJobs();
      expect(printed).toContain("unused-checks");
      setClock(addDays(lastDayOf(month), 2), "09:00");
      const adaPage = await memberTab(ada);
      const checking = await accountOf(adaPage, "checking");
      await openHistory(adaPage, checking.id);
      const csv = parseCsv((await downloadCsv(adaPage)).text);
      const cashRows = csv.slice(1).filter((cells) => /^Cash (deposit|withdrawal)$/.test(cells[2]));
      expect(cashRows.map((cells) => [cells[0], cells[1], cells[2], cells[4], cells[5]]).sort()).toEqual(
        [
          [C, "Cash deposit", "Cash deposit", "Credit", "500.00"],
          [C, "Cash deposit", "Cash deposit", "Credit", "25.00"],
          [C, "Cash deposit", "Cash deposit", "Credit", "10.00"],
          [C, "Cash withdrawal", "Cash withdrawal", "Debit", "-200.00"],
        ].sort(),
      );
      // The statement of the month.
      await visit(adaPage, `/accounts/${checking.id}/statements/${month}`);
      await expect(adaPage.getByTestId("statement")).toBeVisible();
      await settle(adaPage);
      const statement = adaPage.getByTestId("statement");
      await expect(statement).toContainText("Cash deposit");
      await expect(statement).toContainText("Cash withdrawal");
      await expect(statement).toContainText("$500.00");
      await expect(statement).toContainText("$200.00");
      await expect(statement).not.toContainText(NOTE);
      await w.design(adaPage, "statement with cash");
      // Staff see the same lines.
      const taraPage = await staffTabFor(tobin);
      const adaId = await idOf(taraPage, ada);
      await visit(taraPage, `/staff/members/${adaId}/accounts/${checking.id}/statements/${month}`);
      await expect(taraPage.getByTestId("statement")).toContainText("Cash deposit");
      await expect(taraPage.getByTestId("statement")).toContainText("Cash withdrawal");
      await adaPage.close();
    });
  });

  w.finish();
});
