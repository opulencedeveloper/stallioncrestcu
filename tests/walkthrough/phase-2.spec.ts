import { expect, test, type Page } from "@playwright/test";
import { siteNotice } from "@/resources/layout";
import { formatDate, formatMonth } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { parseCsv } from "../support/csv";
import { DEPOSITS } from "../support/ledger-deposits";
import type { WalkthroughHistory } from "../support/walkthrough-history";
import {
  applyFilters, clearFilters, downloadCsv, expectedRows, openAccount, openAccounts, openFilters, pdfLines, printPdf, referencesOn, rowsOn, showAll, shown,
  type ExpectedRow,
} from "./account-actions";
import {
  codeIn, expectBalances, expectHome, focusStop, memberNav, pathOf, PASSWORD, readInbox, ready, signOut, submitSignIn, visit, type FocusStop, type Person,
} from "./actions";
import { joinAs, requestReset, submitReset } from "./security-actions";
import { safeguardProblems, settle, Walkthrough } from "./support";

// Phase 2 browser walkthrough (PROJECT_SPEC.md, architecture.md §10):
// accounts, history, CSV, statements and the Phase 1B fix. Runs last on the
// database the 1A and 1B specs used. Robin and Maxine have a past, posted
// through the ledger right after the reset (tests/support/walkthrough-history.ts).

const S = {
  newMember: "A new sign-up lands on home with $1,000.00 checking and $2,000.00 savings",
  openingDeposits: 'Both opening deposits show in the history as "Opening deposit", and the balances match',
  accountPage: "Account page: available and current balance, masked number, and the hold note on the account with a hold",
  paging: "Page to the last row: every row once, with the right running balance",
  filters: "Each filter alone, two together, no results, clear; filters survive a reload and Back",
  badFilters: "Wrong filters: an error on the field, and a plain message for a broken address",
  hide: "Hide balances hides every amount on home, with the right label, and stores nothing",
  csv: "Export CSV: every row of the file matches the page, with and without filters",
  statements: "Statements: the list, every statement's totals add up, and each opens with the last one's closing balance",
  print: "The print layout as a PDF: every row, headings and the footer line on every page, no navigation, nothing cut off",
  states: "Loading, error and not-found states, and the error page, all with the footer line",
  otherMember: "A second member at the first one's account, statement and CSV addresses gets the not-found page and no data",
  signedOut: "Signed out, the same addresses go to sign-in and return afterwards; after signing out, Back shows nothing",
  signOutRace: "Signing out while the page still loads goes to plain sign-in",
  largest: "320 px wide with $99,999,999.99: no amount is cut off on any page",
  takeoverReset: "Takeover, reset: someone with the stolen password can't use an old or a new reset code after the member resets",
  takeoverOthers: 'Takeover, "sign out other devices": the same two ways back in are closed',
  keyboard: "Keyboard only: filters, history and statement, focus always visible",
} as const;

const NEW_PASSWORD = "quiet orchard compass 58";
const RESET_400 = { path: "/api/v1/auth/reset-password", status: 400 };
const CSV_HEADER = ["Date", "Description", "Type", "Reference", "Credit or debit", "Amount", "Balance"];

test("phase 2 walkthrough", async ({ browser }, info) => {
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  const person = (firstName: string): Person => ({ firstName, lastName: "Walkthrough", email: `${firstName.toLowerCase()}.${run}@example.com` });
  const { robin, max } = JSON.parse(process.env.WALKTHROUGH_HISTORY ?? "null") as WalkthroughHistory;
  let lastAddress = 10;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "2", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));

  const signIn = async (page: Page, who: Person & { password?: string }, password = who.password ?? PASSWORD) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, password)).status()).toBe(200);
    await expectHome(page, who);
  };
  const checking = expectedRows(robin, "checking", DEPOSITS.checking);
  const savings = expectedRows(robin, "savings", DEPOSITS.savings);

  // ── A new member ─────────────────────────────────────────────────────
  const frankie = person("Frankie");
  await w.group([], async () => {
    const page = await w.openTab(await w.openBrowser(nextAddress()));
    await w.step(S.newMember, async () => {
      await joinAs(page, frankie);
      await expectBalances(page, { checking: "$1,000.00", savings: "$2,000.00" });
      await expect(page.getByTestId("account-savings")).toContainText("Interest rate 2.00%");
      // Only what exists.
      await expect(memberNav(page).getByRole("link")).toHaveText(["Home", "Accounts", "Move money", "Security"]);
      await expect(page.getByText(/pay a bill|deposit a check|order a card/i)).toHaveCount(0);
      await w.design(page, "new member");
    });
    await w.step(S.openingDeposits, async () => {
      for (const [type, amount] of [["checking", "$1,000.00"], ["savings", "$2,000.00"]] as const) {
        await openAccount(page, type);
        await expect(page.getByTestId("available")).toHaveText(amount);
        await expect(page.getByTestId("current")).toHaveText(amount);
        await expect(page.getByTestId("hold-note")).toHaveCount(0);
        const rows = await rowsOn(page);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatch(new RegExp(`^\\w{3} \\d+, \\d{4} \\| Opening deposit \\| Credit \\| \\+\\${amount.replace(".", "\\.")} \\| \\${amount.replace(".", "\\.")}$`));
      }
      await page.getByRole("link", { name: "Statements" }).click();
      await expect(page.getByTestId("statements-empty")).toBeVisible();
      await w.design(page, "no statements yet");
    });
  });

  // ── A member with a past ─────────────────────────────────────────────
  const addresses: Record<"account" | "statement" | "csv", string> = { account: "", statement: "", csv: "" };
  await w.group([], async () => {
    const page = await w.openTab(await w.openBrowser(nextAddress()));

    await w.step(S.accountPage, async () => {
      await signIn(page, robin);
      await expect(page.getByTestId("account-savings").getByTestId("hold")).toContainText(`${formatCents(robin.savingsHoldCents)} on hold`);
      await w.design(page, "with history and a hold");
      await openAccounts(page);
      await w.design(page);
      await openAccount(page, "savings");
      const current = savings[0].balanceCents;
      await expect(page.getByTestId("available")).toHaveText(formatCents(current - robin.savingsHoldCents));
      await expect(page.getByTestId("current")).toHaveText(formatCents(current));
      await expect(page.getByTestId("hold")).toContainText(formatCents(robin.savingsHoldCents));
      await expect(page.getByTestId("hold-note")).toBeVisible();
      await expect(page.locator("main")).toContainText("Interest rate 2.00%");
      await expect(page.locator("main")).not.toContainText(/SC\d{10}/);
      await w.design(page, "with a hold");
      addresses.account = await openAccount(page, "checking");
      await expect(page.getByTestId("available")).toHaveText(formatCents(checking[0].balanceCents));
      await expect(page.getByTestId("current")).toHaveText(formatCents(checking[0].balanceCents));
      await expect(page.getByTestId("hold-note")).toHaveCount(0);
      await w.design(page);
    });

    await w.step(S.paging, async () => {
      await expect(page.getByTestId("transactions-shown")).toHaveText(`Showing 25 of ${checking.length} transactions`);
      expect(await rowsOn(page)).toEqual(shown(checking.slice(0, 25)));
      expect(await showAll(page)).toBe(Math.ceil(checking.length / 25) - 1);
      await expect(page.getByTestId("transactions-shown")).toHaveText(`Showing ${checking.length} of ${checking.length} transactions`);
      expect(await rowsOn(page)).toEqual(shown(checking));
      const references = await referencesOn(page);
      expect([references.length, new Set(references).size]).toEqual([checking.length, checking.length]);
      await w.design(page, "every row");
    });

    await w.step(S.filters, async () => {
      const expectRows = async (rows: ExpectedRow[]) => {
        if (!rows.length) return expect(page.getByTestId("transactions-empty")).toHaveText("No transactions match.");
        await expect(page.getByTestId("transactions-shown")).toContainText(` of ${rows.length} transaction`);
        await showAll(page);
        expect(await rowsOn(page)).toEqual(shown(rows));
      };
      const month = robin.transfers[20].date.slice(0, 7);
      const [from, to] = [`${month}-12`, `${month}-16`];
      const text = (id: string, value: string) => page.locator(`#filter-${id}`).fill(value);
      const choose = async (id: string, value: string) => void (await page.locator(`#filter-${id}`).selectOption(value));
      const alone: [() => Promise<void>, (row: ExpectedRow) => boolean][] = [
        [() => text("search", "groceries"), (row) => /groceries/i.test(row.memo)],
        [() => text("search", "(a.b*c)"), (row) => row.memo.includes("(a.b*c)")],
        [() => choose("type", "opening_deposit"), (row) => row.type === "opening_deposit"],
        [() => choose("direction", "debit"), (row) => !row.isCredit],
        [async () => { await text("from", from); await text("to", to); }, (row) => row.date >= from && row.date <= to],
        [async () => { await text("min", "20"); await text("max", "45.50"); }, (row) => row.cents >= 2000 && row.cents <= 4550],
      ];
      for (const [fill, keep] of alone) {
        await openFilters(page);
        await fill();
        await applyFilters(page);
        const rows = checking.filter(keep);
        expect(rows.length).toBeGreaterThan(0);
        await expectRows(rows);
        await clearFilters(page);
      }
      await expectRows(checking);

      // Two together, kept by a reload and by Back.
      await openFilters(page);
      await text("search", "rent");
      await choose("direction", "credit");
      await w.design(page, "filters open");
      await applyFilters(page);
      const both = checking.filter((row) => /rent/i.test(row.memo) && row.isCredit);
      expect(both.length).toBeGreaterThan(0);
      await expectRows(both);
      const address = pathOf(page);
      expect(address).toContain("?search=rent&direction=credit");
      await page.reload();
      await ready(page);
      expect(pathOf(page)).toBe(address);
      await expectRows(both);
      await openFilters(page);
      await expect(page.locator("#filter-search")).toHaveValue("rent");
      await expect(page.locator("#filter-direction")).toHaveValue("credit");
      await page.getByRole("link", { name: "Statements" }).click();
      await expect(page.getByTestId("statements")).toBeVisible();
      await page.goBack();
      await expect.poll(() => pathOf(page)).toBe(address);
      await expectRows(both);

      await openFilters(page);
      await text("search", "nothing is called this");
      await applyFilters(page);
      await expectRows([]);
      await w.design(page, "no transactions match");
      // Back to the filters before, in the list and in the form.
      await page.goBack();
      await expect.poll(() => pathOf(page)).toBe(address);
      await expectRows(both);
      await expect(page.locator("#filter-search")).toHaveValue("rent");
      await clearFilters(page);
      await expectRows(checking);
    });

    await w.step(
      S.badFilters,
      async () => {
        await openFilters(page);
        await page.locator("#filter-min").fill("12.345");
        await page.locator("#filter-from").fill("2026-05-02");
        await page.locator("#filter-to").fill("2026-05-01");
        const before = pathOf(page);
        await page.getByRole("button", { name: "Apply filters" }).click();
        await expect(page.locator("#filter-min-helper-text")).toHaveText("Enter an amount like 25 or 25.50");
        await expect(page.locator("#filter-to-helper-text")).toHaveText("The last date can't be before the first one");
        expect(pathOf(page)).toBe(before);
        await w.design(page, "filter errors");
        await visit(page, `${addresses.account}?direction=sideways`);
        await expect(page.getByTestId("load-error")).toBeVisible();
        await expect(page.locator('[data-testid="transaction"]')).toHaveCount(0);
        await w.design(page, "broken filter in the address");
        await clearFilters(page);
        await expect(page.getByTestId("transactions-shown")).toContainText(`of ${checking.length} transactions`);
      },
      { expect: [{ path: "/api/v1/accounts/[id]/transactions", status: 400 }] },
    );

    await w.step(S.hide, async () => {
      await memberNav(page).getByRole("link", { name: "Home" }).click();
      await expectHome(page, robin);
      await expect(page.getByTestId("transaction-list")).toBeVisible();
      const main = page.locator("main");
      expect(await main.locator("[data-amount]").count()).toBeGreaterThan(8);
      await page.getByRole("button", { name: "Hide balances" }).click();
      await expect(main.locator("[data-amount]")).toHaveCount(0);
      expect(await main.evaluate((el) => /\$|\d\.\d{2}(?!%)/.test(el.textContent ?? ""))).toBe(false);
      for (const id of ["available", "current"]) await expect(page.getByTestId("account-checking").getByTestId(id)).toHaveText("Balance hidden••••••");
      await w.design(page, "balances hidden");
      // Account data is never kept in browser storage.
      expect(await page.evaluate(() => Object.entries({ ...localStorage, ...sessionStorage }).filter(([, value]) => /••••|balance|\$/i.test(String(value))))).toEqual([]);
      await page.getByRole("button", { name: "Show balances" }).click();
      await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText(formatCents(checking[0].balanceCents));
    });

    await w.step(S.csv, async () => {
      await openAccount(page, "checking");
      const decimal = (cents: number) => formatCents(cents).replace("$", "").replace(/,/g, "").replace("−", "-");
      const compare = async (rows: ExpectedRow[]) => {
        await showAll(page);
        expect(await rowsOn(page)).toEqual(shown(rows));
        const references = await referencesOn(page);
        const { name, text } = await downloadCsv(page);
        const [header, ...cells] = parseCsv(text);
        expect(header).toEqual(CSV_HEADER);
        expect(cells).toEqual(
          rows.map((row, i) => [
            row.date,
            /^[=+\-@]/.test(row.memo) ? `'${row.memo}` : row.memo,
            row.type === "opening_deposit" ? "Opening deposit" : "Transfer",
            references[i],
            row.isCredit ? "Credit" : "Debit",
            decimal(row.isCredit ? row.cents : -row.cents),
            decimal(row.balanceCents),
          ]),
        );
        return name;
      };
      expect(await compare(checking)).toMatch(new RegExp(`^account-xxxx\\d{4}_${robin.openedOn}_to_\\d{4}-\\d{2}-\\d{2}\\.csv$`));
      await openFilters(page);
      await page.locator("#filter-direction").selectOption("debit");
      await applyFilters(page);
      await compare(checking.filter((row) => !row.isCredit));
      addresses.csv = `/api/v1${addresses.account}/transactions/export?direction=debit`;
      // The page is still there.
      expect(pathOf(page)).toBe(`${addresses.account}?direction=debit`);
      await clearFilters(page);
    });

    const periods = [...new Set(checking.map((row) => row.date.slice(0, 7)))].sort();
    await w.step(S.statements, async () => {
      await page.getByRole("link", { name: "Statements" }).click();
      const links = page.getByTestId("statements").getByRole("link");
      await expect(links).toHaveCount(5);
      const names = await links.allInnerTexts();
      expect(periods).toHaveLength(4);
      expect(periods.every((period) => names.includes(formatMonth(period)))).toBe(true);
      await w.design(page);
      let closing: string | null = null;
      for (const name of [...names].reverse()) {
        await page.getByTestId("statements").getByRole("link", { name }).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Statement for ${name}`);
        await settle(page);
        const period = new URL(page.url()).pathname.slice(-7);
        expect(formatMonth(period)).toBe(name);
        const rows = checking.filter((row) => row.date.startsWith(period)).reverse();
        const totals = await page.getByTestId("statement-totals").locator("[data-amount]").allInnerTexts();
        const sum = (isCredit: boolean) => rows.filter((row) => row.isCredit === isCredit).reduce((total, row) => total + row.cents, 0);
        const opening = checking.find((row) => row.date < period)?.balanceCents ?? 0;
        expect(totals).toEqual([opening, sum(true), sum(false), opening + sum(true) - sum(false)].map((cents) => formatCents(cents)));
        if (closing !== null) expect(totals[0]).toBe(closing);
        closing = totals[3];
        if (rows.length) expect(await rowsOn(page)).toEqual(shown(rows));
        else await expect(page.getByTestId("statement-no-activity")).toBeVisible();
        await w.design(page, rows.length ? (rows.length > 30 ? "many rows" : "default") : "no activity");
        await page.getByRole("link", { name: "All statements" }).click();
        await expect(page.getByTestId("statements")).toBeVisible();
      }
      expect(closing).toBe(formatCents(checking[0].balanceCents));
    });

    await w.step(S.print, async () => {
      const busiest = periods.map((period) => ({ period, rows: checking.filter((row) => row.date.startsWith(period)).reverse() })).sort((a, b) => b.rows.length - a.rows.length)[0];
      addresses.statement = `${addresses.account}/statements/${busiest.period}`;
      await visit(page, addresses.statement);
      await expect(page.getByTestId("statement")).toBeVisible();
      // The button opens the browser's print dialog.
      await page.evaluate(() => {
        (window as unknown as { printed: number }).printed = 0;
        window.print = () => void (window as unknown as { printed: number }).printed++;
      });
      await page.getByRole("button", { name: "Print or save as PDF" }).click();
      expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

      await page.emulateMedia({ media: "print" });
      expect(await safeguardProblems(page)).toEqual([]);
      await expect(page.locator("[data-member-nav]")).toBeHidden();
      await expect(page.locator("footer")).toBeHidden();
      await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
      await page.emulateMedia({ media: null });

      const sheets = await printPdf(page, `${info.project.name}-statement.pdf`);
      expect(sheets.length).toBeGreaterThan(1);
      const lines = sheets.map(pdfLines);
      const all = lines.flat().map((line) => line.text);
      expect(all.join("\n")).toContain(`Statement for ${formatMonth(busiest.period)}`);
      // Every row once, whole, on one line and in order.
      const printedRows = all.filter((line) => /[+−]\$/.test(line));
      expect(printedRows).toEqual(
        busiest.rows.map((row) => `${formatDate(row.date)} ${row.memo} ${row.type === "opening_deposit" ? "Opening deposit" : "Transfer"} ${formatCents(row.isCredit ? row.cents : -row.cents, { sign: "always" })} ${formatCents(row.balanceCents)}`),
      );
      for (const [index, sheet] of sheets.entries()) {
        const notice = lines[index].filter((line) => line.text === siteNotice);
        expect(notice, `footer line on printed page ${index + 1}`).toHaveLength(1);
        if (lines[index].some((line) => /[+−]\$/.test(line.text))) expect(lines[index].filter((line) => line.text === "Date Description Type Amount Balance")).toHaveLength(1);
        // Nothing reaches out of the paper or into the footer line.
        for (const item of sheet.items) {
          expect(item.x >= 0 && item.x + item.width <= sheet.width && item.y >= 0 && item.y + item.height <= sheet.height, `"${item.text}" on page ${index + 1}`).toBe(true);
          if (!siteNotice.includes(item.text.trim())) expect(item.y, `"${item.text}" and the footer line on page ${index + 1}`).toBeGreaterThan(notice[0].y + 9);
        }
      }
      for (const word of ["Sign out", "Security", "Print or save as PDF", "All statements", "Built with"]) expect(all.join("\n")).not.toContain(word);
      // A month with nothing in it prints too.
      const empty = `${addresses.account}/statements/${new Date(`${busiest.period}-15T00:00:00Z`).getUTCMonth() === 11 ? `${Number(busiest.period.slice(0, 4)) + 1}-01` : `${busiest.period.slice(0, 5)}${String(Number(busiest.period.slice(5)) + 1).padStart(2, "0")}`}`;
      await visit(page, empty);
      await expect(page.getByTestId("statement-no-activity")).toBeVisible();
      const [sheet, ...more] = await printPdf(page, `${info.project.name}-statement-empty.pdf`);
      expect(more).toHaveLength(0);
      const text = pdfLines(sheet).map((line) => line.text);
      expect(text).toContain("No transactions this month.");
      expect(text.at(-1)).toBe(siteNotice);
    });

    await w.step(
      S.states,
      async () => {
        const list = /\/api\/v1\/accounts$/;
        const history = /\/api\/v1\/accounts\/[^/]+\/transactions(\?|$)/;
        await w.designWhileLoading(page, "/accounts", "/api/v1/accounts", "Loading your accounts");
        await w.designWhileLoading(page, addresses.account, `/api/v1${addresses.account}`, "Loading your accounts");
        await w.designWhileLoading(page, `${addresses.account}/statements`, `/api/v1${addresses.account}/statements`, "Loading statements");
        await w.designWhileLoading(page, addresses.statement, `/api/v1${addresses.statement}`, "Loading the statement");
        // Broken, then working again after "Try again".
        const busy = { status: 503, contentType: "application/json", body: JSON.stringify({ message: "error", description: "We're having trouble connecting right now. Please try again in a moment.", data: null }) };
        for (const [address, api, done] of [
          ["/dashboard", list, "accounts"],
          ["/accounts", list, "accounts"],
          [addresses.account, history, "transactions-shown"],
          [`${addresses.account}/statements`, /\/statements$/, "statements"],
          [addresses.statement, /\/api\/v1\/.*\/statements\/[^/]+$/, "statement"],
        ] as const) {
          await page.route(api, (route) => (route.request().resourceType() === "document" ? route.continue() : route.fulfill(busy)));
          await visit(page, address);
          await expect(page.getByTestId("load-error")).toContainText("We're having trouble connecting right now.");
          await w.design(page, "can't be loaded");
          await page.unroute(api);
          await page.getByTestId("load-error").getByRole("button", { name: "Try again" }).click();
          await expect(page.getByTestId(done)).toBeVisible();
          await expect(page.getByTestId("load-error")).toHaveCount(0);
        }
        // A member who joined before there were accounts.
        await page.route(list, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: "success", description: "", data: { accounts: [] } }) }));
        await visit(page, "/dashboard");
        await expect(page.getByTestId("accounts-empty")).toBeVisible();
        await w.design(page, "no accounts yet");
        await page.unroute(list);
        // Not found: no such account, month or page.
        for (const address of [`/accounts/${"a".repeat(20)}`, `${addresses.account}/statements/2020-01`, `/accounts/${"a".repeat(20)}/statements`, "/accounts/a/b/c/d"]) {
          await visit(page, address);
          await expect(page.getByTestId("not-found")).toBeVisible();
          await w.design(page, "not found");
        }
        // An answer the page can't draw: the error page, then a way out.
        await page.route(list, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: "success", description: "", data: { accounts: [{ id: 1, type: "checking", balanceCents: "lots", availableCents: "lots" }] } }) }));
        await visit(page, "/accounts");
        await expect(page.getByTestId("page-error")).toBeVisible();
        await w.design(page, "error page");
        await page.unroute(list);
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(page.getByTestId("accounts")).toBeVisible();
      },
      {
        expect: ["/accounts", "/accounts/[id]", "/accounts/[id]/transactions", "/accounts/[id]/statements", "/accounts/[id]/statements/[period]"].flatMap((path) => [503, 404].map((status) => ({ path: `/api/v1${path}`, status }))).concat([{ path: "/accounts/[id]/b/c/d", status: 404 }]),
        expectConsole: /RangeError: format(Cents|Rate) expects/,
      },
    );

    await w.step(S.signOutRace, async () => {
      await visit(page, "/dashboard");
      let release = () => undefined as void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const late = /\/api\/v1\/accounts\/[^/]+\/transactions/;
      await page.route(late, async (route) => {
        await held;
        await route.continue().catch(() => undefined);
      });
      await page.goto("/dashboard");
      await expect(page.getByLabel("Loading recent transactions")).toBeVisible();
      const signedOut = page.waitForResponse((response) => response.url().endsWith("/api/v1/auth/sign-out"));
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await signedOut;
      release();
      await expect(page).toHaveURL(/\/sign-in/);
      await ready(page);
      expect(pathOf(page)).toBe("/sign-in");
      await page.unroute(late);
    });

    await w.step(S.signedOut, async () => {
      const back = { account: `${addresses.account}?direction=debit`, statement: addresses.statement, csv: addresses.csv };
      for (const [kind, address] of Object.entries(back)) {
        await visit(page, address);
        // A download can't be shown after sign-in: its account page is, with
        // the same filters.
        const expected = kind === "csv" ? back.account : address;
        await expect(page).toHaveURL(new RegExp(`/sign-in\\?redirectTo=${encodeURIComponent(expected).replace(/[.*+?^$()|[\]\\]/g, "\\$&")}$`));
        await submitSignIn(page, robin.email, robin.password);
        await expect.poll(() => pathOf(page)).toBe(expected);
        await expect(page.getByTestId(kind === "statement" ? "statement" : "transactions-shown")).toBeVisible();
        await settle(page);
        // Through the app first, so there are pages to go back to.
        await openAccounts(page);
        await memberNav(page).getByRole("link", { name: "Home" }).click();
        await expectHome(page, robin);
        await signOut(page);
        for (let i = 0; i < 2; i++) {
          await page.goBack();
          await expect(page).toHaveURL(/\/sign-in/);
          await ready(page);
          const seen = await page.locator("body").innerText();
          expect([robin.firstName, "••••", "$", "Opening deposit"].filter((text) => seen.includes(text))).toEqual([]);
        }
      }
    });
  });

  // ── Another member ───────────────────────────────────────────────────
  await w.group([S.newMember, S.print, S.csv], async () => {
    const page = await w.openTab(await w.openBrowser(nextAddress()));
    await w.step(
      S.otherMember,
      async () => {
        await signIn(page, frankie);
        for (const address of [addresses.account, `${addresses.account}/statements`, addresses.statement, addresses.csv]) {
          const answers: string[] = [];
          const read = (response: { url(): string; text(): Promise<string> }) => {
            if (response.url().includes("/api/v1/accounts/")) void response.text().then((text) => answers.push(text), () => undefined);
          };
          page.on("response", read);
          await visit(page, address);
          await expect(page.getByTestId("not-found")).toBeVisible();
          await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
          page.off("response", read);
          const seen = `${answers.join("\n")}\n${await page.locator("body").innerText()}`;
          expect([robin.firstName, robin.lastName === frankie.lastName ? robin.email : robin.lastName, "$", "••••", "Opening deposit"].filter((text) => seen.includes(text))).toEqual([]);
        }
        // Frankie's own accounts are still fine.
        await openAccount(page, "checking");
      },
      { expect: ["/accounts/[id]", "/accounts/[id]/statements", "/accounts/[id]/statements/[period]", "/accounts/[id]/transactions"].map((path) => ({ path: `/api/v1${path}`, status: 404 })) },
    );
  });

  // ── The largest amounts on the narrowest phone ───────────────────────
  await w.group([], async () => {
    const page = await w.openTab(await w.openBrowser(nextAddress()));
    await w.step(S.largest, async () => {
      await page.setViewportSize({ width: 320, height: 640 });
      const state = "320 px, largest amounts";
      await signIn(page, max);
      await expectBalances(page, { checking: "$99,999,999.99", savings: "$99,999,999.99" });
      await w.design(page, state);
      await openAccounts(page);
      await w.design(page, state);
      await openAccount(page, "savings");
      expect(await rowsOn(page)).toEqual([`${formatDate(max.openedOn)} | Opening deposit | Credit | +$99,999,999.99 | $99,999,999.99`]);
      await openFilters(page);
      await w.design(page, state);
      await page.getByRole("link", { name: "Statements" }).click();
      await expect(page.getByTestId("statements")).toBeVisible();
      await w.design(page, state);
      await page.getByTestId("statements").getByRole("link").click();
      await expect(page.getByTestId("statement-totals")).toContainText("$99,999,999.99");
      await w.design(page, state);
      const [sheet] = await printPdf(page, `${info.project.name}-statement-largest.pdf`);
      expect(pdfLines(sheet).map((line) => line.text)).toContain(`${formatDate(max.openedOn)} Opening deposit Opening deposit +$99,999,999.99 $99,999,999.99`);
    });
  });

  // ── Keyboard only ────────────────────────────────────────────────────
  await w.group([S.print], async () => {
    const page = await w.openTab(await w.openBrowser(nextAddress()));
    await w.step(S.keyboard, async () => {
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
      await signIn(page, robin);
      await tabTo('a "Accounts"');
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("accounts")).toBeVisible();
      await tabTo(/^a "Checking/);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("transactions-shown")).toBeVisible();
      await tabTo(/^button "Filters/);
      await page.keyboard.press("Enter");
      await tabTo("filter-search");
      await page.keyboard.type("rent");
      await tabTo("filter-direction");
      await page.keyboard.type("Credit");
      await expect(page.locator("#filter-direction")).toHaveValue("credit");
      await tabTo("filter-from");
      await tabTo("filter-min");
      await page.keyboard.type("1");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\?search=rent&direction=credit&minCents=100$/);
      await settle(page);
      const rows = checking.filter((row) => /rent/i.test(row.memo) && row.isCredit);
      expect(await rowsOn(page)).toEqual(shown(rows));
      // Focus stays in the form after Enter; "Clear filters" is above it.
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press("Shift+Tab");
        const stop = await focusStop(page);
        if (stop) stops.push(stop);
        if (stop?.what === 'button "Clear filters"') break;
      }
      expect(stops.at(-1)?.what).toBe('button "Clear filters"');
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/accounts\/[a-z2-9]{20}$/);
      await expect(page.getByTestId("transactions-shown")).toHaveText(`Showing 25 of ${checking.length} transactions`);
      await tabTo('a "Export CSV"');
      await tabTo('button "Show more"');
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("transactions-shown")).toHaveText(`Showing 50 of ${checking.length} transactions`);
      await settle(page);
      await page.keyboard.press("Control+Home");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await tabTo('a "Statements"');
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("statements")).toBeVisible();
      await tabTo(/^a "[A-Z][a-z]+ \d{4}"$/);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("statement")).toBeVisible();
      await tabTo('button "Print or save as PDF"');
      expect(stops.filter((stop) => stop.problem).map((stop) => `${stop.what}: ${stop.problem}`)).toEqual([]);
    });
  });

  // ── Phase 1B fix: no way back in (D26) ───────────────────────────────
  await w.group([], async () => {
    const taylor = person("Taylor");
    const member = await w.openTab(await w.openBrowser(nextAddress()));
    const thief = await w.openTab(await w.openBrowser(nextAddress()));
    let lastCodeAt = 0;
    // A new code goes out once a minute at most: waited for, so "nothing
    // arrived" can only mean this browser may not see it.
    const askForCode = async (page: Page) => {
      await page.waitForTimeout(Math.max(0, lastCodeAt + 61_000 - Date.now()));
      await visit(page, "/forgot-password");
      lastCodeAt = Date.now();
      await requestReset(page, taylor.email);
      await settle(page);
    };
    const resetCodes = async (page: Page) => {
      await visit(page, "/inbox");
      await expect(page.locator("main [aria-busy=false]")).toBeVisible();
      return (await page.getByTestId("demo-inbox-text").allInnerTexts()).filter((text) => /code is \d{6}/.test(text) && /password/i.test(text)).map(codeIn);
    };
    const refused = async (page: Page, code: string) => {
      await visit(page, "/reset-password");
      if (await page.getByLabel("Email").isVisible()) await page.getByLabel("Email").fill(taylor.email);
      expect((await submitReset(page, code, "stolen account password 1")).status()).toBe(400);
      await expect(page.getByTestId("reset-error")).toBeVisible();
    };

    await w.step(
      S.takeoverReset,
      async () => {
        await joinAs(member, taylor);
        // The thief knows the password, so this browser becomes a known one,
        // and a reset code does arrive in it (the limit that remains, D26).
        await signIn(thief, taylor);
        await askForCode(thief);
        const [waiting] = await resetCodes(thief);
        expect(waiting).toMatch(/^\d{6}$/);

        await askForCode(member);
        await visit(member, "/inbox");
        const code = codeIn((await readInbox(member))[0]);
        await member.getByRole("link", { name: "Back to password reset" }).click();
        expect((await submitReset(member, code, NEW_PASSWORD)).status()).toBe(200);

        await refused(thief, waiting);
        const before = await resetCodes(thief);
        await askForCode(thief);
        const after = await resetCodes(thief);
        // A code went out, to the member's browser only.
        expect((await resetCodes(member)).length).toBeGreaterThan(0);
        expect(after.length).toBeLessThanOrEqual(before.length);
        expect(after.filter((seen) => !before.includes(seen))).toEqual([]);
        for (const seen of after) await refused(thief, seen);
        await visit(thief, "/sign-in");
        expect((await submitSignIn(thief, taylor.email, PASSWORD)).status()).toBe(401);
        await signIn(member, taylor, NEW_PASSWORD);
      },
      { expect: [RESET_400, { path: "/api/v1/auth/sign-in", status: 401 }, { path: "/api/v1/auth/refresh", status: 401 }, ...["/members/me", "/accounts"].map((path) => ({ path: `/api/v1${path}`, status: 401 }))] },
    );

    await w.step(
      S.takeoverOthers,
      async () => {
        // The new password leaks too.
        await signIn(thief, taylor, NEW_PASSWORD);
        await askForCode(thief);
        const waiting = (await resetCodes(thief))[0];
        expect(waiting).toMatch(/^\d{6}$/);
        await visit(member, "/security");
        await expect(member.getByTestId("alerts-list")).toContainText("New sign-in from");
        await member.getByRole("button", { name: "Sign out and forget other browsers" }).click();
        await expect(member.getByTestId("sessions-notice")).toBeVisible();

        await refused(thief, waiting);
        const before = await resetCodes(thief);
        await askForCode(thief);
        expect((await resetCodes(thief)).filter((seen) => !before.includes(seen))).toEqual([]);
        // Signed out there, and the member's password still works here.
        await visit(thief, "/dashboard");
        await expect(thief).toHaveURL(/\/sign-in/);
        await visit(member, "/dashboard");
        await expectHome(member, taylor);
      },
      { expect: [RESET_400, { path: "/api/v1/auth/refresh", status: 401 }, ...["/members/me", "/accounts"].map((path) => ({ path: `/api/v1${path}`, status: 401 }))] },
    );
  });

  w.finish();
});
