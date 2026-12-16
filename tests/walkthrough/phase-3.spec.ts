import { expect, test, type Page } from "@playwright/test";
import { formatMoment } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { parseCsv } from "../support/csv";
import type { WalkthroughHistory } from "../support/walkthrough-history";
import { applyFilters, clearFilters, downloadCsv, openAccount, openAccounts, openFilters, rowsOn } from "./account-actions";
import {
  expectBalances, expectHome, fillSignUp, focusStop, memberNav, PASSWORD, pathOf, ready, requestsDuring, signOut, submitSignIn, submitSignUp, visit, type FocusStop, type Person,
} from "./actions";
import { codeSentTo, expectCodeNowhere } from "./mailbox";
import { joinAs, requestReset } from "./security-actions";
import { settle, Walkthrough } from "./support";
import {
  errorAt, expectAvailable, expectDone, expectTitle, fillDetails, isMarked, listen, markPage, MONEY_POST, openMoveMoney, pressReview, review, send, SENT, setHold, summary, TITLES, transfer, watchHeadings,
} from "./transfer-actions";

// Phase 3 browser walkthrough (PROJECT_SPEC.md, architecture.md §10):
// transfers between own accounts and to another member, limits, holds,
// overdraft protection and the Phase 1B follow-up. Runs last on the database
// the earlier specs used. Jordan, Riley, Casey and Morgan were created right
// after the reset (tests/support/walkthrough-history.ts).

const S = {
  ownTransfer: "Checking to savings: details, review, done; both balances and both histories right without a reload",
  ownBack: "Savings back to checking",
  formErrors: "Form errors: empty, zero, more than two decimals, same account, over the limit; nothing is sent",
  hold: "More than is available with a hold: refused with the available amount; after the release it goes through",
  byEmail: "To another member by email: masked name, review, done; the other member sees the money, \"From\" and the note",
  byNumber: "To another member by Member number",
  notFound: "Unknown email, unverified member and malformed number look the same; own email gets its own message",
  firstLimit: "Someone new: $500.00 in all for 24 hours, also after $0.01 first; the message names what is left and when it ends; a larger one to someone known",
  dailyLimit: "The daily limit: the message names what is left, and nothing moves",
  doubleClick: "Double click on submit: one transfer",
  lostAnswer: "The connection drops after the server got the transfer: not known, then Try again shows the true result, moved once",
  expiredToken: "The access token expires on the review step: submit still works, once",
  backAndReload: "Back, reload, and Back from the done page never send again",
  overdraft: "Overdraft protection: off refused, on takes the missing amount from savings, both histories show it, off again",
  overdraftShort: "Overdraft protection with too little in savings: nothing moves",
  texts: "Filters, search and CSV show the new types and each side's own text",
  privacy: "Neither member's pages or API answers hold the other's email, Member number, account or balance",
  signedOut: "Signed out, the Move money address goes to sign-in and returns afterwards; nothing shows after sign-out",
  forgotten: "Phase 1B follow-up: a stolen-password browser that had signed out is forgotten",
  keyboard: "Keyboard only: both kinds of transfer and the overdraft switch, focus always visible",
  narrow: "320 px wide with the largest amounts: nothing is cut off in the whole flow",
  states: "Move money while loading, when accounts can't be loaded, with no accounts, and a server error on submit",
} as const;

const api = (path: string, status: number | string) => ({ path: `/api/v1${path}`, status });

test("phase 3 walkthrough", async ({ browser }, info) => {
  const viewport = info.project.use.viewport!;
  const run = `${info.project.name}.${Date.now()}`;
  const person = (firstName: string): Person => ({ firstName, lastName: "Walkthrough", email: `${firstName.toLowerCase()}.${run}@example.com` });
  const { jordan, riley, casey, morgan, max, avery, paidBefore } = JSON.parse(process.env.WALKTHROUGH_HISTORY ?? "null") as WalkthroughHistory;
  let lastAddress = 10;
  const nextAddress = () => `198.51.100.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "3", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));

  const signIn = async (page: Page, who: Person & { password?: string }, password = who.password ?? PASSWORD) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
  };
  // Worked out here, not read from the app: the date in New York.
  const today = () => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" }).format(new Date());
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));
  const row = (text: string, isCredit: boolean, cents: number, balanceCents: number) =>
    [today(), text, isCredit ? "Credit" : "Debit", formatCents(isCredit ? cents : -cents, { sign: "always" }), formatCents(balanceCents)].join(" | ");
  const masked = async (page: Page, type: "checking" | "savings") => /••••\d{4}/.exec(await page.getByTestId(`account-${type}`).getByRole("link").innerText())![0];
  const sendsDuring = (page: Page, body: () => Promise<void>) => requestsDuring(page, MONEY_POST, body);

  // What Jordan should have, kept by hand.
  const has = { checking: jordan.deposits!.checking - paidBefore.amountCents, savings: jordan.deposits!.savings };
  const rileyHas = { checking: riley.deposits!.checking, savings: riley.deposits!.savings };
  const NOTE = "Lunch <b>& thanks</b> https://example.com";
  let sentToday = 0;

  await w.group([], async () => {
    const page = await newTab();
    const heardByJordan = listen(page);
    const other = await newTab();
    const heardByRiley = listen(other);
    const numbers = { checking: "", savings: "" };

    // ── Own accounts ───────────────────────────────────────────────────
    await w.step(S.ownTransfer, async () => {
      await signIn(page, jordan);
      numbers.checking = await masked(page, "checking");
      numbers.savings = await masked(page, "savings");
      await markPage(page);
      const button = page.locator("main").getByRole("link", { name: "Move money" });
      await expect(button).toHaveCount(1);
      await w.design(page, "with the Move money button");
      await button.click();
      await expectTitle(page, "Move money");
      await expect(page.locator("[data-fab], .MuiFab-root")).toHaveCount(0);
      await w.design(page, "choose");
      await page.getByRole("button", { name: TITLES.internal }).click();
      await expectTitle(page, TITLES.internal);
      await expect(page.getByTestId("from-available")).toContainText(formatCents(has.checking));
      await w.design(page, "own details");
      await review(page, { from: "Checking", to: "Savings", amount: "250.25" });
      expect(await summary(page)).toEqual({ From: `Checking ${numbers.checking}`, To: `Savings ${numbers.savings}`, Amount: "$250.25", Date: today() });
      expect(new URL(page.url()).search).toBe("?kind=internal&step=review");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await w.design(page, "own review");
      const reference = await send(page, "internal");
      expect(await summary(page)).toMatchObject({ Amount: "$250.25", Reference: reference });
      await w.design(page, "own done");
      has.checking -= 250_25;
      has.savings += 250_25;
      await page.getByRole("link", { name: "View account" }).click();
      await expect(page.getByTestId("available")).toHaveText(formatCents(has.checking));
      await expect(page.getByTestId("transactions-shown")).toBeVisible();
      expect((await rowsOn(page))[0]).toBe(row(`To savings ${numbers.savings}`, false, 250_25, has.checking));
      await w.design(page, "after a transfer, overdraft protection off");
      await openAccount(page, "savings");
      await expect(page.getByTestId("available")).toHaveText(formatCents(has.savings));
      expect((await rowsOn(page))[0]).toBe(row(`From checking ${numbers.checking}`, true, 250_25, has.savings));
      await expect(page.getByRole("switch")).toHaveCount(0);
      await expectAvailable(page, has);
      await expect(page.getByTestId("transaction-list")).toContainText(`To savings ${numbers.savings}`);
      expect(await isMarked(page)).toBe(true);
    });

    await w.step(S.ownBack, async () => {
      await openAccounts(page);
      await w.design(page, "with the Move money button");
      await page.locator("main").getByRole("link", { name: "Move money" }).click();
      await page.getByRole("button", { name: TITLES.internal }).click();
      await review(page, { from: "Savings", to: "Checking", amount: "$1,000" });
      await send(page, "internal");
      has.checking += 1_000_00;
      has.savings -= 1_000_00;
      await openAccounts(page);
      await expectBalances(page, { checking: formatCents(has.checking), savings: formatCents(has.savings) });
      await openAccount(page, "checking");
      expect((await rowsOn(page))[0]).toBe(row(`From savings ${numbers.savings}`, true, 1_000_00, has.checking));
      expect(await isMarked(page)).toBe(true);
    });

    await w.step(S.formErrors, async () => {
      const sent = await requestsDuring(page, /\/api\/v1\/transfers\//, async () => {
        await openMoveMoney(page, "internal");
        for (const amount of ["", "0", "0.00", "1.234", "-5", "ten"]) {
          await fillDetails(page, { amount });
          await pressReview(page);
          await expect(errorAt(page, "amount")).toHaveText("Enter an amount above $0.00, like 25 or 25.50");
          await expect(page.locator("#transfer-amount")).toBeFocused();
        }
        await fillDetails(page, { from: "Savings", to: "Savings", amount: "25000.01" });
        await pressReview(page);
        await expect(errorAt(page, "toId")).toHaveText("Choose two different accounts.");
        await expect(errorAt(page, "amount")).toHaveText("You can move up to $25,000.00 between your accounts at a time.");
        await w.design(page, "own details with errors");
        await openMoveMoney(page, "p2p");
        await w.design(page, "member details");
        await fillDetails(page, { recipient: " ", amount: "2500.01" });
        await pressReview(page);
        await expect(errorAt(page, "recipient")).toHaveText("Enter an email or a Member number");
        await expect(errorAt(page, "amount")).toHaveText("You can send up to $2,500.00 to another member at a time.");
        await w.design(page, "member details with errors");
      });
      expect(sent).toEqual([]);
      await expectAvailable(page, has);
    });

    await w.step(
      S.hold,
      async () => {
        const free = 40_00;
        const refusal = `You have ${formatCents(free)} available in this account. Nothing moved.`;
        const hold = () => setHold(jordan.email, "checking", has.checking - free);
        hold();
        await openMoveMoney(page, "internal");
        await fillDetails(page, { from: "Checking", to: "Savings", amount: "40.01" });
        await pressReview(page);
        await expect(errorAt(page, "amount")).toHaveText(refusal);
        await expect(page.getByTestId("from-available")).toContainText("$40.00");
        // Released, reviewed, and held again: the server says no.
        setHold(jordan.email, "checking");
        await pressReview(page);
        await expectTitle(page, "Review your transfer");
        hold();
        await page.getByTestId("transfer-send").click();
        await expectTitle(page, TITLES.internal);
        await expect(errorAt(page, "amount")).toHaveText(refusal);
        await expect(page.locator("#transfer-amount")).toHaveValue("40.01");
        await w.design(page, "refused by the server");
        setHold(jordan.email, "checking");
        await pressReview(page);
        await expectTitle(page, "Review your transfer");
        await send(page, "internal");
        has.checking -= 40_01;
        has.savings += 40_01;
        await expectAvailable(page, has);
      },
      { expect: [api("/transfers/internal", 422)] },
    );

    // ── To another member ──────────────────────────────────────────────
    let rileyNumber = "";
    await w.step(S.byEmail, async () => {
      await signIn(other, riley);
      rileyNumber = await other.getByTestId("member-number").innerText();
      await markPage(other);
      await openMoveMoney(page, "p2p");
      await review(page, { from: "Checking", recipient: riley.email, amount: "120.50", note: NOTE });
      expect(await summary(page)).toEqual({ From: `Checking ${numbers.checking}`, To: "Riley W.", Amount: "$120.50", Note: NOTE, Date: today() });
      await expect(page.getByText("This is your first transfer to this member.")).toBeVisible();
      await w.design(page, "member review");
      await send(page, "p2p");
      expect(await summary(page)).toMatchObject({ To: "Riley W.", Note: NOTE });
      await w.design(page, "member done");
      has.checking -= 120_50;
      rileyHas.checking += 120_50;
      sentToday += 120_50;
      await expectAvailable(page, has);
      await openAccount(page, "checking");
      expect((await rowsOn(page))[0]).toBe(row(`To Riley W. · ${NOTE}`, false, 120_50, has.checking));
      await openAccount(other, "checking");
      expect((await rowsOn(other))[0]).toBe(row(`From Jordan W. · ${NOTE}`, true, 120_50, rileyHas.checking));
      await expectAvailable(other, rileyHas);
      for (const tab of [page, other]) await expect(tab.locator('a[href*="example.com"], main b')).toHaveCount(0);
      expect(await isMarked(other)).toBe(true);
    });

    await w.step(S.byNumber, async () => {
      await openMoveMoney(page, "p2p");
      await review(page, { from: "Savings", recipient: ` ${rileyNumber.toLowerCase()} `, amount: "35" });
      expect((await summary(page)).To).toBe("Riley W.");
      await expect(page.getByText("This is your first transfer to this member.")).toHaveCount(0);
      await send(page, "p2p");
      has.savings -= 35_00;
      rileyHas.checking += 35_00;
      sentToday += 35_00;
      await expectAvailable(page, has);
      await openAccount(other, "checking");
      expect((await rowsOn(other))[0]).toBe(row("From Jordan W.", true, 35_00, rileyHas.checking));
    });

    await w.step(
      S.notFound,
      async () => {
        const pat = person("Pat");
        const applying = await newTab();
        await visit(applying, "/sign-up");
        await fillSignUp(applying, pat);
        await submitSignUp(applying, pat);
        await openMoveMoney(page, "p2p");
        const ask = async (recipient: string) => {
          await fillDetails(page, { recipient, amount: "5" });
          const [answer] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/v1/transfers/recipient")), pressReview(page)]);
          await settle(page);
          return { status: answer.status(), body: await answer.text(), page: await page.locator("main").innerText(), error: await errorAt(page, "recipient").innerText() };
        };
        const unknown = await ask(`nobody.${run}@example.com`);
        expect([unknown.status, unknown.error]).toEqual([404, "We couldn't find a member who can receive money with that email or Member number."]);
        await w.design(page, "member not found");
        expect(await ask(pat.email)).toEqual(unknown);
        expect(await ask("12")).toEqual(unknown);
        const own = await ask(jordan.email);
        expect([own.status, own.error]).toEqual([400, "That's you. To move money between your own accounts, choose “Between my accounts”."]);
      },
      { expect: [api("/transfers/recipient", 404), api("/transfers/recipient", 400)] },
    );

    await w.step(S.firstLimit, async () => {
      await openMoveMoney(page, "p2p");
      const rule = "In the first 24 hours after your first transfer to someone, you can send them up to $500.00 in all.";
      const refused = async (amount: string, message: string | RegExp) =>
        expect(
          await sendsDuring(page, async () => {
            await fillDetails(page, { from: "Checking", recipient: casey.email, amount });
            await pressReview(page);
            await expect(errorAt(page, "amount")).toHaveText(message);
          }),
        ).toEqual([]);
      await refused("500.01", `${rule} You can send them $500.00 now.`);
      await review(page, { amount: "0.01" });
      await send(page, "p2p");
      const now = Date.now();
      await openMoveMoney(page, "p2p");
      await refused("500.00", /You can send them \$499\.99 now\. This limit ends on .* ET\.$/);
      // A day after the transfer, which was less than five minutes ago.
      const ends = Array.from({ length: 6 }, (_, i) => formatMoment(new Date(now + 24 * 3600_000 - (i - 1) * 60_000).toISOString()));
      const shown = await errorAt(page, "amount").innerText();
      expect(ends.some((end) => shown === `${rule} You can send them $499.99 now. This limit ends on ${end}.`)).toBe(true);
      await w.design(page, "over the limit for someone new");
      await review(page, { amount: "499.99" });
      await send(page, "p2p");
      await openMoveMoney(page, "p2p");
      await refused("2,500", /You can send them \$0\.00 now\./);
      await transfer(page, "p2p", { from: "Checking", recipient: avery.email, amount: "1,500" });
      has.checking -= 2_000_00;
      sentToday += 2_000_00;
      await expectAvailable(page, has);
    });

    await w.step(S.dailyLimit, async () => {
      await transfer(page, "p2p", { from: "Savings", recipient: avery.email, amount: "2500" });
      has.savings -= 2_500_00;
      sentToday += 2_500_00;
      const left = 5_000_00 - sentToday;
      const sent = await sendsDuring(page, async () => {
        await openMoveMoney(page, "p2p");
        await fillDetails(page, { from: "Savings", recipient: avery.email, amount: formatCents(left + 1) });
        await pressReview(page);
        await expect(errorAt(page, "amount")).toHaveText(`You can send up to $5,000.00 a day to other members. You have ${formatCents(left)} left to send today.`);
        await w.design(page, "over the daily limit");
      });
      expect(sent).toEqual([]);
      await expectAvailable(page, has);
    });

    // ── Sent once, whatever happens ────────────────────────────────────
    const keys: string[] = [];
    page.on("request", (request) => {
      if (MONEY_POST.test(request.url())) keys.push(request.headers()["idempotency-key"]);
    });
    const firstRows = async (count: number) => {
      await openAccount(page, "checking");
      return (await rowsOn(page)).slice(0, count);
    };

    await w.step(S.doubleClick, async () => {
      await openMoveMoney(page, "internal");
      await review(page, { from: "Checking", to: "Savings", amount: "11.11" });
      const sent = await sendsDuring(page, async () => {
        await page.getByTestId("transfer-send").dblclick();
        await expectDone(page, "internal");
      });
      expect(sent).toHaveLength(1);
      const before = has.checking;
      has.checking -= 11_11;
      has.savings += 11_11;
      const rows = await firstRows(2);
      expect(rows[0]).toBe(row(`To savings ${numbers.savings}`, false, 11_11, has.checking));
      expect(rows[1].endsWith(formatCents(before))).toBe(true);
      await expectAvailable(page, has);
    });

    await w.step(
      S.lostAnswer,
      async () => {
        await openMoveMoney(page, "internal");
        await review(page, { from: "Checking", to: "Savings", amount: "22.22" });
        keys.length = 0;
        let reference = "";
        await page.route(MONEY_POST, async (route) => {
          const answer = await route.fetch();
          reference = ((await answer.json()) as { data: { transfer: { reference: string } } }).data.transfer.reference;
          await route.abort("connectionfailed");
        });
        await page.getByTestId("transfer-send").click();
        await expect(page.getByTestId("transfer-unknown")).toContainText("We don't know yet whether this went through");
        expect(reference).not.toBe("");
        expect(await page.locator("main").innerText()).not.toMatch(/fail|nothing (has )?moved/i);
        await w.design(page, "result not known");
        // Also back on the details, which still hold the same transfer.
        await page.getByRole("button", { name: "Change details" }).click();
        await expectTitle(page, TITLES.internal);
        await expect(page.getByTestId("transfer-unknown")).toBeVisible();
        await w.design(page, "details, last result not known");
        await pressReview(page);
        await expect(page.getByTestId("transfer-unknown")).toBeVisible();
        await page.unroute(MONEY_POST);
        await page.getByRole("button", { name: "Try again" }).click();
        expect(await expectDone(page, "internal")).toBe(reference);
        expect([keys.length, new Set(keys).size]).toEqual([2, 1]);
        const before = has.checking;
        has.checking -= 22_22;
        has.savings += 22_22;
        const rows = await firstRows(2);
        expect(rows[0]).toBe(row(`To savings ${numbers.savings}`, false, 22_22, has.checking));
        expect(rows[1].endsWith(formatCents(before))).toBe(true);
        await expectAvailable(page, has);
      },
      { expect: [api("/transfers/internal", "net::ERR_CONNECTION_FAILED")] },
    );

    await w.step(
      S.expiredToken,
      async () => {
        await openMoveMoney(page, "internal");
        await review(page, { from: "Checking", to: "Savings", amount: "33.33" });
        keys.length = 0;
        await page.context().clearCookies({ name: "sc_at" });
        await send(page, "internal");
        expect([keys.length, new Set(keys).size]).toEqual([2, 1]);
        const before = has.checking;
        has.checking -= 33_33;
        has.savings += 33_33;
        const rows = await firstRows(2);
        expect(rows[0]).toBe(row(`To savings ${numbers.savings}`, false, 33_33, has.checking));
        expect(rows[1].endsWith(formatCents(before))).toBe(true);
      },
      { expect: [api("/transfers/internal", 401)] },
    );

    await w.step(S.backAndReload, async () => {
      const sent = await sendsDuring(page, async () => {
        await openMoveMoney(page, "internal");
        await review(page, { from: "Savings", to: "Checking", amount: "44.44" });
        await page.goBack();
        await expectTitle(page, TITLES.internal);
        await expect(page.locator("#transfer-amount")).toHaveValue("44.44");
        await expect(page.locator("#transfer-fromId option:checked")).toContainText("Savings");
        await page.goForward();
        await expectTitle(page, "Review your transfer");
        await page.reload();
        await ready(page);
        await expectTitle(page, TITLES.internal);
        await expect(page.locator("#transfer-amount")).toHaveValue("");
        await expect.poll(() => pathOf(page)).toBe("/move-money?kind=internal");
        // The address of a step nobody came to starts again too.
        await visit(page, "/move-money?kind=p2p&step=done");
        await expectTitle(page, TITLES.p2p);
        await expect.poll(() => pathOf(page)).toBe("/move-money?kind=p2p");
      });
      expect(sent).toEqual([]);
      const once = await sendsDuring(page, async () => {
        await openMoveMoney(page, "internal");
        await review(page, { from: "Savings", to: "Checking", amount: "44.44" });
        await send(page, "internal");
        await page.goBack();
        await expectTitle(page, TITLES.internal);
        await expect(page.locator("#transfer-amount")).toHaveValue("");
        await page.goForward();
        await expectTitle(page, "Money moved");
        await page.reload();
        await ready(page);
        await expectTitle(page, TITLES.internal);
        await page.goBack();
        await settle(page);
        await expect(page.getByTestId("transfer-send")).toHaveCount(0);
      });
      expect(once).toHaveLength(1);
      has.savings -= 44_44;
      has.checking += 44_44;
      await expectAvailable(page, has);
    });

    // ── Each side's own words, and nothing of the other ────────────────
    await w.step(S.texts, async () => {
      const csvRows = async (tab: Page) => parseCsv((await downloadCsv(tab)).text).slice(1);
      await openAccount(page, "checking");
      await openFilters(page);
      expect((await page.locator("#filter-type option").allInnerTexts()).sort()).toEqual(["Any type", "Opening deposit", "Transfer", "Transfer to or from a member"]);
      await page.locator("#filter-type").selectOption("p2p_transfer");
      await applyFilters(page);
      const mine = await rowsOn(page);
      expect(mine.map((text) => text.split(" | ")[1])).toEqual(["To Avery W.", "To Casey W.", "To Casey W.", `To Riley W. · ${NOTE}`, "To Avery W."]);
      expect((await csvRows(page)).map((cells) => [cells[1], cells[2]])).toEqual(mine.map((text) => [text.split(" | ")[1], "Transfer to a member"]));
      await w.design(page, "transfers to members");
      await clearFilters(page);
      await openFilters(page);
      await page.locator("#filter-search").fill("from jordan");
      await applyFilters(page);
      await expect(page.getByTestId("transactions-empty")).toBeVisible();

      await openAccount(other, "checking");
      await openFilters(other);
      await other.locator("#filter-search").fill("from jordan");
      await applyFilters(other);
      const theirs = await rowsOn(other);
      expect(theirs.map((text) => text.split(" | ")[1])).toEqual(["From Jordan W.", `From Jordan W. · ${NOTE}`]);
      expect((await csvRows(other)).map((cells) => [cells[1], cells[2]])).toEqual(theirs.map((text) => [text.split(" | ")[1], "Transfer from a member"]));
      await w.design(other, "transfers from a member");
    });

    await w.step(S.privacy, async () => {
      const jordanNumber = await (async () => {
        await memberNav(page).getByRole("link", { name: "Home" }).click();
        return page.getByTestId("member-number").innerText();
      })();
      await memberNav(other).getByRole("link", { name: "Home" }).click();
      const own = async (tab: Page) => {
        const [checking, savings] = [await masked(tab, "checking"), await masked(tab, "savings")];
        const ids = await Promise.all(["checking", "savings"].map(async (type) => (await tab.getByTestId(`account-${type}`).getByRole("link").getAttribute("href"))!.split("/").pop()!));
        return [checking, savings, ...ids];
      };
      const amounts = ({ checking, savings }: typeof has) => [checking, savings].flatMap((cents) => [String(cents), formatCents(cents)]);
      const secrets = {
        jordan: [jordan.email, jordanNumber, jordanNumber.replace("-", ""), ...(await own(page)), ...amounts(has)],
        riley: [riley.email, rileyNumber, rileyNumber.replace("-", ""), ...(await own(other)), ...amounts(rileyHas), ...amounts(riley.deposits as typeof has)],
      };
      const everything = async (tab: Page, heard: () => Promise<string>) => {
        const texts = [await heard()];
        for (const type of ["checking", "savings"] as const) {
          await openAccount(tab, type);
          texts.push(await tab.content(), (await downloadCsv(tab)).text);
        }
        return texts.join("\n");
      };
      const seenByJordan = await everything(page, heardByJordan);
      const seenByRiley = await everything(other, heardByRiley);
      // Each did see their own, so the search can find something.
      expect(secrets.jordan.slice(0, 2).every((text) => seenByJordan.includes(text))).toBe(true);
      expect(secrets.riley.slice(0, 2).every((text) => seenByRiley.includes(text))).toBe(true);
      // Counted, not shown: this ends up in the results file.
      expect(secrets.riley.map((text, i) => (seenByJordan.includes(text) ? i : -1)).filter((i) => i >= 0)).toEqual([]);
      expect(secrets.jordan.map((text, i) => (seenByRiley.includes(text) ? i : -1)).filter((i) => i >= 0)).toEqual([]);
      expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toMatch(/••••|\$|idempotency|transfer/i);
    });

    await w.step(S.signedOut, async () => {
      await openMoveMoney(page, "p2p");
      await fillDetails(page, { recipient: riley.email, amount: "77.77" });
      await signOut(page);
      for (let i = 0; i < 2; i++) {
        await page.goBack();
        await expect(page).toHaveURL(/\/sign-in/);
        await ready(page);
        const seen = await page.content();
        expect(["Riley", "77.77", riley.email, "••••"].filter((text) => seen.includes(text))).toEqual([]);
      }
      await visit(page, "/move-money?kind=internal&step=review");
      await expect(page).toHaveURL(/\/sign-in\?redirectTo=%2Fmove-money/);
      await submitSignIn(page, jordan.email, jordan.password);
      await expectTitle(page, TITLES.internal);
      await expect.poll(() => pathOf(page)).toBe("/move-money?kind=internal");
      await settle(page);
    });
  });

  // ── Overdraft protection ─────────────────────────────────────────────
  await w.group([S.byEmail], async () => {
    const page = await newTab();
    const money = { checking: 100_00, savings: 300_00 };
    const protect = async (isOn: boolean) => {
      await openAccount(page, "checking");
      await page.getByRole("switch", { name: "Use my savings when checking is short" }).click();
      await expect(page.getByTestId("overdraft-notice")).toHaveText(`Overdraft protection is ${isOn ? "on" : "off"}.`);
      await expect(page.getByRole("switch")).toBeChecked({ checked: isOn });
    };
    const refused = async (amount: string, message: string) => {
      const sent = await sendsDuring(page, async () => {
        await openMoveMoney(page, "p2p");
        await fillDetails(page, { from: "Checking", recipient: riley.email, amount });
        await pressReview(page);
        await expect(errorAt(page, "amount")).toHaveText(message);
      });
      expect(sent).toEqual([]);
      await expectAvailable(page, money);
    };

    await w.step(S.overdraft, async () => {
      await signIn(page, morgan);
      const numbers = { checking: await masked(page, "checking"), savings: await masked(page, "savings") };
      await refused("120", "You have $100.00 available in this account. Nothing moved.");
      await protect(true);
      await w.design(page, "overdraft protection on");
      await openMoveMoney(page, "p2p");
      await review(page, { from: "Checking", recipient: riley.email, amount: "120" });
      expect((await summary(page))["From savings (overdraft protection)"]).toBe("$20.00");
      await w.design(page, "review with money from savings");
      await send(page, "p2p");
      expect((await summary(page))["From savings (overdraft protection)"]).toBe("$20.00");
      await expect(page.getByTestId("overdraft-changed")).toHaveCount(0);
      await w.design(page, "done with money from savings");
      Object.assign(money, { checking: 0, savings: 280_00 });
      await openAccount(page, "checking");
      expect((await rowsOn(page)).slice(0, 2)).toEqual([row("To Riley W.", false, 120_00, 0), row(`Overdraft protection from savings ${numbers.savings}`, true, 20_00, 120_00)]);
      await openFilters(page);
      await expect(page.locator("#filter-type option", { hasText: "Overdraft protection" })).toHaveCount(1);
      await openAccount(page, "savings");
      expect((await rowsOn(page))[0]).toBe(row(`Overdraft protection to checking ${numbers.checking}`, false, 20_00, 280_00));
      expect(parseCsv((await downloadCsv(page)).text)[1].slice(1, 3)).toEqual([`Overdraft protection to checking ${numbers.checking}`, "Overdraft protection"]);
      await expectAvailable(page, money);

      // A balance changes after the review: the result shows the true amount.
      await transfer(page, "internal", { from: "Savings", to: "Checking", amount: "100" });
      await openMoveMoney(page, "p2p");
      await review(page, { from: "Checking", recipient: riley.email, amount: "130" });
      expect((await summary(page))["From savings (overdraft protection)"]).toBe("$30.00");
      setHold(morgan.email, "checking", 10_00);
      await send(page, "p2p");
      expect((await summary(page))["From savings (overdraft protection)"]).toBe("$40.00");
      await expect(page.getByTestId("overdraft-changed")).toBeVisible();
      await w.design(page, "done, amount from savings changed");
      setHold(morgan.email, "checking");
      Object.assign(money, { checking: 10_00, savings: 140_00 });
      await expectAvailable(page, money);
      await protect(false);
      await refused("20", "You have $10.00 available in this account. Nothing moved.");
    });

    await w.step(S.overdraftShort, async () => {
      await protect(true);
      await refused("150.01", "You have $10.00 available in checking, and your savings can't cover the rest. Nothing moved.");
      await openAccount(page, "savings");
      await expect(page.getByTestId("current")).toHaveText("$140.00");
    });
  });

  // ── Phase 1B follow-up (D26) ─────────────────────────────────────────
  await w.group([], async () => {
    await w.step(
      S.forgotten,
      async () => {
        const taylor = person("Taylor");
        const member = await newTab();
        const thief = await newTab();
        await joinAs(member, taylor);
        await signIn(thief, taylor);
        await signOut(thief);
        await visit(member, "/security");
        // The browser that signed out isn't in the list; the button is there.
        await expect(member.getByTestId("sessions-list").getByRole("listitem")).toHaveCount(1);
        await expect(member.getByTestId("alerts-list").getByText("New sign-in from")).toHaveCount(1);
        await w.design(member, "only this session");
        await member.getByRole("button", { name: "Sign out and forget other browsers" }).click();
        await expect(member.getByTestId("sessions-notice")).toContainText("signed out and forgotten");
        await w.design(member, "other browsers forgotten");

        await visit(thief, "/forgot-password");
        const askedAt = Date.now();
        await requestReset(thief, taylor.email);
        // The code goes to the member's email; the page that asked shows none.
        await expectCodeNowhere(thief, await codeSentTo(taylor.email, "password_reset_code", askedAt));
        // Asked for in the member's own browser it's the same (a code a minute
        // at most).
        await member.waitForTimeout(Math.max(0, askedAt + 61_000 - Date.now()));
        await visit(member, "/forgot-password");
        const askedAgainAt = Date.now();
        await requestReset(member, taylor.email);
        await expectCodeNowhere(member, await codeSentTo(taylor.email, "password_reset_code", askedAgainAt));
        // And that browser counts as new.
        await signIn(thief, taylor);
        await visit(member, "/security");
        await expect(member.getByTestId("alerts-list").getByText("New sign-in from")).toHaveCount(2);
      },
    );
  });

  // ── Keyboard only ────────────────────────────────────────────────────
  await w.group([S.byEmail], async () => {
    const page = await newTab();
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
      const press = async (what: string | RegExp) => {
        await tabTo(what);
        await page.keyboard.press("Enter");
      };
      await signIn(page, casey);
      await press('a "Move money"');
      await expectTitle(page, "Move money");
      const headings = await watchHeadings(page);
      await press(/^button "Between my accounts/);
      await expectTitle(page, TITLES.internal);
      await settle(page);
      await tabTo("transfer-fromId");
      await page.keyboard.type("Savings");
      await tabTo("transfer-toId");
      await page.keyboard.type("Checking");
      await tabTo("transfer-amount");
      await page.keyboard.type("12.34");
      await page.keyboard.press("Enter");
      await expectTitle(page, "Review your transfer");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      expect((await summary(page)).From).toContain("Savings");
      await press('button "Move money"');
      await expectDone(page, "internal");
      await press('a "New transfer"');
      await expectTitle(page, "Move money");
      await press(/^button "To another member/);
      await expectTitle(page, TITLES.p2p);
      await settle(page);
      await tabTo("transfer-recipient");
      await page.keyboard.type(riley.email);
      await tabTo("transfer-amount");
      await page.keyboard.type("5");
      await tabTo("transfer-note");
      await page.keyboard.type("Keys only");
      await press('button "Review"');
      await expectTitle(page, "Review your transfer");
      await press('button "Send money"');
      await expectDone(page, "p2p");
      expect(await summary(page)).toMatchObject({ To: "Riley W.", Note: "Keys only", Amount: "$5.00" });
      expect(await headings()).toEqual([TITLES.internal, "Review your transfer", SENT.internal, "Move money", TITLES.p2p, "Review your transfer", SENT.p2p].map((text) => `${text}: focused`));
      await press('a "View account"');
      await expect(page.getByTestId("transactions-shown")).toBeVisible();
      await settle(page);
      for (const isOn of [true, false]) {
        const stop = await focusStop(page);
        if (!stop?.what.startsWith("input")) await tabTo(/^input/);
        await page.keyboard.press("Space");
        await expect(page.getByTestId("overdraft-notice")).toHaveText(`Overdraft protection is ${isOn ? "on" : "off"}.`);
        await expect(page.getByRole("switch")).toBeFocused();
      }
      expect(stops.filter((stop) => stop.problem).map((stop) => `${stop.what}: ${stop.problem}`)).toEqual([]);
    });
  });

  // ── The largest amounts on the narrowest phone, and the other states ─
  await w.group([], async () => {
    const page = await newTab();
    await w.step(S.narrow, async () => {
      await page.setViewportSize({ width: 320, height: 640 });
      const at = (what: string) => w.design(page, `320 px, ${what}`);
      await signIn(page, max);
      await at("largest amounts and the Move money button");
      await openMoveMoney(page, "internal");
      await expect(page.getByTestId("from-available")).toContainText("$99,999,999.99");
      await at("own details");
      await review(page, { amount: "25,000.00" });
      await at("own review");
      await send(page, "internal");
      await at("own done");
      await openMoveMoney(page, "p2p");
      await review(page, { recipient: riley.email, amount: "500", note: "A long note without any spaces: ".concat("w".repeat(68)) });
      await at("member review, longest note");
      await send(page, "p2p");
      await at("member done, longest note");
      await memberNav(page).getByRole("link", { name: "Move money" }).click();
      await expectTitle(page, "Move money");
      await at("choose");
      await openAccount(page, "checking");
      await at("after a transfer");
      await page.setViewportSize(viewport);
    });

    await w.step(
      S.states,
      async () => {
        const list = /\/api\/v1\/accounts$/;
        const body = (data: unknown, description = "") => JSON.stringify({ message: data ? "success" : "error", description, data });
        await w.designWhileLoading(page, "/move-money?kind=internal", "/api/v1/accounts", "Loading your accounts");
        await page.route(list, (route) => route.fulfill({ status: 503, contentType: "application/json", body: body(null, "We're having trouble connecting right now.") }));
        await visit(page, "/move-money?kind=p2p");
        await expect(page.getByTestId("load-error")).toContainText("We're having trouble connecting right now.");
        await w.design(page, "can't be loaded");
        await page.unroute(list);
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(page.locator("#transfer-amount")).toBeVisible();
        await page.route(list, (route) => route.fulfill({ status: 200, contentType: "application/json", body: body({ accounts: [] }) }));
        await visit(page, "/move-money?kind=internal");
        await expect(page.getByText("You need an open account to move money.")).toBeVisible();
        await w.design(page, "no accounts");
        await page.unroute(list);
        // A server error on submit: not known either, and then the result.
        await openMoveMoney(page, "internal");
        await review(page, { amount: "1" });
        await page.route(MONEY_POST, (route) => route.fulfill({ status: 500, contentType: "application/json", body: body(null, "Something went wrong.") }));
        await page.getByTestId("transfer-send").click();
        await expect(page.getByTestId("transfer-unknown")).toBeVisible();
        await page.unroute(MONEY_POST);
        await page.getByRole("button", { name: "Try again" }).click();
        await expectDone(page, "internal");
      },
      { expect: [api("/accounts", 503), api("/transfers/internal", 500)] },
    );
  });

  w.finish();
});
