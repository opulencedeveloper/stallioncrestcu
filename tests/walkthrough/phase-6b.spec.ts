import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { StaffRole } from "@/lib/server/staff/enum";
import { formatCents } from "@/utils/money";
import { expectHome, focusStop, ready, requestsDuring, signOut, submitSignIn, visit, type FocusStop } from "./actions";
import { addDays, holidayMonday, runAllJobs } from "./external-actions";
import { emailsTo } from "./mailbox";
import { openNewest } from "./notification-actions";
import { setClock } from "./payment-actions";
import { Authenticator, confirmSetup, enterCode, recoveryCodes, submitStaffSignIn } from "./security-actions";
import { settle, Walkthrough } from "./support";
import { expectTitle } from "./transfer-actions";

// Phase 6B browser walkthrough (PROJECT_SPEC.md, architecture.md §10):
// reversals with a second approver (D75), member disputes (D76) and their
// resolution by staff with provisional credit (D77), the audit log viewer
// (D78) and no balance editing anywhere (D80). Runs after 6A, whose clock
// ends in March of its year. Its members are made here (npm run
// db:walkthrough-member), and its staff by npm run db:walkthrough-staff:
// a teller, a support user and two compliance admins, so one can approve
// the other's request (first sign-in sets up two-step sign-in).
//
// Timeline (Y = 6A's year): A = the first Monday of April Y: the people.
// A + 2: Gil's transfer that is more than 60 days old on K. K = A + 63 (a
// Monday in early June) for every step; B = K - 10 (a Friday) for the
// transactions the steps reverse and dispute. The jobs run each day from B
// to K, so bill payments and transfers with other banks are finished,
// June 1 posts interest, and the check is collected.

const S = {
  teller: "A teller signs in: Members, Check deposits and Reversals; no Disputes and no Audit log anywhere; the audit route by API is refused",
  reverse: "A teller reverses a $40.00 member-to-member transfer with a reason: the dialog states the effect on each account; posted at once; both members see it in history with the right running balance and a notification; the original row shows Reversed; a double press reverses once",
  again: "The same transaction offers no second reversal; the API refuses already_reversed",
  short: "A reversal is refused when the account it debits doesn't have enough available, naming the amount available; nothing moves",
  notReversible: "A transfer to another bank, a check deposit, interest and a certificate journal offer no reversal; the API refuses not_reversible",
  pending: "A teller requests a reversal of a $1,200.00 own transfer: waiting, nothing moves, the member's balances unchanged; the teller has no approve control and the API refuses",
  approve: "Compliance admin A approves it: posted; the member sees it and is told",
  reject: "A requests a $1,500.00 reversal; A can't approve it (no control; the API refuses requester_cannot_approve); compliance admin B rejects it with a reason; nothing moves",
  dispute: "A member disputes a bill payment with a reason, an amount and a description: a reference, a notification and an email; the row shows Disputed; a second dispute refused; a debit older than 60 days and an own transfer offer no dispute",
  withdraw: "The member withdraws a submitted dispute",
  credit: "Compliance admin opens the Disputes queue with its count and posts provisional credit: the member's available goes up, Provisional credit shown; a double press posts once",
  forMember: "Resolved for the member: the credit becomes final, balances unchanged, the member told in plain words",
  shortfall: "Another dispute with provisional credit; the member spends part of it; resolved for the credit union: taken back up to available, the shortfall written off and shown to staff, the balance never below zero",
  noCredit: "A dispute resolved for the member without provisional credit: a final credit",
  blocked: "A reversal of a disputed journal is refused (dispute_open); a dispute of a reversed journal is refused",
  audit: "Support opens the Audit log: only their own actions, another actor refused; compliance admin sees all and filters by member, action, date and outcome; a detail shows who, when and from where; the views are in the log",
  inputs: "Every staff page for each role: no input outside the page's allowed list; a staff request carrying balanceCents is refused as an unknown field",
  keyboard: "Keyboard only: a reversal, an approval, a member's dispute, a staff resolution and the audit filters, every multi-line note field fully in view when focused",
  narrow: "320 px wide with the longest names and the largest amounts on every new staff and member page: nothing is cut off",
  signedOut: "After sign-out nothing of the staff member's or member's shows; a member can't open any staff page or route; another member's dispute and a made-up id are not found",
} as const;

const api = (route: string, status: number | string) => ({ path: `/api/v1${route}`, status });
const FOOTER = "Student project. Not a real financial institution.";
const STAFF_MFA_API = "/api/v1/staff/auth/mfa";
const MEMBER = "/staff/members/[id]";
// Names in the history and the dialogs: what a person reads, not ids.
const FORBIDDEN_INPUT = /balance|holds|version|closedThrough/i;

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
  balanceAfterCents: number;
  reversedBy?: string | null;
  reverses?: string | null;
  dispute?: { id: string; status: string } | null;
  disputable?: boolean;
  reversible?: boolean;
}

test("phase 6b walkthrough", async ({ browser }, info) => {
  test.setTimeout(90 * 60_000);
  const viewport = info.project.use.viewport!;
  let lastAddress = 60;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "6B", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));
  const files = path.join("test-results", "walkthrough-files", info.project.name);
  fs.rmSync(files, { recursive: true, force: true });
  fs.mkdirSync(files, { recursive: true });

  // ── Dates ────────────────────────────────────────────────────────────
  const year = Number(holidayMonday().slice(0, 4)) + 2;
  const A = (() => {
    for (let date = `${year}-04-01`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const K = addDays(A, 63);
  const B = addDays(K, -10);
  const jobs = (date: string, time = "06:00") => {
    setClock(date, time);
    runAllJobs();
  };

  // ── People ───────────────────────────────────────────────────────────
  const person = (firstName: string, checking = 1_000_00, savings = 1_000_00): Member => ({
    firstName,
    lastName: "Sixb",
    email: `${firstName.toLowerCase()}.sixb@example.com`,
    password: randomUUID(),
    deposits: { checking, savings },
  });
  const create = (who: Member) => execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  const avery = person("Avery");
  const bowen = person("Bowen");
  const cyrus = person("Cyrus");
  const dana = person("Dana");
  const eli = person("Eli");
  const fay = person("Fay", 5_000_00);
  const gil = person("Gil");
  const hana = person("Hana");
  const ivy = person("Ivy");
  const jo = person("Jo");
  const kai = person("Kai");
  const lee = person("Lee");
  const mo = person("Mo");
  const max = { ...person("Maximiliana-Josephine", 10_000_00, 99_999_999_99), lastName: "Van der Westhuizen-Okonkwo", email: "maximiliana.sixb@example.com" };
  const members = [avery, bowen, cyrus, dana, eli, fay, gil, hana, ivy, jo, kai, lee, mo, max];
  const staffPeople: Staff[] = [
    { role: StaffRole.Teller, name: "Tara Sixb" },
    { role: StaffRole.Support, name: "Sam Sixb" },
    { role: StaffRole.ComplianceAdmin, name: "Cora Sixb" },
    { role: StaffRole.ComplianceAdmin, name: "Cole Sixb" },
  ].map((each) => ({ ...each, email: `${each.name.split(" ")[0].toLowerCase()}.sixb.staff@example.com`, password: randomUUID() }));
  const [tara, sam, cora, cole] = staffPeople;
  const apps = new Map<string, Authenticator>();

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
  // The newest row of a type and amount: its journal's reference.
  const referenceOf = async (page: Page, accountId: string, type: string, cents: number) => {
    const row = (await rowsOf(page, accountId)).find((each) => each.type === type && each.amountCents === cents);
    expect(row, `${type} ${cents}`).toBeTruthy();
    return row!.reference;
  };
  const expectEmail = async (who: { email: string }, subject: RegExp, count = 1) => {
    await expect.poll(async () => (await emailsTo(who.email)).filter((message) => subject.test(message.subject)).length, { message: String(subject) }).toBe(count);
    const [message] = (await emailsTo(who.email)).filter((item) => subject.test(item.subject));
    expect(message.text.trim().endsWith(FOOTER)).toBe(true);
    expect(/demo/i.test(`${message.subject} ${message.text}`)).toBe(false);
    return message;
  };
  // Money the member makes by API: the screens for these were walked in
  // Phases 3 to 5B.
  const sendTo = async (page: Page, fromAccountId: string, who: Member, cents: number) => {
    const found = await ask(page, "/transfers/recipient", "POST", { recipient: who.email });
    expect(found.status, found.json.description).toBe(200);
    const sent = await ask(page, "/transfers/member", "POST", { fromAccountId, confirmation: found.json.data.confirmation, amountCents: cents }, randomUUID());
    expect(sent.status, sent.json.description).toBe(201);
    return (sent.json.data.transfer as { reference: string }).reference;
  };
  const moveOwn = async (page: Page, fromAccountId: string, toAccountId: string, cents: number) => {
    const moved = await ask(page, "/transfers/internal", "POST", { fromAccountId, toAccountId, amountCents: cents }, randomUUID());
    expect(moved.status, moved.json.description).toBe(201);
    return (moved.json.data.transfer as { reference: string }).reference;
  };
  const payees = new Map<string, string>();
  const payBill = async (page: Page, who: Member, accountId: string, cents: number) => {
    if (!payees.has(who.email)) {
      const added = await ask(page, "/payees", "POST", { billerId: "velmorra-electric", accountId: "4410" });
      expect(added.status, added.json.description).toBe(201);
      payees.set(who.email, (added.json.data.payee as { id: string }).id);
    }
    const paid = await ask(page, "/transfers/billpay", "POST", { accountId, payeeId: payees.get(who.email), amountCents: cents }, randomUUID());
    expect(paid.status, paid.json.description).toBe(201);
  };
  const submitDispute = async (page: Page, accountId: string, reference: string, cents: number, reason = "not_received") => {
    const answer = await ask(page, "/disputes", "POST", { accountId, reference, reason, amountCents: cents, description: "The biller says the payment never came." }, randomUUID());
    expect(answer.status, answer.json.description).toBe(201);
    return answer.json.data.dispute as { id: string; reference: string; status: string };
  };
  const rowOn = (page: Page, reference: string) => page.locator('[data-testid="transaction"]:visible').filter({ has: page.locator(".tabular", { hasText: new RegExp(`^${reference}$`) }) });
  const openHistory = async (page: Page, accountId: string) => {
    await visit(page, `/accounts/${accountId}`);
    await expect(page.getByTestId("transactions-shown")).toBeVisible();
    await settle(page);
  };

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
  const staffTab = async (who: Staff) => {
    const page = await newTab();
    await staffSignIn(page, who);
    return page;
  };
  // One signed-in tab per staff member within a group (a group closes its
  // browsers when it ends).
  const staffTabs = new Map<string, Page>();
  const staffTabFor = async (who: Staff) => {
    const open = staffTabs.get(who.email);
    if (open && !open.isClosed()) return open;
    const page = await staffTab(who);
    staffTabs.set(who.email, page);
    return page;
  };
  const staffNav = (page: Page) => page.getByRole("navigation", { name: "Staff console" });
  const dialog = (page: Page) => page.getByRole("dialog");
  const findMember = async (page: Page, who: Member) => {
    const answer = await ask(page, `/staff/members?${new URLSearchParams({ q: who.email })}`);
    expect(answer.status).toBe(200);
    return (answer.json.data.members as { id: string }[])[0].id;
  };
  const staffHistory = async (page: Page, memberId: string, accountId: string) => {
    await visit(page, `/staff/members/${memberId}/accounts/${accountId}`);
    await expect(page.getByTestId("transactions-shown")).toBeVisible();
    await settle(page);
  };
  const reversePage = async (page: Page, memberId: string, reference: string) => {
    await visit(page, `/staff/members/${memberId}/reversals/new?reference=${reference}`);
    await expectTitle(page, "Reverse transaction");
    await expect(page.getByTestId("reversal-reference")).toHaveText(reference);
    await settle(page);
  };
  const requestReversal = (page: Page, body: Record<string, unknown>) => ask(page, "/staff/reversals", "POST", body, randomUUID());
  const openRequest = async (page: Page, requestId: string) => {
    await visit(page, `/staff/reversals/${requestId}`);
    await expect(page.getByTestId("reversal-status")).toBeVisible();
    await settle(page);
  };
  const openStaffDispute = async (page: Page, disputeId: string) => {
    await visit(page, `/staff/disputes/${disputeId}`);
    await expect(page.getByTestId("dispute-status")).toBeVisible();
    await settle(page);
  };
  // "Checking ••••1234 · Avery S.: +$40.00, available $960.00 → $1,000.00"
  const effectLine = (account: AccountRow, owner: string, cents: number) =>
    `Checking ${account.maskedNumber} · ${owner}: ${formatCents(cents, { sign: "always" })}, available ${formatCents(account.availableCents)} → ${formatCents(account.availableCents + cents)}`;
  const balancesOf = async (page: Page) => (await accountsOf(page)).map(({ id, balanceCents, availableCents }) => ({ id, balanceCents, availableCents }));

  // ── Check images (as in 5B and 6A) ───────────────────────────────────
  const getSample = async (page: Page, amount: string, name: string) => {
    await page.locator("#sample-amount").fill(amount);
    const sides = {} as Record<"front" | "back", string>;
    for (const side of ["front", "back"] as const) {
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`sample-${side}`).click()]);
      const target = path.join(files, `${name}-${side}.png`);
      fs.writeFileSync(target, fs.readFileSync((await file.path())!));
      sides[side] = target;
    }
    return sides;
  };
  const depositCheck = async (page: Page, amount: string) => {
    await visit(page, "/move-money/deposit-check");
    await expectTitle(page, "Deposit a check");
    await settle(page);
    const sample = await getSample(page, amount, "eli");
    const choice = page.locator("#deposit-accountId option", { hasText: "Checking" });
    await page.locator("#deposit-accountId").selectOption((await choice.first().getAttribute("value"))!);
    await page.locator("#deposit-amountCents").fill(amount);
    for (const side of ["front", "back"] as const) {
      const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/check-deposits/images");
      await page.getByTestId(`${side}-input`).setInputFiles(sample[side]);
      expect((await answer).status()).toBe(201);
      await expect(page.getByTestId(`${side}-preview`)).toBeVisible();
    }
    await page.getByTestId("deposit-review").click();
    await expectTitle(page, "Review your deposit");
    await settle(page);
    await page.getByTestId("deposit-submit").click();
    await expectTitle(page, "Deposit submitted");
    await settle(page);
    return (await page.locator("main").getByRole("link", { name: "View this deposit" }).getAttribute("href"))!.split("/").pop()!;
  };

  // ── A: the people of this spec ───────────────────────────────────────
  setClock(A, "09:00");
  for (const who of members) create(who);
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify(staffPeople) } });

  // What the steps need, made before them: references, ids, accounts.
  const ref: Record<string, string> = {};
  const acct: Record<string, AccountRow> = {};
  let eliDeposit = "";
  await w.group([], async () => {
    // A + 2: Gil's transfer that is 61 days old on K.
    setClock(addDays(A, 2), "10:00");
    const gilPage = await memberTab(gil);
    acct.gil = await accountOf(gilPage, "checking");
    ref.gilOld = await sendTo(gilPage, acct.gil.id, avery, 15_00);
    await gilPage.close();

    // B: the transactions of the steps.
    setClock(B, "10:00");
    const at = async (who: Member, work: (page: Page, checking: AccountRow, savings: AccountRow) => Promise<void>) => {
      const page = await memberTab(who);
      await work(page, await accountOf(page, "checking"), await accountOf(page, "savings"));
      await page.close();
    };
    await at(avery, async (page, checking) => {
      ref.p2p40 = await sendTo(page, checking.id, bowen, 40_00);
    });
    await at(cyrus, async (page, checking) => {
      ref.p2p300 = await sendTo(page, checking.id, dana, 300_00);
    });
    await at(jo, async (page, checking) => {
      ref.p2p30 = await sendTo(page, checking.id, avery, 30_00);
    });
    await at(lee, async (page, checking) => {
      ref.p2p20 = await sendTo(page, checking.id, mo, 20_00);
    });
    await at(gil, async (page, checking, savings) => {
      ref.gilOwn = await moveOwn(page, checking.id, savings.id, 50_00);
      await payBill(page, gil, checking.id, 60_00);
      await payBill(page, gil, checking.id, 25_00);
    });
    await at(hana, async (page, checking) => payBill(page, hana, checking.id, 80_00));
    await at(ivy, async (page, checking) => payBill(page, ivy, checking.id, 45_00));
    await at(kai, async (page, checking) => payBill(page, kai, checking.id, 35_00));
    await at(max, async (page, checking, savings) => {
      await payBill(page, max, checking.id, 5_000_00);
      ref.max25000 = await moveOwn(page, savings.id, checking.id, 25_000_00);
    });
    await at(fay, async (page, checking, savings) => {
      ref.fay1200 = await moveOwn(page, checking.id, savings.id, 1_200_00);
      ref.fay1500 = await moveOwn(page, checking.id, savings.id, 1_500_00);
      ref.fay1000 = await moveOwn(page, checking.id, savings.id, 1_000_00);
    });
    await at(eli, async (page, checking, savings) => {
      const linked = await ask(page, "/linked-accounts", "POST", { bankId: "larkmoor", accountId: "larkmoor-everyday-checking" });
      expect(linked.status, linked.json.description).toBe(201);
      const sent = await ask(page, "/transfers/external", "POST", { kind: "external_out", accountId: checking.id, linkedAccountId: (linked.json.data.linkedAccount as { id: string }).id, amountCents: 100_00 }, randomUUID());
      expect(sent.status, sent.json.description).toBe(201);
      const opened = await ask(page, "/certificates", "POST", { fromAccountId: savings.id, amountCents: 500_00, maturity: { action: "renew" }, termsAccepted: true }, randomUUID());
      expect(opened.status, opened.json.description).toBe(201);
      eliDeposit = await depositCheck(page, "250.00");
    });
    setClock(B, "11:00");
    const taraPage = await staffTab(tara);
    expect((await ask(taraPage, `/staff/check-deposits/${eliDeposit}/claim`, "POST")).status).toBe(200);
    const approved = await ask(taraPage, `/staff/check-deposits/${eliDeposit}/approve`, "POST", { amountCents: 250_00 }, randomUUID());
    expect(approved.status, approved.json.description).toBe(200);
    await taraPage.close();

    // B to K: the jobs, day by day (bill payments and the transfer to
    // another bank finish, June 1 posts interest, the check is collected).
    for (let day = B; day < K; day = addDays(day, 1)) jobs(day, "17:00");
    jobs(K, "06:00");
    setClock(K, "09:00");
  });

  // ── K: reversals ─────────────────────────────────────────────────────
  let averyId = "";
  let reversal40 = "";
  await w.group([], async () => {
    const taraPage = await staffTab(tara);

    await w.step(
      S.teller,
      async () => {
        await expect(taraPage.getByTestId("staff-role")).toHaveText("Teller");
        await expect(staffNav(taraPage).getByRole("link")).toHaveText(["Home", "Members", /^Check deposits/, "Reversals"]);
        for (const id of ["staff-nav-disputes", "staff-nav-audit", "staff-tool-disputes", "staff-tool-audit"]) await expect(taraPage.getByTestId(id), id).toHaveCount(0);
        await expect(taraPage.getByTestId("staff-tool-reversals")).toBeVisible();
        await w.design(taraPage, "teller home");
        // Not in the navigation, and not by address either.
        await visit(taraPage, "/staff/audit");
        await expect(taraPage.getByTestId("staff-no-permission")).toBeVisible();
        await w.design(taraPage, "audit log, teller");
        await visit(taraPage, "/staff/disputes");
        await expect(taraPage.getByTestId("staff-no-permission")).toBeVisible();
        for (const route of ["/staff/audit", "/staff/audit/actors", "/staff/disputes"]) expect((await ask(taraPage, route)).status, route).toBe(403);
      },
      { expect: [api("/staff/audit", 403), api("/staff/audit/actors", 403), api("/staff/disputes", 403)] },
    );

    await w.step(S.reverse, async () => {
      const averyPage = await memberTab(avery);
      const bowenPage = await memberTab(bowen);
      const averyChecking = await accountOf(averyPage, "checking");
      const bowenChecking = await accountOf(bowenPage, "checking");
      averyId = await findMember(taraPage, avery);
      await staffHistory(taraPage, averyId, averyChecking.id);
      await w.design(taraPage, "member account with reversible rows");
      await rowOn(taraPage, ref.p2p40).getByTestId("reverse-transaction").click();
      await expect(taraPage).toHaveURL(new RegExp(`/staff/members/${averyId}/reversals/new\\?reference=${ref.p2p40}$`));
      await expectTitle(taraPage, "Reverse transaction");
      await expect(taraPage.getByTestId("reverse-approver")).toHaveText("Under $1,000.00: it posts as soon as you confirm.");
      await expect(taraPage.getByTestId("reverse-entries").locator("li")).toHaveCount(2);
      await settle(taraPage);
      await w.design(taraPage, "reverse, under the threshold");
      // Nothing chosen: said in words.
      await taraPage.getByTestId("reverse-review").click();
      await expect(taraPage.locator("#reverse-reason-helper-text")).toHaveText("Choose a reason");
      await expect(taraPage.getByTestId("reverse-reason")).toBeFocused();
      // Other needs a note.
      await taraPage.getByTestId("reverse-reason").selectOption("other");
      await taraPage.getByTestId("reverse-review").click();
      await expect(taraPage.locator("#reverse-note-helper-text")).toHaveText("Add a note for Other");
      await w.design(taraPage, "reverse, errors");
      await taraPage.getByTestId("reverse-reason").selectOption("member_request");
      await taraPage.getByTestId("reverse-note").fill("Sent to the wrong member, both called");
      await taraPage.getByTestId("reverse-review").click();
      const sentence = dialog(taraPage).getByTestId("reverse-sentence");
      await expect(sentence).toContainText(`Reverse ${ref.p2p40}. What happens to each account:`);
      expect((await dialog(taraPage).getByTestId("reverse-line").allInnerTexts()).sort()).toEqual([effectLine(averyChecking, "Avery S.", 40_00), effectLine(bowenChecking, "Bowen S.", -40_00)].sort());
      await expect(dialog(taraPage).getByTestId("reverse-when")).toHaveText("This posts now and both members are told.");
      await expect(dialog(taraPage).getByRole("button", { name: "Cancel" })).toBeFocused();
      await w.design(taraPage, "reverse, confirm");
      const sent = await requestsDuring(taraPage, /\/api\/v1\/staff\/reversals$/, async () => {
        await dialog(taraPage).getByTestId("reverse-confirm").dblclick();
        await expect(taraPage).toHaveURL(/\/staff\/reversals\/[^/?]+\?done=posted$/);
        await expect(taraPage.getByTestId("reversal-status")).toHaveText("Posted");
      });
      expect(sent.filter((each) => each.startsWith("POST"))).toHaveLength(1);
      reversal40 = new URL(taraPage.url()).pathname.split("/").pop()!;
      await expect(taraPage.getByTestId("reversal-done")).toHaveText("The transaction was reversed. Every member it touches is told.");
      await expect(taraPage.getByTestId("reversal-steps")).toContainText("Requested by Tara S.");
      await expect(taraPage.getByTestId("reversal-of")).toBeVisible();
      await settle(taraPage);
      await w.design(taraPage, "reversal posted");
      const reversalRef = (await taraPage.getByTestId("reversal-of").innerText()).trim();

      // Both members: the history, the running balance, the notification.
      for (const [page, account, cents] of [
        [averyPage, averyChecking, 40_00],
        [bowenPage, bowenChecking, -40_00],
      ] as const) {
        const rows = await rowsOf(page, account.id);
        const index = rows.findIndex((row) => row.reference === reversalRef);
        expect(rows[index]).toMatchObject({ type: "reversal", amountCents: 40_00, direction: cents > 0 ? "credit" : "debit", reverses: ref.p2p40, balanceAfterCents: account.balanceCents + cents });
        expect(rows[index + 1].balanceAfterCents).toBe(account.balanceCents);
        expect(rows.find((row) => row.reference === ref.p2p40)?.reversedBy).toBe(reversalRef);
        expect((await accountOf(page, "checking")).balanceCents).toBe(account.balanceCents + cents);
        await openHistory(page, account.id);
        const original = rowOn(page, ref.p2p40);
        await expect(original.getByTestId("mark-reversed")).toHaveText("Reversed");
        await expect(original.getByTestId("dispute-transaction")).toHaveCount(0);
        const reversalRow = rowOn(page, reversalRef);
        await expect(reversalRow.getByTestId("mark-reversal-of")).toHaveText(`Reversal of ${ref.p2p40}`);
        await expect(reversalRow).toContainText(formatCents(account.balanceCents + cents));
        await w.design(page, cents > 0 ? "history with a reversal, credited" : "history with a reversal, debited");
        // The links both ways.
        await original.getByTestId("mark-see-reversal").click();
        await expect(page).toHaveURL(new RegExp(`search=${reversalRef}`));
        await expect(rowOn(page, reversalRef)).toBeVisible();
        const alert = await openNewest(page, "transaction_reversed");
        await expect(alert.title).toHaveText("Transaction reversed");
        await expect(alert.body).toContainText(cents > 0 ? `$40.00 came back to your checking ${account.maskedNumber}` : `$40.00 was taken from your checking ${account.maskedNumber}`);
        await expect(alert.body).not.toContainText("wrong member");
      }
      // An email to the member it debits only.
      const email = await expectEmail(bowen, /Transaction reversed/);
      expect(email.text).not.toContain("wrong member");
      expect((await emailsTo(avery.email)).filter(({ subject }) => /Transaction reversed/.test(subject))).toEqual([]);
      await averyPage.close();
      await bowenPage.close();
    });

    await w.step(
      S.again,
      async () => {
        const averyChecking = ((await ask(taraPage, `/staff/members/${averyId}`)).json.data.accounts as AccountRow[]).find(({ type }) => type === "checking")!;
        await staffHistory(taraPage, averyId, averyChecking.id);
        const original = rowOn(taraPage, ref.p2p40);
        await expect(original.getByTestId("mark-reversed")).toBeVisible();
        await expect(original.getByTestId("reverse-transaction")).toHaveCount(0);
        await w.design(taraPage, "member account with a reversed row");
        await reversePage(taraPage, averyId, ref.p2p40);
        await expect(taraPage.getByTestId("reverse-not-possible")).toBeVisible();
        await expect(taraPage.getByTestId("reverse-review")).toHaveCount(0);
        await w.design(taraPage, "reverse, already reversed");
        const refused = await requestReversal(taraPage, { reference: ref.p2p40, reason: "duplicate" });
        expect([refused.status, reasonOf(refused)]).toEqual([409, "already_reversed"]);
      },
      { expect: [api("/staff/reversals", 409)] },
    );

    await w.step(
      S.short,
      async () => {
        const danaPage = await memberTab(dana);
        const danaChecking = await accountOf(danaPage, "checking");
        const cyrusPage = await memberTab(cyrus);
        const cyrusId = await findMember(taraPage, cyrus);
        // The form opened while Dana still has the money.
        await reversePage(taraPage, cyrusId, ref.p2p300);
        await taraPage.getByTestId("reverse-reason").selectOption("posted_in_error");
        await taraPage.getByTestId("reverse-review").click();
        await expect(dialog(taraPage).getByTestId("reverse-line")).toHaveCount(2);
        // Meanwhile Dana moves almost everything Cyrus sent to savings.
        await moveOwn(danaPage, danaChecking.id, (await accountOf(danaPage, "savings")).id, danaChecking.availableCents - 50_00);
        const before = await balancesOf(danaPage);
        const cyrusBefore = await balancesOf(cyrusPage);
        await dialog(taraPage).getByTestId("reverse-confirm").click();
        await expect(dialog(taraPage)).toHaveCount(0);
        const masked = danaChecking.maskedNumber;
        const words = `Checking ${masked} has only $50.00 available. Place a hold or contact the member. Nothing moved.`;
        await expect(taraPage.getByTestId("reverse-refused")).toHaveText(words);
        // Read again: it can't be reversed now, and why.
        await expect(taraPage.getByTestId("reverse-why")).toHaveText(words);
        await expect(taraPage.getByTestId("reverse-review")).toHaveCount(0);
        await w.design(taraPage, "reverse, not enough available");
        await reversePage(taraPage, cyrusId, ref.p2p300);
        await expect(taraPage.getByTestId("reverse-why")).toHaveText(words);
        const refused = await requestReversal(taraPage, { reference: ref.p2p300, reason: "posted_in_error" });
        expect([refused.status, reasonOf(refused), (refused.json.data as { availableCents?: number }).availableCents]).toEqual([422, "insufficient_funds", 50_00]);
        expect(await balancesOf(danaPage)).toEqual(before);
        expect(await balancesOf(cyrusPage)).toEqual(cyrusBefore);
        await danaPage.close();
        await cyrusPage.close();
      },
      { expect: [api("/staff/reversals", 422)] },
    );

    await w.step(
      S.notReversible,
      async () => {
        const eliPage = await memberTab(eli);
        const checking = await accountOf(eliPage, "checking");
        const savings = await accountOf(eliPage, "savings");
        const kinds = [
          [checking, "ach_out", 100_00],
          [checking, "check_deposit", 250_00],
          [savings, "certificate_open", 500_00],
        ] as const;
        const found: [AccountRow, string, string][] = [];
        for (const [account, type, cents] of kinds) found.push([account, type, await referenceOf(eliPage, account.id, type, cents)]);
        const interest = (await rowsOf(eliPage, savings.id)).find((row) => row.type === "interest");
        expect(interest, "an interest posting on June 1").toBeTruthy();
        found.push([savings, "interest", interest!.reference]);
        await eliPage.close();
        const eliId = await findMember(taraPage, eli);
        for (const account of [checking, savings]) {
          await staffHistory(taraPage, eliId, account.id);
          for (const [, , reference] of found.filter(([each]) => each.id === account.id)) {
            await expect(rowOn(taraPage, reference)).toBeVisible();
            await expect(rowOn(taraPage, reference).getByTestId("reverse-transaction")).toHaveCount(0);
          }
        }
        for (const [, type, reference] of found) {
          const refused = await requestReversal(taraPage, { reference, reason: "posted_in_error" });
          expect([type, refused.status, reasonOf(refused)]).toEqual([type, 422, "not_reversible"]);
        }
        // Opened by address: the reason in words.
        await reversePage(taraPage, eliId, found[0][2]);
        await expect(taraPage.getByTestId("reverse-not-possible")).toBeVisible();
        await expect(taraPage.getByTestId("reverse-why")).not.toBeEmpty();
        await w.design(taraPage, "reverse, not reversible");
      },
      { expect: [api("/staff/reversals", 422)] },
    );
  });

  let fayId = "";
  let request1200 = "";
  let request1500 = "";
  await w.group([S.teller], async () => {
    const taraPage = await staffTab(tara);

    await w.step(
      S.pending,
      async () => {
        const fayPage = await memberTab(fay);
        const before = await balancesOf(fayPage);
        const checking = await accountOf(fayPage, "checking");
        const savings = await accountOf(fayPage, "savings");
        fayId = await findMember(taraPage, fay);
        await staffHistory(taraPage, fayId, checking.id);
        await rowOn(taraPage, ref.fay1200).getByTestId("reverse-transaction").click();
        await expectTitle(taraPage, "Reverse transaction");
        await expect(taraPage.getByTestId("reverse-approver")).toHaveText("Needs a second approver: $1,000.00 and above. Nothing moves until another compliance admin approves it.");
        await settle(taraPage);
        await w.design(taraPage, "reverse, needs a second approver");
        await taraPage.getByTestId("reverse-reason").selectOption("member_request");
        await taraPage.getByTestId("reverse-review").click();
        expect((await dialog(taraPage).getByTestId("reverse-line").allInnerTexts()).sort()).toEqual(
          [
            `Checking ${checking.maskedNumber} · Fay S.: +$1,200.00, available ${formatCents(checking.availableCents)} → ${formatCents(checking.availableCents + 1_200_00)}`,
            `Savings ${savings.maskedNumber} · Fay S.: −$1,200.00, available ${formatCents(savings.availableCents)} → ${formatCents(savings.availableCents - 1_200_00)}`,
          ].sort(),
        );
        await expect(dialog(taraPage).getByTestId("reverse-when")).toHaveText("This waits for a second approver. Nothing moves until then.");
        await expect(dialog(taraPage).getByTestId("reverse-confirm")).toHaveText("Send for approval");
        await w.design(taraPage, "reverse, send for approval");
        await dialog(taraPage).getByTestId("reverse-confirm").click();
        await expect(taraPage).toHaveURL(/\/staff\/reversals\/[^/?]+\?done=pending$/);
        request1200 = new URL(taraPage.url()).pathname.split("/").pop()!;
        await expect(taraPage.getByTestId("reversal-status")).toHaveText("Waiting");
        await expect(taraPage.getByTestId("reversal-done")).toHaveText("Sent for approval. Nothing moves until another compliance admin approves it.");
        await expect(taraPage.getByTestId("reversal-approve")).toHaveCount(0);
        await expect(taraPage.getByTestId("reversal-reject")).toHaveCount(0);
        await expect(taraPage.getByTestId("reversal-cancel")).toBeVisible();
        await settle(taraPage);
        await w.design(taraPage, "reversal waiting, requester");
        expect(await balancesOf(fayPage)).toEqual(before);
        const refused = await ask(taraPage, `/staff/reversals/${request1200}/approve`, "POST", {}, randomUUID());
        expect(refused.status).toBe(403);
        // The teller's own list.
        await staffNav(taraPage).getByRole("link", { name: "Reversals" }).click();
        await expect(taraPage).toHaveURL(/\/staff\/reversals$/);
        const row = taraPage.locator(`[data-testid="reversal-row"][data-reference="${ref.fay1200}"]`);
        await expect(row.getByTestId("reversal-status")).toHaveText("Waiting");
        await expect(taraPage.getByTestId("reversals-tab-queue")).toHaveCount(0);
        await settle(taraPage);
        await w.design(taraPage, "reversals, teller");
        expect(await balancesOf(fayPage)).toEqual(before);
        await fayPage.close();
      },
      { expect: [api("/staff/reversals/[id]/approve", 403)] },
    );
  });

  await w.group([S.pending], async () => {
    const coraPage = await staffTab(cora);

    await w.step(S.approve, async () => {
      const fayPage = await memberTab(fay);
      const checking = await accountOf(fayPage, "checking");
      const savings = await accountOf(fayPage, "savings");
      await expect(staffNav(coraPage).getByRole("link")).toHaveText(["Home", "Members", /^Check deposits/, "Reversals", "Disputes", "Audit log"]);
      await w.design(coraPage, "compliance home");
      await staffNav(coraPage).getByRole("link", { name: "Reversals" }).click();
      await expect(coraPage).toHaveURL(/\/staff\/reversals$/);
      await expect(coraPage.getByTestId("reversals-waiting")).toHaveText("1 waiting, oldest first.");
      await expect(coraPage.getByTestId("reversals-tab-queue")).toHaveText("Waiting for approval (1)");
      await settle(coraPage);
      await w.design(coraPage, "reversals, approval queue");
      await coraPage.getByTestId("reversals-tab-all").click();
      await expect(coraPage).toHaveURL(/\/staff\/reversals\?view=all$/);
      await expect(coraPage.locator(`[data-testid="reversal-row"][data-reference="${ref.p2p40}"]`)).toBeVisible();
      await settle(coraPage);
      await w.design(coraPage, "reversals, all");
      await coraPage.getByTestId("reversals-tab-queue").click();
      await coraPage.locator(`[data-testid="reversal-row"][data-reference="${ref.fay1200}"]`).getByRole("link").click();
      await expect(coraPage).toHaveURL(new RegExp(`/staff/reversals/${request1200}$`));
      await expect(coraPage.getByTestId("reversal-waiting")).toHaveText("Waiting for a compliance admin to approve it. Nothing has moved.");
      await settle(coraPage);
      await w.design(coraPage, "reversal waiting, approver");
      await coraPage.getByTestId("reversal-approve").click();
      const approveDialog = coraPage.getByTestId("reversal-approve-dialog");
      await expect(approveDialog.getByTestId("action-sentence")).toContainText(`Reverse ${ref.fay1200} now. What happens to each account:`);
      await expect(approveDialog.getByTestId("action-line")).toHaveCount(2);
      await expect(approveDialog.getByRole("button", { name: "Cancel" })).toBeFocused();
      await w.design(coraPage, "approve dialog");
      await approveDialog.getByTestId("action-note").fill("Called the member back");
      await approveDialog.getByTestId("action-confirm").click();
      await expect(dialog(coraPage)).toHaveCount(0);
      await expect(coraPage.getByTestId("reversal-status")).toHaveText("Posted");
      await expect(coraPage.getByTestId("reversal-notice")).toBeVisible();
      await expect(coraPage.getByTestId("reversal-steps")).toContainText("Approved and posted by Cora S.");
      await w.design(coraPage, "reversal approved");
      // The member.
      expect((await accountOf(fayPage, "checking")).balanceCents).toBe(checking.balanceCents + 1_200_00);
      expect((await accountOf(fayPage, "savings")).balanceCents).toBe(savings.balanceCents - 1_200_00);
      const alert = await openNewest(fayPage, "transaction_reversed");
      await expect(alert.title).toHaveText("Transaction reversed");
      await expect(alert.body).toContainText("$1,200.00");
      await expectEmail(fay, /Transaction reversed/);
      await openHistory(fayPage, checking.id);
      await expect(rowOn(fayPage, ref.fay1200).getByTestId("mark-reversed")).toBeVisible();
      await fayPage.close();
    });

    await w.step(
      S.reject,
      async () => {
        const fayPage = await memberTab(fay);
        const before = await balancesOf(fayPage);
        const requested = await requestReversal(coraPage, { reference: ref.fay1500, reason: "duplicate" });
        expect(requested.status, requested.json.description).toBe(202);
        request1500 = (requested.json.data.request as { id: string; status: string }).id;
        expect((requested.json.data.request as { status: string }).status).toBe("pending");
        await openRequest(coraPage, request1500);
        await expect(coraPage.getByTestId("reversal-status")).toHaveText("Waiting");
        await expect(coraPage.getByTestId("reversal-waiting")).toHaveText("You requested this, so another compliance admin must approve it.");
        await expect(coraPage.getByTestId("reversal-approve")).toHaveCount(0);
        await w.design(coraPage, "reversal waiting, own request");
        const refused = await ask(coraPage, `/staff/reversals/${request1500}/approve`, "POST", {}, randomUUID());
        expect([refused.status, reasonOf(refused)]).toEqual([403, "requester_cannot_approve"]);
        // The second compliance admin rejects it.
        const colePage = await staffTab(cole);
        await openRequest(colePage, request1500);
        await colePage.getByTestId("reversal-reject").click();
        const rejectDialog = colePage.getByTestId("reversal-reject-dialog");
        await expect(rejectDialog.getByTestId("action-sentence")).toHaveText(`Reject the request to reverse ${ref.fay1500}. Nothing moves and the requester sees your reason.`);
        await rejectDialog.getByTestId("action-confirm").click();
        await expect(colePage.locator("#action-reason-helper-text")).toHaveText("Choose a reason");
        await w.design(colePage, "reject dialog, reason needed");
        await rejectDialog.getByTestId("action-reason").selectOption("not_justified");
        await rejectDialog.getByTestId("action-note").fill("The member made both transfers on purpose");
        await rejectDialog.getByTestId("action-confirm").click();
        await expect(dialog(colePage)).toHaveCount(0);
        await expect(colePage.getByTestId("reversal-status")).toHaveText("Rejected");
        await expect(colePage.getByTestId("reversal-steps")).toContainText("Rejected by Cole S.");
        await w.design(colePage, "reversal rejected");
        // The requester sees the reason; nothing moved.
        await openRequest(coraPage, request1500);
        await expect(coraPage.getByTestId("reversal-status")).toHaveText("Rejected");
        await expect(coraPage.getByTestId("reversal-actions")).toHaveCount(0);
        await expect(coraPage.locator("main")).toContainText("Not justified");
        expect(await balancesOf(fayPage)).toEqual(before);
        await colePage.close();
        await fayPage.close();
      },
      { expect: [api("/staff/reversals/[id]/approve", 403)] },
    );
  });

  // ── K: disputes ──────────────────────────────────────────────────────
  let gilDispute = "";
  let gilDisputeRef = "";
  let hanaDispute = "";
  let joDispute = "";
  let gilId = "";
  await w.group([], async () => {
    const gilPage = await memberTab(gil);
    const checking = await accountOf(gilPage, "checking");
    ref.bill60 = await referenceOf(gilPage, checking.id, "billpay", 60_00);
    ref.bill25 = await referenceOf(gilPage, checking.id, "billpay", 25_00);

    await w.step(
      S.dispute,
      async () => {
        await openHistory(gilPage, checking.id);
        await w.design(gilPage, "history with disputable rows");
        // An own transfer and a debit older than 60 days: no dispute.
        await expect(rowOn(gilPage, ref.gilOwn)).toBeVisible();
        await expect(rowOn(gilPage, ref.gilOwn).getByTestId("dispute-transaction")).toHaveCount(0);
        await expect(rowOn(gilPage, ref.gilOld)).toBeVisible();
        await expect(rowOn(gilPage, ref.gilOld).getByTestId("dispute-transaction")).toHaveCount(0);
        const old = await ask(gilPage, `/disputes/quote?${new URLSearchParams({ accountId: checking.id, reference: ref.gilOld })}`);
        expect([old.status, old.json.data.disputable, old.json.data.refusal]).toEqual([200, false, "too_late"]);
        const own = await ask(gilPage, `/disputes/quote?${new URLSearchParams({ accountId: checking.id, reference: ref.gilOwn })}`);
        expect([own.status, own.json.data.disputable]).toEqual([200, false]);
        const late = await ask(gilPage, "/disputes", "POST", { accountId: checking.id, reference: ref.gilOld, reason: "not_authorized", amountCents: 15_00, description: "I don't know this." }, randomUUID());
        expect([late.status, reasonOf(late)]).toEqual([422, "too_late"]);
        // By address: the reason in words.
        await visit(gilPage, `/accounts/${checking.id}/dispute?reference=${ref.gilOld}`);
        await expect(gilPage.getByTestId("dispute-not-possible")).toBeVisible();
        await w.design(gilPage, "dispute, too late");

        // The $60.00 bill payment.
        await openHistory(gilPage, checking.id);
        await rowOn(gilPage, ref.bill60).getByTestId("dispute-transaction").click();
        await expect(gilPage).toHaveURL(new RegExp(`/accounts/${checking.id}/dispute\\?reference=${ref.bill60}$`));
        await expectTitle(gilPage, "Dispute this transaction");
        await expect(gilPage.getByTestId("dispute-amount")).toHaveValue("60.00");
        await expect(gilPage.locator("#dispute-amountCents-helper-text")).toHaveText("Up to $60.00");
        await settle(gilPage);
        await w.design(gilPage, "dispute form");
        // Nothing chosen, too much: said in words.
        await gilPage.getByTestId("dispute-amount").fill("61.00");
        await gilPage.getByTestId("dispute-review").click();
        await expect(gilPage.locator("#dispute-reason-error")).toHaveText("Choose what's wrong");
        await expect(gilPage.locator("#dispute-amountCents-helper-text")).toHaveText("You can dispute up to $60.00");
        await expect(gilPage.locator("#dispute-description-helper-text")).toHaveText("Tell us what happened");
        await w.design(gilPage, "dispute form, errors");
        await gilPage.getByLabel("It never arrived").check();
        await gilPage.getByTestId("dispute-amount").fill("60.00");
        await gilPage.getByTestId("dispute-description").fill("Velmorra Electric says my June bill is still unpaid.");
        await gilPage.getByTestId("dispute-review").click();
        await expectTitle(gilPage, "Review your dispute");
        await expect(gilPage.locator("main")).toContainText("It never arrived");
        await settle(gilPage);
        await w.design(gilPage, "dispute review");
        await gilPage.getByTestId("dispute-submit").click();
        await expectTitle(gilPage, "Dispute received");
        gilDisputeRef = (await gilPage.getByTestId("dispute-reference").innerText()).trim();
        expect(gilDisputeRef).toMatch(/^DSP-[A-Z0-9]{8}$/);
        await expect(gilPage.getByTestId("dispute-done")).toHaveText(`We received your dispute ${gilDisputeRef}. We'll tell you what we decide.`);
        await settle(gilPage);
        await w.design(gilPage, "dispute received");
        gilDispute = (await gilPage.getByRole("link", { name: "View the dispute" }).getAttribute("href"))!.split("/").pop()!;
        // Back doesn't open the review again.
        await gilPage.goBack();
        await expect(gilPage.getByTestId("dispute-submit")).toHaveCount(0);
        // The notification and the email.
        const alert = await openNewest(gilPage, "dispute_received");
        await expect(alert.title).toHaveText("Dispute received");
        await expect(alert.body).toContainText(`We received your dispute ${gilDisputeRef} about $60.00`);
        await alert.link.click();
        await expect(gilPage).toHaveURL(new RegExp(`/disputes/${gilDispute}$`));
        await expect(gilPage.getByTestId("member-dispute-status")).toHaveText("Submitted");
        await settle(gilPage);
        await w.design(gilPage, "member dispute, submitted");
        await expectEmail(gil, /Dispute received/);
        // The row shows Disputed, with no second dispute.
        await openHistory(gilPage, checking.id);
        const row = rowOn(gilPage, ref.bill60);
        await expect(row.getByTestId("mark-disputed")).toHaveText("Disputed");
        await expect(row.getByTestId("mark-see-dispute")).toHaveAttribute("href", `/disputes/${gilDispute}`);
        await expect(row.getByTestId("dispute-transaction")).toHaveCount(0);
        await w.design(gilPage, "history with a disputed row");
        const second = await ask(gilPage, "/disputes", "POST", { accountId: checking.id, reference: ref.bill60, reason: "duplicate", amountCents: 60_00, description: "Again." }, randomUUID());
        expect([second.status, reasonOf(second)]).toEqual([409, "already_disputed"]);
      },
      { expect: [api("/disputes", 422), api("/disputes", 409)] },
    );

    await w.step(S.withdraw, async () => {
      const second = await submitDispute(gilPage, checking.id, ref.bill25, 25_00);
      await visit(gilPage, "/accounts");
      await gilPage.getByTestId("your-disputes-link").click();
      await expect(gilPage).toHaveURL(/\/disputes$/);
      await expect(gilPage.getByTestId("member-dispute")).toHaveCount(2);
      await settle(gilPage);
      await w.design(gilPage, "member disputes");
      await gilPage.locator(`[data-testid="member-dispute"][data-reference="${second.reference}"]`).getByRole("link").click();
      await expect(gilPage).toHaveURL(new RegExp(`/disputes/${second.id}$`));
      await gilPage.getByTestId("member-dispute-withdraw").click();
      await expect(dialog(gilPage)).toContainText(`Withdraw dispute ${second.reference}. Nothing changes in your account, and you can't dispute this transaction again later.`);
      await expect(dialog(gilPage).getByRole("button", { name: "Keep dispute" })).toBeFocused();
      await w.design(gilPage, "withdraw dialog");
      await dialog(gilPage).getByTestId("confirm").click();
      await expect(dialog(gilPage)).toHaveCount(0);
      await expect(gilPage.getByTestId("member-dispute-status")).toHaveText("Withdrawn");
      await expect(gilPage.getByTestId("member-dispute-notice")).toHaveText("The dispute was withdrawn.");
      await expect(gilPage.getByTestId("member-dispute-withdraw")).toHaveCount(0);
      await w.design(gilPage, "member dispute, withdrawn");
    });
    await gilPage.close();
  });

  await w.group([S.dispute], async () => {
    const coraPage = await staffTab(cora);

    await w.step(S.credit, async () => {
      const gilPage = await memberTab(gil);
      const checking = await accountOf(gilPage, "checking");
      await staffNav(coraPage).getByRole("link", { name: "Disputes" }).click();
      await expect(coraPage).toHaveURL(/\/staff\/disputes$/);
      await expect(coraPage.getByTestId("disputes-count")).toContainText("1 open");
      const row = coraPage.locator(`[data-testid="dispute-row"][data-reference="${gilDisputeRef}"]`);
      await expect(row).toContainText("$60.00");
      await expect(row).toContainText("Gil S.");
      await settle(coraPage);
      await w.design(coraPage, "disputes queue");
      await row.getByRole("link").click();
      await expect(coraPage).toHaveURL(new RegExp(`/staff/disputes/${gilDispute}$`));
      await expect(coraPage.getByTestId("dispute-status")).toHaveText("Submitted");
      await expect(coraPage.getByTestId("dispute-description")).toHaveText("Velmorra Electric says my June bill is still unpaid.");
      await settle(coraPage);
      await w.design(coraPage, "staff dispute, submitted");
      gilId = (await coraPage.getByTestId("dispute-member-link").getAttribute("href"))!.split("/").pop()!;
      await coraPage.getByTestId("dispute-credit").click();
      const creditDialog = coraPage.getByTestId("dispute-credit-dialog");
      await expect(creditDialog.getByTestId("action-sentence")).toHaveText(`Credit $60.00 to checking ${checking.maskedNumber} now, while you look into it.`);
      await w.design(coraPage, "provisional credit dialog");
      await creditDialog.getByTestId("action-reason").selectOption("investigation_ongoing");
      const sent = await requestsDuring(coraPage, /\/provisional-credit$/, async () => {
        await creditDialog.getByTestId("action-confirm").dblclick();
        await expect(dialog(coraPage)).toHaveCount(0);
        await expect(coraPage.getByTestId("dispute-status")).toHaveText("Provisional credit");
      });
      expect(sent.filter((each) => each.startsWith("POST"))).toHaveLength(1);
      await expect(coraPage.getByTestId("dispute-history")).toContainText("Provisional credit posted · Cora S.");
      await w.design(coraPage, "staff dispute, provisional credit");
      // The member: available up, and said so.
      expect((await accountOf(gilPage, "checking")).availableCents).toBe(checking.availableCents + 60_00);
      const alert = await openNewest(gilPage, "dispute_provisional_credit");
      await expect(alert.title).toHaveText("Provisional credit for your dispute");
      await expect(alert.body).toHaveText(`$60.00 is in your checking ${checking.maskedNumber} while we look into dispute ${gilDisputeRef}.`);
      await visit(gilPage, `/disputes/${gilDispute}`);
      await expect(gilPage.getByTestId("member-dispute-status")).toHaveText("Provisional credit");
      await expect(gilPage.locator("main")).toContainText("A provisional credit of $60.00 is in your account while we look into it.");
      await settle(gilPage);
      await w.design(gilPage, "member dispute, provisional credit");
      await expectEmail(gil, /Provisional credit/);
      await gilPage.close();
    });

    await w.step(S.forMember, async () => {
      const gilPage = await memberTab(gil);
      const before = await balancesOf(gilPage);
      await openStaffDispute(coraPage, gilDispute);
      await coraPage.getByTestId("dispute-for-member").click();
      const memberDialog = coraPage.getByTestId("dispute-member-dialog");
      await expect(memberDialog.getByTestId("action-sentence")).toHaveText("The $60.00 provisional credit becomes final. The member's balance doesn't change.");
      await w.design(coraPage, "resolve for the member dialog");
      await memberDialog.getByTestId("action-reason").selectOption("claim_confirmed");
      await memberDialog.getByTestId("action-note").fill("Biller confirmed it was never applied");
      await memberDialog.getByTestId("action-confirm").click();
      await expect(dialog(coraPage)).toHaveCount(0);
      await expect(coraPage.getByTestId("dispute-status")).toHaveText("Resolved for the member");
      await expect(coraPage.getByTestId("dispute-outcome")).toContainText("Resolved for the member by Cora S.");
      await expect(coraPage.getByTestId("dispute-actions")).toHaveCount(0);
      await w.design(coraPage, "staff dispute, resolved for the member");
      expect(await balancesOf(gilPage)).toEqual(before);
      const alert = await openNewest(gilPage, "dispute_resolved_member");
      await expect(alert.title).toHaveText("Dispute resolved in your favor");
      await expect(alert.body).toHaveText(`The $60.00 credit for dispute ${gilDisputeRef} is now final.`);
      await visit(gilPage, `/disputes/${gilDispute}`);
      await expect(gilPage.getByTestId("member-dispute-outcome")).toHaveText("Resolved in your favor: the $60.00 credit is final.");
      expect(await gilPage.locator("main").innerText()).not.toMatch(/never applied|Cora/);
      await settle(gilPage);
      await w.design(gilPage, "member dispute, resolved in their favor");
      await expectEmail(gil, /Dispute resolved in your favor/);
      await gilPage.close();
    });

    await w.step(S.shortfall, async () => {
      const hanaPage = await memberTab(hana);
      const checking = await accountOf(hanaPage, "checking");
      const savings = await accountOf(hanaPage, "savings");
      const disputed = await submitDispute(hanaPage, checking.id, await referenceOf(hanaPage, checking.id, "billpay", 80_00), 80_00, "not_authorized");
      hanaDispute = disputed.id;
      const credited = await ask(coraPage, `/staff/disputes/${hanaDispute}/provisional-credit`, "POST", { reason: "member_history" }, randomUUID());
      expect(credited.status, credited.json.description).toBe(200);
      // Hana spends all but $30.00 of it.
      const now = await accountOf(hanaPage, "checking");
      expect(now.availableCents).toBe(checking.availableCents + 80_00);
      await moveOwn(hanaPage, checking.id, savings.id, now.availableCents - 30_00);
      await openStaffDispute(coraPage, hanaDispute);
      await coraPage.getByTestId("dispute-for-bank").click();
      const bankDialog = coraPage.getByTestId("dispute-bank-dialog");
      await expect(bankDialog.getByTestId("action-sentence")).toHaveText(`Take back the $80.00 provisional credit from checking ${checking.maskedNumber}: $30.00 is available now; $50.00 will be written off.`);
      await w.design(coraPage, "resolve for the credit union dialog");
      await bankDialog.getByTestId("action-reason").selectOption("transaction_authorized");
      await bankDialog.getByTestId("action-confirm").click();
      await expect(dialog(coraPage)).toHaveCount(0);
      await expect(coraPage.getByTestId("dispute-status")).toHaveText("Resolved for the credit union");
      await expect(coraPage.getByTestId("dispute-shortfall")).toHaveText("Shortfall written off $50.00");
      await expect(coraPage.locator("main")).toContainText("Taken back");
      await w.design(coraPage, "staff dispute, shortfall");
      // Never below zero.
      const after = await accountOf(hanaPage, "checking");
      expect([after.balanceCents, after.availableCents]).toEqual([0, 0]);
      const alert = await openNewest(hanaPage, "dispute_closed");
      await expect(alert.title).toHaveText("Dispute closed");
      await expect(alert.body).toContainText(`We took back $30.00 of the $80.00 provisional credit from your checking ${checking.maskedNumber}.`);
      await visit(hanaPage, `/disputes/${hanaDispute}`);
      await expect(hanaPage.getByTestId("member-dispute-outcome")).toHaveText("Closed: we found the payment correct. We took back $30.00 of the provisional credit.");
      expect(await hanaPage.locator("main").innerText()).not.toMatch(/shortfall|written off/i);
      await settle(hanaPage);
      await w.design(hanaPage, "member dispute, closed");
      await expectEmail(hana, /Dispute closed/);
      await hanaPage.close();
    });

    await w.step(S.noCredit, async () => {
      const ivyPage = await memberTab(ivy);
      const checking = await accountOf(ivyPage, "checking");
      const disputed = await submitDispute(ivyPage, checking.id, await referenceOf(ivyPage, checking.id, "billpay", 45_00), 45_00, "duplicate");
      await openStaffDispute(coraPage, disputed.id);
      await coraPage.getByTestId("dispute-for-member").click();
      const memberDialog = coraPage.getByTestId("dispute-member-dialog");
      await expect(memberDialog.getByTestId("action-sentence")).toHaveText(`Credit $45.00 to checking ${checking.maskedNumber}. This is final.`);
      await memberDialog.getByTestId("action-reason").selectOption("goodwill");
      await memberDialog.getByTestId("action-confirm").click();
      await expect(dialog(coraPage)).toHaveCount(0);
      await expect(coraPage.getByTestId("dispute-status")).toHaveText("Resolved for the member");
      const after = await accountOf(ivyPage, "checking");
      expect([after.balanceCents, after.availableCents]).toEqual([checking.balanceCents + 45_00, checking.availableCents + 45_00]);
      const alert = await openNewest(ivyPage, "dispute_resolved_member");
      await expect(alert.body).toHaveText(`$45.00 was credited to your checking ${checking.maskedNumber} for dispute ${disputed.reference}. This is final.`);
      await ivyPage.close();
    });

    await w.step(
      S.blocked,
      async () => {
        // Jo disputes the $30.00 sent to Avery: no reversal while it's open.
        const joPage = await memberTab(jo);
        const checking = await accountOf(joPage, "checking");
        joDispute = (await submitDispute(joPage, checking.id, ref.p2p30, 30_00, "wrong_amount")).id;
        await joPage.close();
        const joId = await findMember(coraPage, jo);
        await reversePage(coraPage, joId, ref.p2p30);
        await expect(coraPage.getByTestId("reverse-not-possible")).toBeVisible();
        await w.design(coraPage, "reverse, disputed");
        const refused = await requestReversal(coraPage, { reference: ref.p2p30, reason: "member_request" });
        expect([refused.status, reasonOf(refused)]).toEqual([409, "dispute_open"]);
        // Avery's reversed $40.00: no dispute.
        const averyPage = await memberTab(avery);
        const averyChecking = await accountOf(averyPage, "checking");
        const quote = await ask(averyPage, `/disputes/quote?${new URLSearchParams({ accountId: averyChecking.id, reference: ref.p2p40 })}`);
        expect([quote.json.data.disputable, quote.json.data.refusal]).toEqual([false, "reversed"]);
        const reversed = await ask(averyPage, "/disputes", "POST", { accountId: averyChecking.id, reference: ref.p2p40, reason: "not_authorized", amountCents: 40_00, description: "Not me." }, randomUUID());
        expect([reversed.status, reasonOf(reversed)]).toEqual([409, "reversed"]);
        await averyPage.close();
      },
      { expect: [api("/staff/reversals", 409), api("/disputes", 409)] },
    );
  });

  // ── K: the audit log ─────────────────────────────────────────────────
  await w.group([S.forMember], async () => {
    await w.step(
      S.audit,
      async () => {
        const samPage = await staffTab(sam);
        await expect(staffNav(samPage).getByRole("link")).toHaveText(["Home", "Members", "Audit log"]);
        await expect(samPage.getByTestId("staff-tool-audit")).toBeVisible();
        // Something of Sam's own: a member looked up.
        await ask(samPage, `/staff/members/${gilId}`);
        await staffNav(samPage).getByRole("link", { name: "Audit log" }).click();
        await expect(samPage).toHaveURL(/\/staff\/audit$/);
        await expect(samPage.getByTestId("audit-list")).toBeVisible();
        await expect(samPage.locator("main")).toContainText("Your own actions, newest first.");
        await expect(samPage.getByTestId("audit-actor-filter")).toBeDisabled();
        const actors = await samPage.getByTestId("audit-actor").allInnerTexts();
        expect(actors.length).toBeGreaterThan(0);
        expect(actors.filter((text) => !text.startsWith("Sam S."))).toEqual([]);
        await settle(samPage);
        await w.design(samPage, "audit log, support");
        // Another actor in the request: refused.
        const coraPage = await staffTab(cora);
        const choices = (await ask(coraPage, "/staff/audit/actors")).json.data as { actors: { id: string; name: string }[]; actions: { value: string; words: string }[] };
        const coraId = choices.actors.find(({ name }) => name.startsWith("Cora"))!.id;
        expect(choices.actors.length).toBeGreaterThanOrEqual(4);
        const own = (await ask(samPage, "/staff/audit/actors")).json.data as { actors: { name: string }[] };
        expect(own.actors.map(({ name }) => name)).toEqual([expect.stringMatching(/^Sam/)]);
        const refused = await ask(samPage, `/staff/audit?actor=${coraId}`);
        expect([refused.status, reasonOf(refused)]).toEqual([403, "actor_not_allowed"]);
        // The refusal and the views are in Sam's own log.
        await samPage.reload();
        await expect(samPage.getByTestId("audit-list")).toBeVisible();
        await expect(samPage.locator('[data-testid="audit-row"][data-action="audit.viewed"][data-outcome="failure"]').first()).toBeVisible();
        await samPage.close();

        // Compliance: everyone, and the filters.
        const gilNumber = ((await ask(coraPage, `/staff/members/${gilId}`)).json.data.member as { memberNumber: string }).memberNumber;
        await staffNav(coraPage).getByRole("link", { name: "Audit log" }).click();
        await expect(coraPage).toHaveURL(/\/staff\/audit$/);
        await expect(coraPage.getByTestId("audit-list")).toBeVisible();
        await expect(coraPage.getByTestId("audit-actor-filter")).toBeEnabled();
        await settle(coraPage);
        await w.design(coraPage, "audit log, compliance");
        await coraPage.getByTestId("audit-member").fill(gilNumber);
        await coraPage.getByTestId("audit-action-filter").selectOption("dispute.resolved");
        await coraPage.getByTestId("audit-outcome-filter").selectOption("success");
        // Audit times are real times, not the money clock: today in New York.
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
        await coraPage.getByTestId("audit-from").fill(today);
        await coraPage.getByTestId("audit-to").fill(today);
        await coraPage.getByTestId("audit-apply").click();
        await expect(coraPage).toHaveURL(/action=dispute\.resolved/);
        const rows = coraPage.getByTestId("audit-row");
        await expect(rows).toHaveCount(1);
        await expect(rows.getByTestId("audit-actor")).toHaveText("Cora S. · Compliance admin");
        await expect(rows.getByTestId("audit-outcome")).toHaveText("Success");
        await expect(rows.getByTestId("audit-hash")).toHaveAttribute("data-intact", "true");
        await settle(coraPage);
        await w.design(coraPage, "audit log, filtered");
        await rows.getByRole("button").first().click();
        const detail = rows.getByTestId("audit-detail");
        await expect(detail).toBeVisible();
        await expect(detail).toContainText(/IP address\s*203\.0\.113\.\d+/);
        await expect(detail).toContainText("User agent");
        expect(await detail.innerText()).not.toMatch(/never applied/);
        await w.design(coraPage, "audit log, detail");
        // The refusals of the reversal steps.
        await coraPage.getByTestId("audit-clear").click();
        await expect(coraPage).toHaveURL(/\/staff\/audit$/);
        await coraPage.getByTestId("audit-action-filter").selectOption("reversal.refused");
        await coraPage.getByTestId("audit-outcome-filter").selectOption("failure");
        await coraPage.getByTestId("audit-apply").click();
        await expect(coraPage).toHaveURL(/outcome=failure/);
        await expect(rows.first()).toBeVisible();
        expect(await rows.evaluateAll((items) => items.filter((item) => item.getAttribute("data-outcome") !== "failure" || item.getAttribute("data-action") !== "reversal.refused").length)).toBe(0);
        // Every view is in the log, Sam's refused one too.
        await coraPage.getByTestId("audit-action-filter").selectOption("audit.viewed");
        await coraPage.getByTestId("audit-outcome-filter").selectOption("");
        await coraPage.getByTestId("audit-apply").click();
        await expect(coraPage).toHaveURL(/action=audit\.viewed/);
        await expect(rows.filter({ hasText: "Sam S." }).first()).toBeVisible();
        await expect(rows.filter({ hasText: "Cora S." }).first()).toBeVisible();
        // A date that isn't one: in words under the field.
        await coraPage.getByTestId("audit-clear").click();
        await expect(coraPage).toHaveURL(/\/staff\/audit$/);
        await expect(coraPage.getByTestId("audit-action-filter")).toHaveValue("");
        await settle(coraPage);
        await coraPage.getByTestId("audit-from").fill(K);
        await coraPage.getByTestId("audit-to").fill(addDays(K, -1));
        await coraPage.getByTestId("audit-apply").click();
        await expect(coraPage.locator("#audit-to-helper-text")).toHaveText("From must be on or before To");
        await w.design(coraPage, "audit log, filter error");
        await coraPage.close();
      },
      { expect: [api("/staff/audit", 403)] },
    );
  });

  // ── K: inputs, keyboard, 320 px, signed out ──────────────────────────
  await w.group([S.teller], async () => {
    await w.step(
      S.inputs,
      async () => {
        // What a person can type into or choose on the page, by id (a
        // radio group by its name). Hidden copies MUI keeps for sizing
        // aren't inputs.
        const inputsOn = (page: Page) =>
          page
            .locator("main input, main textarea, main select")
            .evaluateAll((els) => [...new Set(els.filter((el) => el.getAttribute("aria-hidden") !== "true" && (el as HTMLInputElement).type !== "hidden").map((el) => el.id || el.getAttribute("name") || el.tagName.toLowerCase()))].sort());
        const leeId = await findMember(await staffTabFor(tara), lee);
        const gilChecking = acct.gil.id;
        const FILTERS = ["filter-direction", "filter-from", "filter-max", "filter-min", "filter-search", "filter-to", "filter-type"];
        const AUDIT = ["audit-action", "audit-actor", "audit-from", "audit-member", "audit-outcome", "audit-to"];
        const common = [
          ["/staff", []],
          ["/staff/members", ["member-query"]],
          [`/staff/members?q=Sixb`, ["member-query"]],
          [`/staff/members/${gilId}`, []],
          [`/staff/members/${gilId}/accounts/${gilChecking}`, FILTERS],
        ] as [string, string[]][];
        const byRole: [Staff, [string, string[]][]][] = [
          [
            tara,
            [
              ...common,
              [`/staff/members/${gilId}/holds/new?account=${gilChecking}`, ["account", "hold-account", "hold-amount", "hold-note", "hold-reason", "hold-until"]],
              [`/staff/members/${leeId}/reversals/new?reference=${ref.p2p20}`, ["reverse-note", "reverse-reason"]],
              ["/staff/reversals", []],
              [`/staff/reversals/${request1200}`, []],
              ["/staff/check-deposits", []],
              [`/staff/check-deposits/${eliDeposit}`, ["staff-amount", "staff-note", "staff-reason"]],
            ],
          ],
          [sam, [...common, ["/staff/audit", AUDIT]]],
          [
            cora,
            [
              ...common,
              [`/staff/members/${gilId}/holds/new?account=${gilChecking}`, ["account", "hold-account", "hold-amount", "hold-note", "hold-reason", "hold-until"]],
              [`/staff/members/${leeId}/reversals/new?reference=${ref.p2p20}`, ["reverse-note", "reverse-reason"]],
              ["/staff/reversals", []],
              ["/staff/reversals?view=all", []],
              [`/staff/reversals/${request1500}`, []],
              ["/staff/disputes", []],
              [`/staff/disputes/${gilDispute}`, []],
              [`/staff/disputes/${joDispute}`, []],
              ["/staff/check-deposits", []],
              [`/staff/check-deposits/${eliDeposit}`, ["staff-amount", "staff-note", "staff-reason"]],
              ["/staff/audit", AUDIT],
            ],
          ],
        ];
        const outside: string[] = [];
        for (const [who, pages] of byRole) {
          const page = await staffTabFor(who);
          for (const [route, allowed] of pages) {
            await visit(page, route);
            await expect(page.locator("main")).toBeVisible();
            await expect(page.locator('main .MuiSkeleton-root')).toHaveCount(0);
            await settle(page);
            for (const input of await inputsOn(page)) if (!allowed.includes(input) || FORBIDDEN_INPUT.test(input)) outside.push(`${who.role} ${route}: ${input}`);
          }
        }
        expect(outside).toEqual([]);
        // A balance in a staff request: an unknown field.
        const coraPage = await staffTabFor(cora);
        const taraPage = await staffTabFor(tara);
        const withBalance = [
          await requestReversal(coraPage, { reference: ref.p2p20, reason: "posted_in_error", balanceCents: 1_000_00 }),
          await ask(coraPage, `/staff/disputes/${joDispute}/resolve`, "POST", { outcome: "member", reason: "goodwill", balanceCents: 1_000_00 }, randomUUID()),
          await ask(coraPage, `/staff/disputes/${joDispute}/provisional-credit`, "POST", { reason: "member_history", balanceCents: 1_000_00 }, randomUUID()),
          await ask(taraPage, `/staff/members/${gilId}/holds`, "POST", { accountId: gilChecking, amountCents: 1_00, reason: "account_review", balanceCents: 1_000_00 }, randomUUID()),
        ];
        expect(withBalance.map(({ status }) => status)).toEqual([400, 400, 400, 400]);
        for (const answer of withBalance) expect(JSON.stringify(answer.json)).toMatch(/balanceCents/);
        // Nothing moved: Jo's dispute is as it was, Lee's transfer still reversible.
        expect(((await ask(coraPage, `/staff/disputes/${joDispute}`)).json.data.dispute as { status: string }).status).toBe("submitted");
        expect(((await ask(coraPage, `/staff/reversals/quote?reference=${ref.p2p20}`)).json.data as { reversible: boolean }).reversible).toBe(true);
      },
      { expect: [api("/staff/reversals", 400), api("/staff/disputes/[id]/resolve", 400), api("/staff/disputes/[id]/provisional-credit", 400), api(`${MEMBER}/holds`, 400)] },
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
      // A reversal: Lee's $20.00 to Mo, from the history.
      const taraPage = await staffTabFor(tara);
      const leeId = await findMember(taraPage, lee);
      const leeChecking = ((await ask(taraPage, `/staff/members/${leeId}`)).json.data.accounts as AccountRow[]).find(({ type }) => type === "checking")!;
      await staffHistory(taraPage, leeId, leeChecking.id);
      const tara_ = keys(taraPage);
      await tara_.press('a "Reverse transaction"');
      await expectTitle(taraPage, "Reverse transaction");
      await expect(taraPage.getByTestId("reverse-reason")).toBeVisible();
      await settle(taraPage);
      await tara_.tabTo("reverse-reason");
      await taraPage.keyboard.type("Member");
      await expect(taraPage.getByTestId("reverse-reason")).toHaveValue("member_request");
      await tara_.tabTo("reverse-note");
      await taraPage.keyboard.type("Lee asked to take it back; Mo agreed on the phone");
      await tara_.press('button "Review"');
      await expect(dialog(taraPage).getByRole("button", { name: "Cancel" })).toBeFocused();
      await tara_.press('button "Reverse transaction"');
      await expect(taraPage).toHaveURL(/\/staff\/reversals\/[^/?]+\?done=posted$/);
      await expect(taraPage.getByTestId("reversal-status")).toHaveText("Posted");
      // An approval: Fay's $1,000.00, requested by the teller.
      const requested = await requestReversal(taraPage, { reference: ref.fay1000, reason: "member_request" });
      expect(requested.status, requested.json.description).toBe(202);
      const coraPage = await staffTabFor(cora);
      await openRequest(coraPage, (requested.json.data.request as { id: string }).id);
      const cora_ = keys(coraPage);
      await cora_.press('button "Approve"');
      await expect(dialog(coraPage).getByRole("button", { name: "Cancel" })).toBeFocused();
      await cora_.tabTo("action-note");
      await coraPage.keyboard.type("Checked with the member");
      await cora_.press('button "Approve"');
      await expect(dialog(coraPage)).toHaveCount(0);
      await expect(coraPage.getByTestId("reversal-status")).toHaveText("Posted");
      // A member's dispute: Kai's $35.00 bill payment.
      const kaiPage = await memberTab(kai);
      const kaiChecking = await accountOf(kaiPage, "checking");
      await openHistory(kaiPage, kaiChecking.id);
      const kai_ = keys(kaiPage);
      await kai_.press('a "Dispute this transaction"');
      await expectTitle(kaiPage, "Dispute this transaction");
      await expect(kaiPage.getByTestId("dispute-amount")).toHaveValue("35.00");
      await settle(kaiPage);
      await kai_.tabTo("dispute-reason");
      await kaiPage.keyboard.press("Space");
      await expect(kaiPage.locator("#dispute-reason")).toBeChecked();
      await kai_.tabTo("dispute-amountCents");
      await kai_.tabTo("dispute-description");
      await kaiPage.keyboard.type("I paid this bill once, by phone, the day before.");
      await kai_.press('button "Review"');
      await expectTitle(kaiPage, "Review your dispute");
      await settle(kaiPage);
      await kai_.press('button "Submit dispute"');
      await expectTitle(kaiPage, "Dispute received");
      const kaiDispute = (await kaiPage.getByRole("link", { name: "View the dispute" }).getAttribute("href"))!.split("/").pop()!;
      // A staff resolution.
      await openStaffDispute(coraPage, kaiDispute);
      await cora_.press('button "Resolve for the credit union"');
      await expect(dialog(coraPage).getByRole("button", { name: "Cancel" })).toBeFocused();
      await cora_.tabTo("action-reason");
      await coraPage.keyboard.type("No error");
      await expect(coraPage.getByTestId("action-reason")).toHaveValue("no_error_found");
      await cora_.tabTo("action-note");
      await coraPage.keyboard.type("The biller has one payment on file");
      await cora_.press('button "Resolve for the credit union"');
      await expect(dialog(coraPage)).toHaveCount(0);
      await expect(coraPage.getByTestId("dispute-status")).toHaveText("Resolved for the credit union");
      // The audit filters.
      await visit(coraPage, "/staff/audit");
      await expect(coraPage.getByTestId("audit-list")).toBeVisible();
      await settle(coraPage);
      await cora_.tabTo("audit-outcome");
      await coraPage.keyboard.type("Refused");
      await expect(coraPage.getByTestId("audit-outcome-filter")).toHaveValue("failure");
      await cora_.press('button "Apply"');
      await expect(coraPage).toHaveURL(/outcome=failure/);
      await expect(coraPage.getByTestId("audit-row").first()).toBeVisible();
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
      await kaiPage.close();
    });

    await w.step(S.narrow, async () => {
      const at = (on: Page, what: string) => w.design(on, `320 px, ${what}`);
      const narrow = async (page: Page) => page.setViewportSize({ width: 320, height: 640 });
      const maxPage = await memberTab(max);
      await narrow(maxPage);
      const maxChecking = await accountOf(maxPage, "checking");
      const bill = await referenceOf(maxPage, maxChecking.id, "billpay", 5_000_00);
      // The member's dispute of the largest payment, every page of it.
      await visit(maxPage, "/accounts");
      await expect(maxPage.getByTestId("your-disputes")).toBeVisible();
      await settle(maxPage);
      await at(maxPage, "accounts with your disputes");
      await openHistory(maxPage, maxChecking.id);
      await at(maxPage, "history with disputable rows");
      await visit(maxPage, `/accounts/${maxChecking.id}/dispute?reference=${bill}`);
      await expect(maxPage.getByTestId("dispute-amount")).toHaveValue("5000.00");
      await settle(maxPage);
      await at(maxPage, "dispute form");
      await maxPage.getByLabel("I didn't make or allow it").check();
      await maxPage.getByTestId("dispute-description").fill("A long description of a payment I never made to a biller I have never used, written in my own words for the staff to read.");
      await maxPage.getByTestId("dispute-review").click();
      await expectTitle(maxPage, "Review your dispute");
      await settle(maxPage);
      await at(maxPage, "dispute review");
      await maxPage.getByTestId("dispute-submit").click();
      await expectTitle(maxPage, "Dispute received");
      await settle(maxPage);
      await at(maxPage, "dispute received");
      const maxDispute = (await maxPage.getByRole("link", { name: "View the dispute" }).getAttribute("href"))!.split("/").pop()!;
      await visit(maxPage, "/disputes");
      await expect(maxPage.getByTestId("member-dispute")).toHaveCount(1);
      await settle(maxPage);
      await at(maxPage, "member disputes");
      await visit(maxPage, `/disputes/${maxDispute}`);
      await expect(maxPage.getByTestId("member-dispute-status")).toBeVisible();
      await settle(maxPage);
      await at(maxPage, "member dispute");
      const withdraw = maxPage.getByTestId("member-dispute-withdraw");
      await withdraw.click();
      await expect(dialog(maxPage)).toBeVisible();
      await at(maxPage, "withdraw dialog");
      await dialog(maxPage).getByRole("button", { name: "Keep dispute" }).click();

      // Staff: the reversal of $25,000.00 and the dispute of $5,000.00.
      const taraPage = await staffTabFor(tara);
      await narrow(taraPage);
      const maxId = await findMember(taraPage, max);
      const maxSavings = (await accountOf(maxPage, "savings")).id;
      await staffHistory(taraPage, maxId, maxSavings);
      await at(taraPage, "member account with reversible rows");
      await reversePage(taraPage, maxId, ref.max25000);
      await at(taraPage, "reverse transaction");
      await taraPage.getByTestId("reverse-reason").selectOption("suspected_fraud");
      await taraPage.getByTestId("reverse-note").fill("A long note for staff about why the largest transfer should be reversed today");
      await taraPage.getByTestId("reverse-review").click();
      await expect(dialog(taraPage).getByTestId("reverse-line")).toHaveCount(2);
      await at(taraPage, "reverse, confirm");
      await dialog(taraPage).getByTestId("reverse-confirm").click();
      await expect(taraPage.getByTestId("reversal-status")).toHaveText("Waiting");
      await settle(taraPage);
      await at(taraPage, "reversal waiting");
      await visit(taraPage, "/staff/reversals");
      await expect(taraPage.getByTestId("reversal-row").first()).toBeVisible();
      await settle(taraPage);
      await at(taraPage, "reversals, teller");
      const coraPage = await staffTabFor(cora);
      await narrow(coraPage);
      await visit(coraPage, "/staff/reversals");
      await expect(coraPage.locator(`[data-testid="reversal-row"][data-reference="${ref.max25000}"]`)).toBeVisible();
      await settle(coraPage);
      await at(coraPage, "reversals, queue");
      await coraPage.locator(`[data-testid="reversal-row"][data-reference="${ref.max25000}"]`).getByRole("link").click();
      await expect(coraPage.getByTestId("reversal-approve")).toBeVisible();
      await settle(coraPage);
      await at(coraPage, "reversal waiting, approver");
      await coraPage.getByTestId("reversal-approve").click();
      await expect(dialog(coraPage)).toBeVisible();
      await at(coraPage, "approve dialog");
      await dialog(coraPage).getByRole("button", { name: "Cancel" }).click();
      await coraPage.getByTestId("reversal-reject").click();
      await expect(dialog(coraPage)).toBeVisible();
      await at(coraPage, "reject dialog");
      await dialog(coraPage).getByRole("button", { name: "Cancel" }).click();
      await visit(coraPage, "/staff/disputes");
      await expect(coraPage.getByTestId("dispute-row").first()).toBeVisible();
      await settle(coraPage);
      await at(coraPage, "disputes queue");
      await openStaffDispute(coraPage, maxDispute);
      await at(coraPage, "staff dispute");
      for (const [button, name] of [
        ["dispute-credit", "provisional credit dialog"],
        ["dispute-for-member", "resolve for the member dialog"],
        ["dispute-for-bank", "resolve for the credit union dialog"],
      ]) {
        await coraPage.getByTestId(button).click();
        await expect(dialog(coraPage)).toBeVisible();
        await at(coraPage, name);
        await dialog(coraPage).getByRole("button", { name: "Cancel" }).click();
        await expect(dialog(coraPage)).toHaveCount(0);
      }
      await openStaffDispute(coraPage, hanaDispute);
      await at(coraPage, "staff dispute, shortfall");
      await visit(coraPage, "/staff/audit");
      await expect(coraPage.getByTestId("audit-list")).toBeVisible();
      await settle(coraPage);
      await at(coraPage, "audit log");
      await coraPage.getByTestId("audit-row").first().getByRole("button").first().click();
      await expect(coraPage.getByTestId("audit-detail").first()).toBeVisible();
      await at(coraPage, "audit log, detail");
      await maxPage.close();
    });

    await w.step(
      S.signedOut,
      async () => {
        // Staff: signed out, Back shows nothing.
        const coraPage = await staffTabFor(cora);
        await openStaffDispute(coraPage, gilDispute);
        await coraPage.getByRole("button", { name: "Sign out", exact: true }).click();
        await expect(coraPage).toHaveURL(/\/staff\/sign-in$/);
        await ready(coraPage);
        for (let i = 0; i < 2; i++) {
          await coraPage.goBack();
          await ready(coraPage);
          await expect(coraPage).toHaveURL(/\/staff\/sign-in/);
          const seen = await coraPage.content();
          expect(["Gil S.", gilDisputeRef, "Velmorra Electric says"].filter((text) => seen.includes(text))).toEqual([]);
        }
        for (const route of ["/staff/reversals", `/staff/reversals/${request1200}`, "/staff/disputes", `/staff/disputes/${gilDispute}`, "/staff/audit"]) {
          await visit(coraPage, route);
          await expect(coraPage).toHaveURL(/\/staff\/sign-in/);
        }
        // A member: no staff page or route.
        const gilPage = await memberTab(gil);
        for (const route of ["/staff/reversals", "/staff/disputes", "/staff/audit"]) {
          await visit(gilPage, route);
          await expect(gilPage).toHaveURL(/\/staff\/sign-in/);
        }
        const asMember = [
          await ask(gilPage, "/staff/reversals"),
          await ask(gilPage, `/staff/reversals/${request1200}`),
          await ask(gilPage, `/staff/reversals/quote?reference=${ref.p2p20}`),
          await ask(gilPage, "/staff/disputes"),
          await ask(gilPage, `/staff/disputes/${gilDispute}`),
          await ask(gilPage, "/staff/audit"),
          await ask(gilPage, "/staff/audit/actors"),
          await requestReversal(gilPage, { reference: ref.p2p20, reason: "posted_in_error" }),
          await ask(gilPage, `/staff/disputes/${gilDispute}/resolve`, "POST", { outcome: "member", reason: "goodwill" }, randomUUID()),
        ];
        expect(asMember.map(({ status }) => status)).toEqual(asMember.map(() => 401));
        // Another member's dispute, and one that doesn't exist.
        for (const id of [hanaDispute, "aaaaaaaaaaaaaaaa"]) {
          await visit(gilPage, `/disputes/${id}`);
          await expect(gilPage.getByTestId("not-found")).toBeVisible();
          expect((await ask(gilPage, `/disputes/${id}`)).status).toBe(404);
          expect((await ask(gilPage, `/disputes/${id}/withdraw`, "POST", {}, randomUUID())).status).toBe(404);
        }
        await w.design(gilPage, "dispute not found");
        // The member signed out: Back shows nothing of the dispute.
        await visit(gilPage, `/disputes/${gilDispute}`);
        await expect(gilPage.getByTestId("member-dispute-status")).toBeVisible();
        await settle(gilPage);
        await signOut(gilPage);
        for (let i = 0; i < 2; i++) {
          await gilPage.goBack();
          await ready(gilPage);
          await expect(gilPage).toHaveURL(/\/sign-in/);
          const seen = await gilPage.content();
          expect([gilDisputeRef, "Velmorra Electric says"].filter((text) => seen.includes(text))).toEqual([]);
        }
        await gilPage.close();
      },
      {
        expect: [
          api("/staff/reversals", 401),
          api("/staff/reversals/[id]", 401),
          api("/staff/reversals/quote", 401),
          api("/staff/disputes", 401),
          api("/staff/disputes/[id]", 401),
          api("/staff/disputes/[id]/resolve", 401),
          api("/staff/audit", 401),
          api("/staff/audit/actors", 401),
          api("/disputes/[id]", 404),
          api("/disputes/[id]/withdraw", 404),
          api("/members/me", 401),
          api("/auth/refresh", 401),
          api("/disputes/[id]", 401),
        ],
      },
    );
  });

  w.finish();
});
