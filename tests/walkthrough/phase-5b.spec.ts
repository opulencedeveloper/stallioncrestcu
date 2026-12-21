import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import mongoose from "mongoose";
import sharp from "sharp";
import { StaffRole } from "@/lib/server/staff/enum";
import { formatDate, formatLongDate, formatMonth } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { assertTestDatabase } from "../support/db-guard";
import { openAccount, openAccounts, rowsOn } from "./account-actions";
import { expectHome, focusStop, memberNav, ready, requestsDuring, signOut, submitSignIn, visit, type FocusStop } from "./actions";
import { addDays, dateOf, holidayMonday, link, runAllJobs, WORKS } from "./external-actions";
import { emailsTo } from "./mailbox";
import { openNewest } from "./notification-actions";
import { addPayee, ELECTRIC, setClock } from "./payment-actions";
import { Authenticator, confirmSetup, enterCode, recoveryCodes, submitStaffSignIn } from "./security-actions";
import { settle, Walkthrough } from "./support";
import { expectTitle } from "./transfer-actions";

// Phase 5B browser walkthrough (PROJECT_SPEC.md, architecture.md §10): the
// share certificate (D60-D62), mobile check deposit with the sample check
// (D63-D65) and the staff review of check deposits (D66). Runs after 5A,
// whose clock ends on January 10 of the year after its holiday year. Its
// members are made here, on the day their story starts
// (npm run db:walkthrough-member), and its staff by npm run
// db:walkthrough-staff (first sign-in sets up two-step sign-in).
//
// Timeline (Y = 5A's year + 1): F = the first Monday of February Y, t0 =
// F - 14 days, M = t0 one year later (the maturity of the certificates
// opened at t0). A: steps 1-5 from t0 to F 09:00. B: deposits, steps 8-15,
// F to F + 2. C, D: keyboard and 320 px at F + 3. E: M - 30 (step 16, the
// notice of step 6), M (steps 6 and 7), M + 3 (the grace close). F: step 19.

const S = {
  open: "Open a certificate from savings: rate 3.50% and APY 3.56%, the maturity date and the penalty in dollars on the review; under $500.00 and over the available balance refused in plain words; the terms box required; a double press opens one; both balances move by exactly the amount; both histories; a notification",
  page: "The certificate page shows its details; no certificate in any transfer, bill pay, schedule or deposit picker; a transfer to or from it by API is refused",
  choice: "Change the maturity choice",
  interest: "Day by day, Interest earned this month, not yet paid matches the hand-worked figure; on the 1st interest is posted to the certificate, in its history, statement and a notification",
  closeEarly: "Close early: the dialog's interest, penalty and amount; exactly those amounts arrive; closed at $0.00, still listed as closed with its statement",
  renew: "30 days before maturity the notice comes (notification and email); at maturity the certificate renews at that day's rate; closing in the grace period costs no penalty",
  payOut: "A certificate set to move the money matures: the final interest, the money arrives in checking, the certificate is closed",
  sample: "Download the check, front and back: PNG images, no watermark (owner, 2026-12-21), nothing that says demo, no Stallion Crest routing number on the page",
  refusals: "Deposit refusals: a text file named .jpg, a GIF, an image over 2 MB, over 4000 px, an amount over $5,000.00, over $10,000.00 in a day; plain messages, nothing submitted",
  deposit: "Deposit a check to checking: previews, review, submit; Submitted; the available balance unchanged; a notification",
  queue: "Staff sign in as a teller (two-step sign-in); the queue shows the deposit with the count; opening it claims it; a second teller sees it read only; a support user can't open the queue; the served image has no metadata; another member gets not found for the deposit and its images",
  reject: "The reviewer types a different amount: approving is refused; rejected with a reason; the member sees the reason, not the note, with a notification and an email; no money moved; the day's limit is back",
  approve: "A new deposit approved: one journal, two holds with their dates, the available and current balances shown correctly; a notification and an email; a double press approves once",
  release: "The clock moves: on the next business day $275.00 is available, on the second the rest; the check is collected (CHECK_CLEARING back to zero)",
  duplicate: "The same image in a second deposit shows the duplicate warning to staff, with a link to the other deposit",
  retention: "30 days after the decision the images are gone and both pages say so; the deposit's details stay",
  keyboard: "Keyboard only: open a certificate, deposit a check and the staff review, focus always visible",
  narrow: "320 px wide with the largest amounts and the longest names, member and staff pages: nothing is cut off",
  signedOut: "After sign-out nothing of the member's or the staff member's shows; another member's certificate and deposit are not found",
} as const;

const api = (route: string, status: number | string) => ({ path: `/api/v1${route}`, status });
const FOOTER = "Student project. Not a real financial institution.";
const RATE_BPS = 350;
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
interface AccountRow {
  id: string;
  type: string;
  maskedNumber: string;
  balanceCents: number;
  availableCents: number;
  status: string;
}
interface Answer {
  status: number;
  json: { description?: string; data: Record<string, unknown> };
}

const daysIn = (year: number) => (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365);
const dollars = (cents: number) => formatCents(cents);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const monthName = (month: string) => formatMonth(month).split(" ")[0];

// Hand-worked certificate interest (D57 at the certificate's rate, D62):
// each day's accrual in millionths of a dollar from that day's ending
// balance, the month posted on the run of the 1st (or later), rounded
// down, the rest carried. Driven by the days the jobs really ran.
class Hand {
  balanceCents: number;
  carry = 0;
  private next: string;
  private readonly accrued = new Map<string, number>();
  private readonly posted = new Set<string>();
  readonly postings: { month: string; on: string; cents: number }[] = [];

  constructor(cents: number, openedOn: string) {
    this.balanceCents = cents;
    this.next = openedOn;
  }

  accrueBefore(day: string) {
    while (this.next < day) {
      const month = this.next.slice(0, 7);
      this.accrued.set(month, (this.accrued.get(month) ?? 0) + Math.floor((this.balanceCents * RATE_BPS) / daysIn(Number(this.next.slice(0, 4)))));
      this.next = addDays(this.next, 1);
    }
  }

  postBefore(day: string) {
    for (const month of [...this.accrued.keys()].sort()) {
      if (month >= day.slice(0, 7) || this.posted.has(month)) continue;
      const total = this.accrued.get(month)! + this.carry;
      const cents = Math.floor(total / 10_000);
      this.carry = total - cents * 10_000;
      this.balanceCents += cents;
      this.posted.add(month);
      this.postings.push({ month, on: day, cents });
    }
  }

  // A run of the jobs on that day: accruals through yesterday, then the
  // months that are over.
  run(day: string) {
    this.accrueBefore(day);
    this.postBefore(day);
  }

  // What the page shows after the day's run: this month's accruals so far
  // plus the carry, rounded down.
  earnedThisMonth(day: string) {
    return Math.floor(((this.accrued.get(day.slice(0, 7)) ?? 0) + this.carry) / 10_000);
  }

  // The final posting: every accrual not paid yet plus the carry.
  final() {
    let total = this.carry;
    for (const [month, micros] of this.accrued) if (!this.posted.has(month)) total += micros;
    const cents = Math.floor(total / 10_000);
    return { cents, notPaidMicros: total - cents * 10_000 };
  }
}

// D62: 90 days of interest on the term's starting balance, 365 days.
const penaltyOf = (startCents: number) => Math.floor((startCents * RATE_BPS * 90) / (10_000 * 365));

// Read only, in the walkthrough database: an internal account's balance.
async function glBalance(code: string) {
  const database = process.env.MONGODB_WALKTHROUGH_DB_NAME;
  assertTestDatabase(database, "_walkthrough");
  const client = new mongoose.mongo.MongoClient(process.env.MONGODB_URI!);
  try {
    const account = await client.db(database).collection("accounts").findOne({ kind: "internal", glCode: code });
    return (account?.balanceCents as number | undefined) ?? 0;
  } finally {
    await client.close();
  }
}

test("phase 5b walkthrough", async ({ browser }, info) => {
  test.setTimeout(90 * 60_000);
  const viewport = info.project.use.viewport!;
  let lastAddress = 120;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "5B", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));
  const files = path.join("test-results", "walkthrough-files", info.project.name);
  fs.rmSync(files, { recursive: true, force: true });
  fs.mkdirSync(files, { recursive: true });

  // ── Dates ────────────────────────────────────────────────────────────
  const year = Number(holidayMonday().slice(0, 4)) + 1;
  const F = (() => {
    for (let date = `${year}-02-01`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const f = (offset: number) => addDays(F, offset);
  const t0 = addDays(F, -14);
  const M = `${year + 1}${t0.slice(4)}`;
  const graceEnd = addDays(M, 9);
  // February's first week and M's month have no holiday that matters here:
  // F to F + 3 are Monday to Thursday, business days.
  expect(new Date(`${F}T00:00:00Z`).getUTCDay()).toBe(1);

  // Every run of the jobs is recorded: the hand-worked interest follows them.
  const runDays: string[] = [];
  const jobs = (date: string, time = "06:00") => {
    setClock(date, time);
    runAllJobs();
    runDays.push(date);
  };

  // ── People ───────────────────────────────────────────────────────────
  const person = (firstName: string, lastName: string, checking: number, savings: number): Member => ({
    firstName,
    lastName,
    email: `${firstName.toLowerCase().replace(/[^a-z]/g, "")}.fiveb@example.com`,
    password: randomUUID(),
    deposits: { checking, savings },
  });
  const create = (who: Member) =>
    execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  const cleo = person("Cleo", "Fiveb", 1_000_00, 20_000_00);
  const eli = person("Eli", "Fiveb", 1_000_00, 5_000_00);
  const fay = person("Fay", "Fiveb", 1_000_00, 5_000_00);
  const gus = person("Gus", "Fiveb", 2_000_00, 1_000_00);
  const hal = person("Hal", "Fiveb", 1_000_00, 1_000_00);
  const ida = person("Ida", "Fiveb", 1_000_00, 1_000_00);
  const kit = person("Kit", "Fiveb", 1_000_00, 2_000_00);
  const max = { ...person("Maximiliana-Josephine", "Van der Westhuizen-Okonkwo", 400_00, 99_999_999_99), email: "maximiliana.fiveb@example.com" };
  const staffPeople: Staff[] = [
    { role: StaffRole.Teller, name: "Tess Fiveb" },
    { role: StaffRole.Teller, name: "Theo Fiveb" },
    { role: StaffRole.Support, name: "Sid Fiveb" },
  ].map((each) => ({ ...each, email: `${each.name.split(" ")[0].toLowerCase()}.fiveb.staff@example.com`, password: randomUUID() }));
  const [tess, theo, sid] = staffPeople;
  const apps = new Map<string, Authenticator>();

  // ── Helpers ──────────────────────────────────────────────────────────
  const signIn = async (page: Page, who: Member) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, who.password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
  };
  // The API, as this browser asks it (member or staff: the same CSRF cookie).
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
  // Raw bytes up, as the deposit page sends a photo.
  const upload = (page: Page, side: "front" | "back", base64: string) =>
    page.evaluate(
      async ({ side, base64 }) => {
        const token = document.cookie.split("; ").find((part) => /^(__Host-)?sc_csrf=/.test(part))?.split("=")[1] ?? "";
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const answer = await fetch(`/api/v1/check-deposits/images?side=${side}`, { method: "POST", headers: { "X-CSRF-Token": decodeURIComponent(token) }, body: bytes });
        const text = await answer.text();
        return { status: answer.status, json: (text ? JSON.parse(text) : { data: {} }) as { description?: string; data: Record<string, unknown> } };
      },
      { side, base64 },
    );
  // Bytes down, with the headers that matter.
  const download = (page: Page, route: string) =>
    page.evaluate(async (route) => {
      const answer = await fetch(route);
      const bytes = new Uint8Array(await answer.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return { status: answer.status, base64: btoa(binary), headers: Object.fromEntries(["cache-control", "x-content-type-options", "content-disposition", "content-type"].map((name) => [name, answer.headers.get(name) ?? ""])) };
    }, route);
  const accountsOf = async (page: Page) => (await ask(page, "/accounts")).json.data.accounts as AccountRow[];
  const accountOf = async (page: Page, type: string) => (await accountsOf(page)).find((account) => account.type === type && account.status === "open")!;
  const expectEmail = async (who: { email: string }, subject: RegExp, count = 1) => {
    await expect.poll(async () => (await emailsTo(who.email)).filter((message) => subject.test(message.subject)).length, { message: String(subject) }).toBe(count);
    const [message] = (await emailsTo(who.email)).filter((item) => subject.test(item.subject));
    expect(message.text.trim().endsWith(FOOTER)).toBe(true);
    expect(/demo/i.test(`${message.subject} ${message.text}`)).toBe(false);
    return message;
  };
  const row = (rows: string[], memo: string) => {
    const found = rows.filter((text) => text.split(" | ")[1] === memo);
    expect(found, memo).toHaveLength(1);
    const [date, , direction, amount, balance] = found[0].split(" | ");
    return { date, direction, amount, balance };
  };
  const title = (page: Page) => page.getByRole("heading", { level: 1 });

  // A member's certificates, from the accounts list (newest last).
  const openCertificatePage = async (page: Page, index = 0) => {
    await openAccounts(page);
    await page.getByTestId("account-certificate").nth(index).getByRole("link").click();
    await expect(page).toHaveURL(/\/accounts\/[a-z2-9]{20}$/);
    await expect(title(page)).toHaveText(/^Certificate ••••\d{4}/);
    await expect(page.getByTestId("certificate-details")).toBeVisible();
    await expect(page.getByTestId("transactions-shown").or(page.getByTestId("transactions-empty"))).toBeVisible();
    await settle(page);
    return new URL(page.url()).pathname.split("/").pop()!;
  };
  const reloadPage = async (page: Page) => {
    await page.reload();
    await ready(page);
    await expect(page.getByTestId("certificate-details")).toBeVisible();
    await settle(page);
  };
  const choose = async (page: Page, select: string, text: string) => {
    const option = page.locator(`${select} option`, { hasText: text });
    await page.locator(select).selectOption((await option.first().getAttribute("value"))!);
  };
  const startCertificate = async (page: Page) => {
    await openAccounts(page);
    await page.getByTestId("open-certificate").click();
    await expectTitle(page, "Open a certificate");
    await expect(page.locator("#certificate-amountCents")).toBeVisible();
    await settle(page);
  };
  const certificateDetails = async (page: Page, amount: string, from: "Checking" | "Savings", action: "renew" | "move", to?: "Checking" | "Savings") => {
    await page.locator("#certificate-amountCents").fill(amount);
    await choose(page, "#certificate-fromAccountId", from);
    await page.getByRole("radio", { name: action === "renew" ? "Renew for another 12 months" : "Move the money to" }).check();
    if (to) await choose(page, "#certificate-toAccountId", to);
    await page.getByTestId("certificate-review").click();
  };
  const openCertificateByApi = async (page: Page, amountCents: number, maturity: { action: "renew" | "move"; toAccountId?: string }) => {
    const savings = await accountOf(page, "savings");
    const answer = await ask(page, "/certificates", "POST", { fromAccountId: savings.id, amountCents, maturity, termsAccepted: true }, randomUUID());
    expect(answer.status, answer.json.description).toBe(201);
    return (answer.json.data.certificate as { id: string }).id;
  };

  // ── Check images ─────────────────────────────────────────────────────
  const save = (name: string, bytes: Buffer) => {
    const file = path.join(files, name);
    fs.writeFileSync(file, bytes);
    return file;
  };
  const openDeposit = async (page: Page) => {
    await memberNav(page).getByRole("link", { name: "Move money" }).click();
    await expectTitle(page, "Move money");
    await page.getByTestId("choose-deposit-check").click();
    await expectTitle(page, "Deposit a check");
    await expect(page.locator("#deposit-amountCents")).toBeVisible();
    await settle(page);
  };
  // The sample check, as the member downloads it: front and back files.
  const getSample = async (page: Page, amount: string, name: string) => {
    await page.locator("#sample-amount").fill(amount);
    const sides: Record<"front" | "back", { file: string; bytes: Buffer; suggested: string }> = {} as never;
    for (const side of ["front", "back"] as const) {
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`sample-${side}`).click()]);
      const bytes = fs.readFileSync((await file.path())!);
      sides[side] = { file: save(`${name}-${side}.png`, bytes), bytes, suggested: file.suggestedFilename() };
    }
    return sides;
  };
  const choosePhoto = async (page: Page, side: "front" | "back", file: string | { name: string; mimeType: string; buffer: Buffer }) => {
    await page.getByTestId(`${side}-input`).setInputFiles(file);
  };
  const addPhoto = async (page: Page, side: "front" | "back", file: string) => {
    const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/check-deposits/images");
    await choosePhoto(page, side, file);
    expect((await answer).status()).toBe(201);
    await expect(page.getByTestId(`${side}-preview`)).toBeVisible();
    await expect(page.getByTestId(`${side}-preview`)).toHaveAccessibleName(`Your photo of the ${side} of the check`);
  };
  const photoError = (page: Page, side: "front" | "back") => page.locator(`#deposit-${side === "front" ? "frontImageId" : "backImageId"}-error`);
  // Details, review and submit. Returns the deposit's id.
  const depositCheck = async (page: Page, account: "Checking" | "Savings", amount: string, front: string, back: string, beforeSubmit?: () => Promise<void>) => {
    await choose(page, "#deposit-accountId", account);
    await page.locator("#deposit-amountCents").fill(amount);
    await addPhoto(page, "front", front);
    await addPhoto(page, "back", back);
    await page.getByTestId("deposit-review").click();
    await expectTitle(page, "Review your deposit");
    await settle(page);
    await beforeSubmit?.();
    await page.getByTestId("deposit-submit").click();
    await expectTitle(page, "Deposit submitted");
    await expect(page.getByTestId("deposit-done")).toHaveText("Submitted. We'll tell you when it's reviewed. Your available balance doesn't change until then.");
    await settle(page);
    return (await page.locator("main").getByRole("link", { name: "View this deposit" }).getAttribute("href"))!.split("/").pop()!;
  };
  const openMemberDeposit = async (page: Page, id: string) => {
    await visit(page, `/move-money/check-deposits/${id}`);
    await expect(page.getByTestId("deposit-steps")).toBeVisible();
    await settle(page);
  };

  // ── Staff ────────────────────────────────────────────────────────────
  const staffFirstSignIn = async (page: Page, who: Staff) => {
    await visit(page, "/staff/sign-in");
    expect((await submitStaffSignIn(page, who.email, who.password)).status()).toBe(200);
    await expect(page).toHaveURL(/\/staff\/setup-mfa$/);
    await ready(page);
    await page.getByRole("button", { name: "Show the QR code" }).click();
    await expect(page.getByTestId("mfa-qr")).toBeVisible();
    const app = new Authenticator(await page.getByTestId("mfa-key").innerText());
    apps.set(who.email, app);
    await confirmSetup(page, await app.next(page));
    await recoveryCodes(page);
    await page.getByRole("button", { name: "Continue to staff home" }).click();
    await expect(page).toHaveURL(/\/staff$/);
    await expect(page.getByTestId("staff-greeting")).toHaveText(`Welcome, ${who.name}`);
    await ready(page);
  };
  const staffSignIn = async (page: Page, who: Staff) => {
    await visit(page, "/staff/sign-in");
    expect((await submitStaffSignIn(page, who.email, who.password)).status()).toBe(200);
    await expect(page).toHaveURL(/\/staff\/mfa$/);
    await ready(page);
    expect((await enterCode(page, await apps.get(who.email)!.next(page), STAFF_MFA_API)).status()).toBe(200);
    await expect(page).toHaveURL(/\/staff$/);
    await expect(page.getByTestId("staff-greeting")).toHaveText(`Welcome, ${who.name}`);
    await ready(page);
  };
  const staffTab = async (who: Staff) => {
    const page = await newTab();
    if (apps.has(who.email)) await staffSignIn(page, who);
    else await staffFirstSignIn(page, who);
    return page;
  };
  const depositsItem = (page: Page) => page.getByTestId("staff-nav-deposits");
  const openQueue = async (page: Page) => {
    await depositsItem(page).click();
    await expect(page).toHaveURL(/\/staff\/check-deposits$/);
    await expect(page.getByTestId("staff-queue").or(page.getByTestId("staff-queue-empty"))).toBeVisible();
    await settle(page);
  };
  const queueRow = (page: Page, id: string) => page.getByTestId("staff-queue").locator("li").filter({ has: page.locator(`a[href="/staff/check-deposits/${id}"]`) });
  const openReview = async (page: Page, id: string) => {
    await openQueue(page);
    await queueRow(page, id).getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/staff/check-deposits/${id}$`));
    await expect(title(page)).toHaveText(/^Check deposit of /);
    await settle(page);
  };

  // ── t0: the jobs catch up, then this spec's people ───────────────────
  jobs(t0);
  for (const who of [cleo, eli, fay, gus, hal, ida, kit, max]) create(who);
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify(staffPeople) } });

  // ── A: Cleo's certificate (steps 1 to 5) ─────────────────────────────
  // $10,000.00 from savings on t0 (E15, E16 at this spec's dates).
  const hand = new Hand(10_000_00, t0);
  let cleoCertificate = "";
  let eliCertificate = "";
  let fayCertificate = "";
  await w.group([], async () => {
    const page = await newTab();
    let certificateMask = "";
    let savingsMask = "";

    await w.step(
      S.open,
      async () => {
        setClock(t0, "10:00");
        // Eli's renews; Fay's money goes to her checking (steps 6 and 7).
        const other = await newTab();
        await signIn(other, eli);
        eliCertificate = await openCertificateByApi(other, 2_000_00, { action: "renew" });
        await other.close();
        const third = await newTab();
        await signIn(third, fay);
        fayCertificate = await openCertificateByApi(third, 3_000_00, { action: "move", toAccountId: (await accountOf(third, "checking")).id });
        await third.close();

        await signIn(page, cleo);
        const savings = await accountOf(page, "savings");
        savingsMask = savings.maskedNumber;
        await openAccounts(page);
        await expect(page.getByRole("heading", { name: "Certificates" })).toBeVisible();
        await expect(page.getByTestId("account-certificate")).toHaveCount(0);
        await w.design(page, "accounts, no certificate");
        await startCertificate(page);
        await expect(page.locator("#certificate-fromAccountId option")).toHaveText([/^Checking ••••\d{4} · \$1,000\.00 available$/, /^Savings ••••\d{4} · \$20,000\.00 available$/]);
        await w.design(page, "open a certificate");
        await certificateDetails(page, "499.99", "Savings", "renew");
        await expect(page.locator("#certificate-amountCents-helper-text")).toHaveText("A certificate opens with at least $500.00");
        await expect(page.locator("#certificate-amountCents")).toBeFocused();
        await w.design(page, "open, under the minimum");
        await certificateDetails(page, "20,000.01", "Savings", "renew");
        await expect(page.locator("#certificate-amountCents-helper-text")).toHaveText("This account has $20,000.00 available");
        await certificateDetails(page, "10,000.00", "Savings", "renew");
        await expectTitle(page, "Review your certificate");
        await settle(page);
        await expect(page.getByTestId("certificate-rate")).toHaveText("3.50%");
        await expect(page.getByTestId("certificate-apy")).toHaveText("3.56%");
        await expect(page.getByTestId("transfer-summary")).toContainText(`Matures on${formatLongDate(M)}`);
        await expect(page.getByTestId("certificate-penalty")).toHaveText(`Early withdrawal penalty: 90 days of interest on the amount at the start of the term (${dollars(penaltyOf(10_000_00))} for this amount).`);
        expect(penaltyOf(10_000_00)).toBe(86_30);
        await expect(page.locator("main")).toContainText("No money can be added or taken out during the term, except by closing the whole certificate.");
        await expect(page.locator("main")).toContainText("you have 10 days to close it without a penalty");
        expect(await page.locator("main").innerText()).not.toMatch(/\bAPR\b/);
        await w.design(page, "certificate review");
        // Without the box ticked nothing is sent.
        expect(await requestsDuring(page, /\/api\/v1\/certificates$/, () => page.getByTestId("certificate-open").click())).toEqual([]);
        await expect(page.locator("#certificate-terms-error")).toHaveText("Tick the box to say you've read the certificate terms");
        await w.design(page, "certificate review, terms not ticked");
        // The printable terms say the same.
        const terms = await newTab();
        await signIn(terms, cleo);
        await visit(terms, "/accounts/certificates/terms");
        await expect(title(terms)).toHaveText("Certificate terms");
        await expect(terms.locator("main")).toContainText("3.50%");
        await expect(terms.locator("main")).toContainText("Annual percentage yield (APY) 3.56%");
        await expect(terms.locator("main")).toContainText("90 days of interest on the amount at the start of the term");
        await w.design(terms, "certificate terms");
        await terms.close();
        // Ticked, then a double press: one certificate.
        await page.locator("#certificate-termsAccepted").check();
        const sent = await requestsDuring(page, /\/api\/v1\/certificates$/, async () => {
          await page.getByTestId("certificate-open").dblclick();
          await expectTitle(page, "Your certificate is open");
        });
        expect(sent.filter((each) => each.startsWith("POST"))).toHaveLength(1);
        await expect(page.getByTestId("certificate-done")).toHaveText(`It earns interest from today and matures on ${formatLongDate(M)}.`);
        await w.design(page, "certificate open");
        const after = await accountsOf(page);
        const certificates = after.filter((account) => account.type === "certificate");
        expect(certificates).toHaveLength(1);
        expect(certificates[0].balanceCents).toBe(10_000_00);
        expect(after.find((account) => account.type === "savings")!.balanceCents).toBe(10_000_00);
        cleoCertificate = certificates[0].id;
        certificateMask = certificates[0].maskedNumber;
        // Home lists it with the maturity date.
        await memberNav(page).getByRole("link", { name: "Home" }).click();
        const card = page.getByTestId("account-certificate");
        await expect(card.getByTestId("current")).toHaveText("$10,000.00");
        await expect(card.getByTestId("certificate-matures")).toHaveText(`Matures ${dateOf(M)}`);
        await expect(page.getByTestId("account-savings").getByTestId("available")).toHaveText("$10,000.00");
        await w.design(page, "home with a certificate");
        // Both histories.
        await openAccount(page, "savings");
        expect(row(await rowsOn(page), `To certificate ${certificateMask}`)).toEqual({ date: dateOf(t0), direction: "Debit", amount: "−$10,000.00", balance: "$10,000.00" });
        await openCertificatePage(page);
        expect(row(await rowsOn(page), `From savings ${savingsMask}`)).toEqual({ date: dateOf(t0), direction: "Credit", amount: "+$10,000.00", balance: "$10,000.00" });
        const alert = await openNewest(page, "certificate_opened");
        await expect(alert.title).toHaveText("Certificate opened");
        await expect(alert.link).toHaveText("View the account");
      },
    );

    await w.step(
      S.page,
      async () => {
        await openCertificatePage(page);
        await expect(page.getByTestId("current")).toHaveText("$10,000.00");
        await expect(page.getByTestId("starting-balance")).toHaveText("$10,000.00");
        await expect(page.getByTestId("certificate-rate")).toHaveText("3.50%");
        await expect(page.getByTestId("certificate-apy")).toHaveText("3.56%");
        await expect(page.getByTestId("certificate-opened")).toHaveText(dateOf(t0));
        await expect(page.getByTestId("certificate-matures")).toHaveText(`${dateOf(M)} · ${daysBetween(t0, M)} days left`);
        await expect(page.getByTestId("interest-earned")).toHaveText("$0.00");
        await expect(page.getByTestId("interest-paid")).toHaveText("$0.00");
        await expect(page.getByTestId("certificate-choice")).toContainText("Renew for another 12 months at the rate of that day");
        await expect(page.locator(".MuiFab-root")).toHaveCount(0);
        await expect(page.getByText("Interest rate", { exact: true })).toBeVisible();
        await expect(page.getByText("Annual percentage yield (APY)", { exact: true })).toBeVisible();
        expect(await page.locator("main").innerText()).not.toMatch(/\bAPR\b/);
        await w.design(page, "certificate");
        // No picker offers it: every kind of transfer, bill pay, a schedule, a deposit.
        await link(page, WORKS);
        await addPayee(page, ELECTRIC);
        const offered: string[] = [];
        for (const [choice, extra] of [
          ["Between my accounts", null],
          ["To another member", null],
          ["To or from another bank", null],
          ["Pay a bill", null],
          ["Between my accounts", "Repeating"],
        ] as const) {
          await memberNav(page).getByRole("link", { name: "Move money" }).click();
          await expectTitle(page, "Move money");
          await page.getByRole("button", { name: choice }).click();
          await expectTitle(page, choice);
          await expect(page.locator("#transfer-amount")).toBeVisible();
          if (extra) await page.getByRole("group", { name: "When" }).getByRole("radio", { name: extra }).check();
          await settle(page);
          offered.push(...(await page.locator("main select option").allInnerTexts()));
        }
        await w.design(page, "a schedule's pickers");
        await openDeposit(page);
        offered.push(...(await page.locator("main select option").allInnerTexts()));
        expect(offered.length).toBeGreaterThan(5);
        expect(offered.filter((text) => /certificate|••••\d{4}/i.test(text) && text.includes(certificateMask))).toEqual([]);
        expect(offered.filter((text) => /certificate/i.test(text))).toEqual([]);
        // By API: refused both ways, nothing moves.
        const checking = await accountOf(page, "checking");
        for (const body of [
          { fromAccountId: cleoCertificate, toAccountId: checking.id, amountCents: 100 },
          { fromAccountId: checking.id, toAccountId: cleoCertificate, amountCents: 100 },
        ]) {
          const refused = await ask(page, "/transfers/internal", "POST", body, randomUUID());
          expect(refused.status).toBe(422);
          expect(refused.json.data.reason).toBe("certificate_not_allowed");
        }
        expect((await accountsOf(page)).find((account) => account.id === cleoCertificate)!.balanceCents).toBe(10_000_00);
        expect((await accountOf(page, "checking")).balanceCents).toBe(1_000_00);
      },
      { expect: [api("/transfers/internal", 422)] },
    );

    await w.step(S.choice, async () => {
      await openCertificatePage(page);
      await page.getByTestId("certificate-choice").getByRole("link", { name: "Change at maturity" }).click();
      await expectTitle(page, "At maturity");
      await expect(page.locator("main")).toContainText(`Choose what happens on ${formatLongDate(M)}. You can change it until the day before.`);
      await settle(page);
      await w.design(page, "maturity choice");
      await page.getByRole("radio", { name: "Move the money to" }).check();
      await choose(page, "main select", "Checking");
      await page.getByTestId("maturity-save").click();
      await expect(page.getByTestId("maturity-saved")).toHaveText("Your choice is saved.");
      await w.design(page, "maturity choice saved");
      await openCertificatePage(page);
      const checking = await accountOf(page, "checking");
      await expect(page.getByTestId("certificate-choice")).toContainText(`Move the money to Checking ${checking.maskedNumber}`);
    });

    await w.step(S.interest, async () => {
      await openCertificatePage(page);
      const seen: string[] = [];
      for (let day = addDays(t0, 1); day < F; day = addDays(day, 1)) {
        jobs(day);
        hand.run(day);
        await reloadPage(page);
        const shown = await page.getByTestId("interest-earned").innerText();
        seen.push(`${day} ${shown}`);
        expect(shown, day).toBe(dollars(hand.earnedThisMonth(day)));
        if (day.endsWith("-01")) {
          // The month before is paid on its first run.
          const paid = hand.postings.at(-1)!;
          expect(paid.on).toBe(day);
          await expect(page.getByTestId("current")).toHaveText(dollars(hand.balanceCents));
          await expect(page.getByTestId("interest-paid")).toHaveText(dollars(paid.cents));
          expect(row(await rowsOn(page), `Interest for ${monthName(paid.month)}`)).toEqual({
            date: dateOf(day),
            direction: "Credit",
            amount: `+${dollars(paid.cents)}`,
            balance: dollars(hand.balanceCents),
          });
          await w.design(page, "certificate after interest");
          await page.getByRole("link", { name: "Statements" }).click();
          await page.getByTestId("statements").getByRole("link", { name: formatMonth(paid.month) }).click();
          await expect(page.getByTestId("statement")).toBeVisible();
          await settle(page);
          await expect(page.getByTestId("statement-interest")).toContainText(`Interest earned in ${monthName(paid.month)}: ${dollars(paid.cents)}, paid on ${formatDate(day)}.`);
          await w.design(page, "certificate statement");
          const alert = await openNewest(page, "interest_paid");
          await expect(alert.title).toHaveText("Interest paid");
          await expect(alert.body).toContainText(`${dollars(paid.cents)} interest for ${monthName(paid.month)} was paid into your certificate ${certificateMask}.`);
          await openCertificatePage(page);
        }
      }
      expect(hand.postings).toHaveLength(1);
      // At this spec's dates (2028 has 366 days): $7.65 on February 1.
      if (year === 2028) expect([hand.postings[0].cents, hand.carry]).toEqual([7_65, 272]);
      expect(seen.length).toBe(13);
    });

    await w.step(S.closeEarly, async () => {
      jobs(F);
      hand.run(F);
      setClock(F, "09:00");
      await openCertificatePage(page);
      const final = hand.final();
      const penalty = penaltyOf(10_000_00);
      const payout = hand.balanceCents + final.cents - penalty;
      if (year === 2028) expect([final.cents, final.notPaidMicros, payout]).toEqual([5_74, 2_362, 992_709]);
      await page.getByTestId("certificate-close").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByTestId("close-figures")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Keep it open" })).toBeFocused();
      await expect(dialog.getByTestId("close-interest")).toHaveText(dollars(final.cents));
      await expect(dialog.getByTestId("close-penalty")).toHaveText(dollars(penalty));
      await expect(dialog.getByTestId("close-payout")).toHaveText(dollars(payout));
      await expect(dialog.getByTestId("close-figures")).toContainText(`Arrives in savings ${savingsMask}`);
      await w.design(page, "close early dialog");
      await dialog.getByTestId("confirm").click();
      await expect(page.getByTestId("certificate-closed")).toHaveText("Your certificate is closed and the money has arrived.");
      await expect(page.getByTestId("current")).toHaveText("$0.00");
      await expect(page.locator("main")).toContainText("This certificate is closed. Its history and statements stay here.");
      await expect(page.getByTestId("certificate-close")).toHaveCount(0);
      await settle(page);
      await w.design(page, "certificate closed");
      const rows = await rowsOn(page);
      expect(row(rows, "Interest to date")).toEqual({ date: dateOf(F), direction: "Credit", amount: `+${dollars(final.cents)}`, balance: dollars(hand.balanceCents + final.cents) });
      expect(row(rows, "Early withdrawal penalty")).toEqual({ date: dateOf(F), direction: "Debit", amount: `−${dollars(penalty)}`, balance: dollars(payout) });
      expect(row(rows, `To savings ${savingsMask}`)).toEqual({ date: dateOf(F), direction: "Debit", amount: `−${dollars(payout)}`, balance: "$0.00" });
      // Still listed, as closed, with its statement.
      await openAccounts(page);
      await expect(page.getByTestId("account-certificate").getByTestId("certificate-matures")).toHaveText(`Closed ${dateOf(F)}`);
      await openCertificatePage(page);
      await page.getByRole("link", { name: "Statements" }).click();
      await expect(page.getByTestId("statements").getByRole("link", { name: formatMonth(t0.slice(0, 7)) })).toBeVisible();
      await openAccount(page, "savings");
      expect(row(await rowsOn(page), `From certificate ${certificateMask}`)).toEqual({ date: dateOf(F), direction: "Credit", amount: `+${dollars(payout)}`, balance: expect.stringMatching(/^\$/) });
      const savings = await accountOf(page, "savings");
      const interestOnSavings = savings.balanceCents - (10_000_00 + payout);
      expect(interestOnSavings).toBeGreaterThanOrEqual(0);
      expect(interestOnSavings).toBeLessThan(10_00);
      const alert = await openNewest(page, "certificate_closed");
      await expect(alert.title).toHaveText("Certificate closed");
      await expect(alert.body).toContainText(`${dollars(payout)} went to your savings ${savingsMask}, with ${dollars(final.cents)} interest to date, less an early withdrawal penalty of ${dollars(penalty)}.`);
    });
  });

  // ── B: check deposits (steps 8 to 15) ────────────────────────────────
  let gusFirst = "";
  let gusSecond = "";
  let gusSecondFront = "";
  await w.group([], async () => {
    const page = await newTab();
    let sample: Awaited<ReturnType<typeof getSample>>;
    let tessPage: Page;

    await w.step(S.sample, async () => {
      setClock(F, "10:00");
      await signIn(page, gus);
      await openAccount(page, "checking");
      await expect(page.getByTestId("deposit-check-link")).toHaveText("Deposit a check");
      await openDeposit(page);
      await expect(page.getByTestId("deposit-warning")).toHaveText("Deposit the check you get below.");
      await w.design(page, "deposit a check");
      const text = await page.locator("main").innerText();
      expect(text).not.toMatch(/990000001|970000002/);
      sample = await getSample(page, "1,234.56", "gus-1");
      for (const side of ["front", "back"] as const) {
        const { bytes, suggested } = sample[side];
        expect(suggested).toBe(`check-${side}.png`);
        expect(/demo/i.test(suggested)).toBe(false);
        expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        const meta = await sharp(bytes).metadata();
        expect([meta.format, meta.width, meta.height]).toEqual(["png", 1200, 540]);
        expect(bytes.includes(Buffer.from("990000001"))).toBe(false);
      }
      // No watermark since the owner's decision of 2026-12-21: no reddish
      // pixel anywhere on either side (there were thousands across the front).
      const reddish = async (bytes: Buffer) => {
        const { data, info: size } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const halves = [0, 0];
        for (let i = 0; i < data.length; i += 3) {
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          if (r - g > 30 && r - b > 30) halves[(i / 3) % size.width < size.width / 2 ? 0 : 1] += 1;
        }
        return halves;
      };
      expect(await reddish(sample.front.bytes), "front").toEqual([0, 0]);
      expect(await reddish(sample.back.bytes), "back").toEqual([0, 0]);
      // The same address refuses an amount out of range.
      expect((await download(page, "/api/v1/check-deposits/sample?side=front&amountCents=500001")).status).toBe(400);
    }, { expect: [api("/check-deposits/sample", 400)] });

    await w.step(
      S.refusals,
      async () => {
        await openDeposit(page);
        // A text file named .jpg: the server reads its bytes and refuses.
        const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/check-deposits/images");
        await choosePhoto(page, "front", { name: "check.jpg", mimeType: "image/jpeg", buffer: Buffer.from("This is a note, not a picture of a check.\n") });
        expect((await answer).status()).toBe(415);
        await expect(photoError(page, "front")).toHaveText("That file isn't a photo we can use. Choose a JPEG or PNG picture of the check.");
        await expect(page.getByTestId("front-preview")).toHaveCount(0);
        await w.design(page, "deposit, not an image");
        // A GIF, an image over 2 MB, one over 4000 px: refused before sending.
        const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
        const big = await sharp({ create: { width: 1400, height: 1400, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).png().toBuffer();
        expect(big.length).toBeGreaterThan(2 * 1024 * 1024);
        const wide = await sharp({ create: { width: 4001, height: 40, channels: 3, background: "#ffffff" } }).png().toBuffer();
        const refusedHere = await requestsDuring(page, /\/check-deposits\/images/, async () => {
          for (const [file, message] of [
            [{ name: "check.gif", mimeType: "image/gif", buffer: gif }, "This file isn't a JPEG or PNG image."],
            [{ name: "check-big.png", mimeType: "image/png", buffer: big }, "This image is over 2 MB."],
            [{ name: "check-wide.png", mimeType: "image/png", buffer: wide }, "This image is over 4000 pixels on a side."],
          ] as const) {
            await choosePhoto(page, "front", file);
            await expect(photoError(page, "front")).toHaveText(message);
          }
        });
        expect(refusedHere).toEqual([]);
        await w.design(page, "deposit, image too large");
        // The server refuses them too, by their bytes.
        expect((await upload(page, "front", gif.toString("base64"))).status).toBe(415);
        expect((await upload(page, "front", big.toString("base64"))).status).toBe(413);
        expect((await upload(page, "front", wide.toString("base64"))).status).toBe(413);
        // Over $5,000.00 a check.
        await page.locator("#deposit-amountCents").fill("5,000.01");
        await page.getByTestId("deposit-review").click();
        await expect(page.locator("#deposit-amountCents-helper-text")).toHaveText("A check can be up to $5,000.00");
        await expect(page.locator("#deposit-amountCents")).toBeFocused();
        await w.design(page, "deposit, over the check limit");
        expect(((await ask(page, "/check-deposits")).json.data.deposits as unknown[]).length).toBe(0);

        // Over $10,000.00 in a day: Hal's two checks of $5,000.00, then one cent more.
        const hals = await newTab();
        await signIn(hals, hal);
        for (const n of [1, 2]) {
          await openDeposit(hals);
          const own = await getSample(hals, "5,000.00", `hal-${n}`);
          await depositCheck(hals, "Savings", "5,000.00", own.front.file, own.back.file);
        }
        await openDeposit(hals);
        await expect(hals.locator("#deposit-amountCents-helper-text")).toHaveText("Up to $5,000.00 a check and $10,000.00 a day. $0.00 left today.");
        const third = await getSample(hals, "0.01", "hal-3");
        await choose(hals, "#deposit-accountId", "Checking");
        await hals.locator("#deposit-amountCents").fill("0.01");
        await addPhoto(hals, "front", third.front.file);
        await addPhoto(hals, "back", third.back.file);
        expect(await requestsDuring(hals, /\/api\/v1\/check-deposits$/, () => hals.getByTestId("deposit-review").click())).toEqual([]);
        await expect(hals.locator("#deposit-amountCents-helper-text")).toHaveText("You can deposit $0.00 more today");
        await w.design(hals, "deposit, over the day's limit");
        // The server says the same: fresh photos, then the submit.
        const front = await upload(hals, "front", third.front.bytes.toString("base64"));
        const back = await upload(hals, "back", third.back.bytes.toString("base64"));
        const savings = await accountOf(hals, "savings");
        const over = await ask(hals, "/check-deposits", "POST", { accountId: savings.id, amountCents: 1, frontImageId: (front.json.data.image as { id: string }).id, backImageId: (back.json.data.image as { id: string }).id }, randomUUID());
        expect(over.status).toBe(422);
        expect(over.json.description).toContain("$0.00");
        expect(((await ask(hals, "/check-deposits")).json.data.deposits as unknown[]).length).toBe(2);
        await hals.close();
      },
      { expect: [api("/check-deposits/images", 415), api("/check-deposits/images", 413), api("/check-deposits", 422)] },
    );

    await w.step(S.deposit, async () => {
      // The back carries GPS in its EXIF; nothing of it may be kept (step 11).
      const gps = await sharp(sample.back.bytes)
        .withExif({ IFD0: { Make: "Walkthrough Camera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "40/1 44/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "73/1 59/1 0/1" } })
        .jpeg()
        .toBuffer();
      expect((await sharp(gps).metadata()).exif).toBeTruthy();
      expect(gps.includes(Buffer.from("Walkthrough Camera"))).toBe(true);
      const backWithGps = save("gus-1-back-gps.jpg", gps);
      const checking = await accountOf(page, "checking");
      await openDeposit(page);
      await expect(page.locator("#deposit-amountCents-helper-text")).toHaveText("Up to $5,000.00 a check and $10,000.00 a day. $10,000.00 left today.");
      gusFirst = await depositCheck(page, "Checking", "1,234.56", sample.front.file, backWithGps, async () => {
        await expect(page.getByTestId("transfer-summary")).toContainText(`Deposit to${`Checking ${checking.maskedNumber}`}`);
        await expect(page.getByTestId("transfer-summary")).toContainText("Amount$1,234.56");
        await expect(page.getByRole("img", { name: "Your photo of the front of the check" })).toBeVisible();
        await expect(page.getByRole("img", { name: "Your photo of the back of the check" })).toBeVisible();
        await w.design(page, "deposit review");
      });
      await w.design(page, "deposit submitted");
      await openMemberDeposit(page, gusFirst);
      await expect(title(page)).toHaveText("Check deposit of $1,234.56");
      await expect(page.getByTestId("deposit-status")).toHaveText("Submitted");
      await expect(page.getByTestId("deposit-steps")).toContainText("Submitted");
      await w.design(page, "a submitted deposit");
      await visit(page, "/move-money/check-deposits");
      await expect(page.getByTestId("deposits").locator("li")).toHaveCount(1);
      await expect(page.getByTestId("deposits")).toContainText("Submitted");
      await w.design(page, "check deposits");
      // Nothing moved and nothing is held.
      const after = await accountOf(page, "checking");
      expect([after.balanceCents, after.availableCents]).toEqual([2_000_00, 2_000_00]);
      await memberNav(page).getByRole("link", { name: "Home" }).click();
      await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText("$2,000.00");
      await expect(page.getByTestId("account-checking").getByTestId("current")).toHaveText("$2,000.00");
      const alert = await openNewest(page, "check_deposit_submitted");
      await expect(alert.title).toHaveText("Check deposit submitted");
      await expect(alert.body).toContainText(`We received your check deposit of $1,234.56 to your checking ${checking.maskedNumber}.`);
      await expect(alert.link).toHaveText("View the check deposit");
      expect((await emailsTo(gus.email)).filter((message) => /deposit/i.test(message.subject))).toEqual([]);
    });

    await w.step(
      S.queue,
      async () => {
        tessPage = await staffTab(tess);
        const waiting = (await ask(tessPage, "/staff/check-deposits/waiting")).json.data.waiting as number;
        expect(waiting).toBe(3);
        // Its text, after the badge (hidden from screen readers), is its name.
        await expect(depositsItem(tessPage)).toHaveText(new RegExp(`^${waiting}Check deposits, ${waiting} waiting$`));
        await expect(depositsItem(tessPage)).toHaveAccessibleName(`Check deposits, ${waiting} waiting`);
        await w.design(tessPage, "staff home with check deposits");
        await openQueue(tessPage);
        await expect(tessPage.locator("main")).toContainText(`${waiting} waiting.`);
        const rows = tessPage.getByTestId("staff-queue").locator("li");
        await expect(rows).toHaveCount(3);
        // Oldest first: Hal's two, then Gus's.
        await expect(rows.nth(2)).toContainText("$1,234.56");
        await expect(rows.nth(2)).toContainText("Checking");
        await expect(rows.nth(2)).toContainText("Gus F.");
        await expect(rows.nth(2)).toContainText(/Member number ••••-[A-Z2-9]{4}/);
        await expect(rows.nth(2)).toContainText(`Submitted ${dateOf(F)}`);
        expect(await tessPage.locator("main").innerText()).not.toContain("Fiveb");
        await w.design(tessPage, "staff queue");
        // Opening it claims it.
        await openReview(tessPage, gusFirst);
        await expect(tessPage.getByTestId("deposit-status").first()).toHaveText("In review");
        await expect(tessPage.getByTestId("staff-approve")).toBeVisible();
        await expect(tessPage.getByTestId("staff-image-front")).toBeVisible();
        await expect(tessPage.locator("main")).toContainText("No earlier deposits.");
        await tessPage.getByRole("button", { name: "Zoom in: Front" }).click();
        await expect(tessPage.getByRole("button", { name: "Zoom out: Front" })).toBeEnabled();
        await w.design(tessPage, "staff review");
        // A second teller: read only, with who has it.
        const theoPage = await staffTab(theo);
        await openQueue(theoPage);
        await expect(queueRow(theoPage, gusFirst).getByTestId("staff-claim")).toContainText("In review by Tess Fiveb since");
        await queueRow(theoPage, gusFirst).getByRole("link").click();
        await expect(theoPage.getByTestId("staff-read-only")).toContainText("In review by Tess Fiveb since");
        await expect(theoPage.getByTestId("staff-read-only")).toContainText("Someone else is reviewing this deposit, so you can only look at it.");
        await expect(theoPage.getByTestId("staff-approve")).toHaveCount(0);
        await settle(theoPage);
        await w.design(theoPage, "staff review, read only");
        const taken = await ask(theoPage, `/staff/check-deposits/${gusFirst}/approve`, "POST", { amountCents: 1_234_56 }, randomUUID());
        expect(taken.status).toBe(409);
        await theoPage.close();
        // Support has no queue.
        const sidPage = await staffTab(sid);
        await expect(depositsItem(sidPage)).toHaveCount(0);
        expect((await ask(sidPage, "/staff/check-deposits")).status).toBe(403);
        expect((await ask(sidPage, `/staff/check-deposits/${gusFirst}`)).status).toBe(403);
        expect((await download(sidPage, `/api/v1/staff/check-deposits/${gusFirst}/images/front`)).status).toBe(403);
        await visit(sidPage, "/staff/check-deposits");
        await expect(sidPage.locator("main").getByRole("alert")).toContainText("Your role doesn't allow this.");
        await expect(sidPage.getByTestId("staff-queue")).toHaveCount(0);
        await w.design(sidPage, "staff queue, no permission");
        await sidPage.close();
        // The served images keep no metadata, for staff and for the member.
        for (const [who, route] of [
          [tessPage, `/api/v1/staff/check-deposits/${gusFirst}/images/back`],
          [page, `/api/v1/check-deposits/${gusFirst}/images/back`],
        ] as const) {
          const served = await download(who, route);
          expect(served.status).toBe(200);
          expect(served.headers).toEqual({ "cache-control": "no-store", "x-content-type-options": "nosniff", "content-disposition": 'inline; filename="check-back.jpg"', "content-type": "image/jpeg" });
          const bytes = Buffer.from(served.base64, "base64");
          const meta = await sharp(bytes).metadata();
          expect([meta.format, meta.exif, meta.xmp, meta.iptc]).toEqual(["jpeg", undefined, undefined, undefined]);
          expect(bytes.includes(Buffer.from("Walkthrough Camera"))).toBe(false);
          expect(bytes.includes(Buffer.from("Exif"))).toBe(false);
        }
        // Another member: not found, for the deposit and its images.
        const other = await newTab();
        await signIn(other, ida);
        expect((await ask(other, `/check-deposits/${gusFirst}`)).status).toBe(404);
        expect((await download(other, `/api/v1/check-deposits/${gusFirst}/images/front`)).status).toBe(404);
        await visit(other, `/move-money/check-deposits/${gusFirst}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        await w.design(other, "deposit not found");
        expect(await other.content()).not.toContain("1,234.56");
        await other.close();
      },
      {
        expect: [
          api("/staff/check-deposits/[id]/approve", 409),
          api("/staff/check-deposits", 403),
          api("/staff/check-deposits/[id]", 403),
          api("/staff/check-deposits/[id]/images/front", 403),
          api("/check-deposits/[id]", 404),
          api("/check-deposits/[id]/images/front", 404),
        ],
      },
    );

    await w.step(
      S.reject,
      async () => {
        await openReview(tessPage, gusFirst);
        await tessPage.locator("#staff-amount").fill("1,234.00");
        const refused = tessPage.waitForResponse((response) => /\/approve$/.test(new URL(response.url()).pathname));
        await tessPage.getByTestId("staff-approve").click();
        expect((await refused).status()).toBe(422);
        await expect(tessPage.locator("#staff-amount-helper-text")).toContainText("doesn't match");
        await w.design(tessPage, "staff review, amount doesn't match");
        await tessPage.locator("#staff-reason").selectOption("amount_mismatch");
        const note = "Typed 1,234.56 but the check reads 1,234.00";
        await tessPage.locator("#staff-note").fill(note);
        await tessPage.getByTestId("staff-reject").click();
        await expect(tessPage.getByTestId("deposit-status").first()).toHaveText("Rejected");
        await expect(tessPage.locator("main")).toContainText("The amount doesn't match the check");
        await expect(tessPage.locator("main")).toContainText(note);
        await expect(tessPage.getByTestId("staff-reject")).toHaveCount(0);
        await w.design(tessPage, "staff review, rejected");
        // The member: the reason, never the note.
        await openMemberDeposit(page, gusFirst);
        await expect(page.getByTestId("deposit-status")).toHaveText("Rejected");
        await expect(page.getByTestId("deposit-reason")).toHaveText("It wasn't accepted: the amount doesn't match the check. No money was added.");
        await expect(page.getByTestId("deposit-steps")).toContainText("Rejected");
        expect(await page.content()).not.toContain("check reads");
        await w.design(page, "a rejected deposit");
        const memberView = JSON.stringify((await ask(page, `/check-deposits/${gusFirst}`)).json);
        expect(memberView).not.toContain("check reads");
        expect(memberView).not.toContain("staffNote");
        const alert = await openNewest(page, "check_deposit_rejected");
        await expect(alert.title).toHaveText("Check deposit not accepted");
        await expect(alert.body).toHaveText("Your check deposit of $1,234.56 wasn't accepted: the amount doesn't match the check. No money was added.");
        const message = await expectEmail(gus, /not accepted/i);
        expect(message.text).not.toContain("check reads");
        // No money moved; the day's amount is back.
        const checking = await accountOf(page, "checking");
        expect([checking.balanceCents, checking.availableCents]).toEqual([2_000_00, 2_000_00]);
        expect((await ask(page, "/check-deposits")).json.data.leftTodayCents).toBe(10_000_00);
        await openDeposit(page);
        await expect(page.locator("#deposit-amountCents-helper-text")).toHaveText("Up to $5,000.00 a check and $10,000.00 a day. $10,000.00 left today.");
      },
      { expect: [api("/staff/check-deposits/[id]/approve", 422)] },
    );

    await w.step(S.approve, async () => {
      setClock(F, "10:40");
      await openDeposit(page);
      const second = await getSample(page, "1,200.00", "gus-2");
      gusSecondFront = second.front.file;
      gusSecond = await depositCheck(page, "Checking", "1,200.00", second.front.file, second.back.file);
      setClock(F, "11:00");
      await openReview(tessPage, gusSecond);
      await expect(tessPage.getByTestId("staff-recent")).toContainText("$1,234.56");
      await expect(tessPage.getByTestId("staff-recent")).toContainText("Rejected");
      await tessPage.locator("#staff-amount").fill("1,200.00");
      const approvals = await requestsDuring(tessPage, /\/approve$/, async () => {
        await tessPage.getByTestId("staff-approve").dblclick();
        await expect(tessPage.getByTestId("deposit-status").first()).toHaveText("Approved");
        await settle(tessPage);
      });
      expect(approvals.length).toBeGreaterThanOrEqual(1);
      const details = tessPage.getByTestId("transfer-summary");
      await expect(details).toContainText(`Banking day${dateOf(F)}`);
      await expect(details).toContainText(`First part available${dateOf(f(1))}`);
      await expect(details).toContainText(`The rest available${dateOf(f(2))}`);
      await expect(details).toContainText("Amount approved$1,200.00");
      await w.design(tessPage, "staff review, approved");
      // One journal; the ledger up, the available balance not yet.
      await openAccount(page, "checking");
      const rows = await rowsOn(page);
      expect(row(rows, "Mobile check deposit")).toEqual({ date: dateOf(F), direction: "Credit", amount: "+$1,200.00", balance: "$3,200.00" });
      const checking = await accountOf(page, "checking");
      expect([checking.balanceCents, checking.availableCents]).toEqual([3_200_00, 2_000_00]);
      await w.design(page, "checking with a held deposit");
      await memberNav(page).getByRole("link", { name: "Home" }).click();
      await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText("$2,000.00");
      await expect(page.getByTestId("account-checking").getByTestId("current")).toHaveText("$3,200.00");
      await openMemberDeposit(page, gusSecond);
      await expect(page.getByTestId("deposit-status")).toHaveText("Approved");
      await expect(page.getByTestId("deposit-available")).toHaveText(`$275.00 available on ${dateOf(f(1))}. The rest available on ${dateOf(f(2))}.`);
      await w.design(page, "an approved deposit");
      const alert = await openNewest(page, "check_deposit_approved");
      await expect(alert.title).toHaveText("Check deposit approved");
      await expect(alert.body).toHaveText(`Your check deposit of $1,200.00 to your checking ${checking.maskedNumber} was approved. $275.00 is available on ${formatLongDate(f(1))} and the other $925.00 on ${formatLongDate(f(2))}.`);
      await expectEmail(gus, /approved/i);
      expect(await glBalance("CHECK_CLEARING")).toBe(1_200_00);
      // Approved once: the same key again is the first answer.
      expect((await ask(tessPage, `/staff/check-deposits/${gusSecond}/approve`, "POST", { amountCents: 1_200_00 }, randomUUID())).status).toBe(409);
    }, { expect: [api("/staff/check-deposits/[id]/approve", 409)] });

    await w.step(S.release, async () => {
      jobs(f(1));
      setClock(f(1), "09:00");
      await memberNav(page).getByRole("link", { name: "Home" }).click();
      await expect(page.getByTestId("account-checking")).toBeVisible();
      await page.reload();
      await ready(page);
      await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText("$2,275.00");
      await expect(page.getByTestId("account-checking").getByTestId("current")).toHaveText("$3,200.00");
      await w.design(page, "home, first part available");
      expect(await glBalance("CHECK_CLEARING")).toBe(1_200_00);
      jobs(f(2));
      setClock(f(2), "09:00");
      await page.reload();
      await ready(page);
      await expect(page.getByTestId("account-checking").getByTestId("available")).toHaveText("$3,200.00");
      await expect(page.getByTestId("account-checking").getByTestId("current")).toHaveText("$3,200.00");
      expect(await glBalance("CHECK_CLEARING")).toBe(0);
      // Decided: no longer in the queue, still at its address.
      await openQueue(tessPage);
      await expect(queueRow(tessPage, gusSecond)).toHaveCount(0);
      await visit(tessPage, `/staff/check-deposits/${gusSecond}`);
      await expect(title(tessPage)).toHaveText("Check deposit of $1,200.00");
      await settle(tessPage);
      await expect(tessPage.getByTestId("transfer-summary")).toContainText("Collected");
      await w.design(tessPage, "staff review, collected");
    });

    await w.step(S.duplicate, async () => {
      setClock(f(2), "10:00");
      await openDeposit(page);
      const fresh = await getSample(page, "50.00", "gus-3");
      const third = await depositCheck(page, "Savings", "50.00", gusSecondFront, fresh.back.file);
      await openQueue(tessPage);
      await expect(queueRow(tessPage, third)).toContainText("Possible duplicate");
      await w.design(tessPage, "staff queue with a duplicate");
      await queueRow(tessPage, third).getByRole("link").click();
      await expect(tessPage.getByTestId("staff-duplicate")).toContainText("The same photo is in another deposit.");
      await settle(tessPage);
      await w.design(tessPage, "staff review, duplicate");
      await tessPage.getByTestId("staff-duplicate").getByRole("link", { name: "Open the other deposit (same member)" }).click();
      await expect(tessPage).toHaveURL(new RegExp(`/staff/check-deposits/${gusSecond}$`));
      await expect(title(tessPage)).toHaveText("Check deposit of $1,200.00");
      await settle(tessPage);
    });
  });

  // ── C: keyboard only (Kit; Tess reviews) ─────────────────────────────
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.keyboard, async () => {
      jobs(f(3));
      setClock(f(3), "10:00");
      const stops: FocusStop[] = [];
      const tabTo = async (on: Page, what: string | RegExp) => {
        for (let i = 0; i < 80; i++) {
          await on.keyboard.press("Tab");
          const stop = await focusStop(on);
          if (!stop) continue;
          stops.push(stop);
          if (typeof what === "string" ? stop.what === what || stop.id === what : what.test(stop.what)) return;
        }
        throw new Error(`Not reached with Tab: ${what}; stops: ${stops.slice(-20).map((stop) => stop.what).join(", ")}`);
      };
      const press = async (on: Page, what: string | RegExp) => {
        await tabTo(on, what);
        await on.keyboard.press("Enter");
      };
      await signIn(page, kit);
      // Open a certificate.
      await press(page, 'a "Open a certificate"');
      await expectTitle(page, "Open a certificate");
      await settle(page);
      await tabTo(page, "certificate-amountCents");
      await page.keyboard.type("500");
      await press(page, 'button "Review"');
      await expectTitle(page, "Review your certificate");
      await settle(page);
      await tabTo(page, "certificate-termsAccepted");
      await page.keyboard.press("Space");
      await expect(page.locator("#certificate-termsAccepted")).toBeChecked();
      await press(page, 'button "Open certificate"');
      await expectTitle(page, "Your certificate is open");
      await settle(page);
      // Deposit a check.
      await press(page, 'a "Move money"');
      await expectTitle(page, "Move money");
      await settle(page);
      await press(page, /^a "Deposit a check/);
      await expectTitle(page, "Deposit a check");
      await settle(page);
      const own = await getSample(page, "75.00", "kit");
      await tabTo(page, "deposit-amountCents");
      await page.keyboard.type("75.00");
      for (const side of ["frontImageId", "backImageId"] as const) {
        await tabTo(page, `deposit-${side}`);
        const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Enter")]);
        const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/check-deposits/images");
        await chooser.setFiles(side === "frontImageId" ? own.front.file : own.back.file);
        expect((await answer).status()).toBe(201);
        // As a person: the preview is in place before going on.
        await expect(page.getByTestId(`${side === "frontImageId" ? "front" : "back"}-preview`)).toBeVisible();
        await settle(page);
      }
      await press(page, 'button "Review"');
      await expectTitle(page, "Review your deposit");
      await settle(page);
      await press(page, 'button "Submit deposit"');
      await expectTitle(page, "Deposit submitted");
      await settle(page);
      const kitDeposit = (await page.locator("main").getByRole("link", { name: "View this deposit" }).getAttribute("href"))!.split("/").pop()!;
      // The staff review.
      const staff = await staffTab(tess);
      await press(staff, /Check deposits, \d+ waiting"$/);
      await expect(staff.getByTestId("staff-queue")).toBeVisible();
      await settle(staff);
      await press(staff, new RegExp(`^a "\\$75\\.00`));
      await expect(staff).toHaveURL(new RegExp(`/staff/check-deposits/${kitDeposit}$`));
      await expect(staff.getByTestId("staff-approve")).toBeVisible();
      await settle(staff);
      await press(staff, 'button "Zoom in: Front"');
      await tabTo(staff, /Front of the check, scrollable/);
      await staff.keyboard.press("ArrowRight");
      await tabTo(staff, "staff-amount");
      await staff.keyboard.type("75.00");
      await staff.keyboard.press("Enter");
      await expect(staff.getByTestId("deposit-status").first()).toHaveText("Approved");
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
      await staff.close();
    });
  });

  // ── D: the narrowest phone (Maximiliana; Tess) ───────────────────────
  let maxCertificate = "";
  let maxDeposit = "";
  await w.group([], async () => {
    const page = await newTab();

    await w.step(S.narrow, async () => {
      setClock(f(3), "11:00");
      await page.setViewportSize({ width: 320, height: 640 });
      const at = (on: Page, what: string) => w.design(on, `320 px, ${what}`);
      await signIn(page, max);
      await startCertificate(page);
      await at(page, "open a certificate");
      await certificateDetails(page, "25,000.00", "Savings", "move", "Checking");
      await expectTitle(page, "Review your certificate");
      await settle(page);
      await at(page, "certificate review");
      await page.locator("#certificate-termsAccepted").check();
      await page.getByTestId("certificate-open").click();
      await expectTitle(page, "Your certificate is open");
      await settle(page);
      await at(page, "certificate open");
      await memberNav(page).getByRole("link", { name: "Home" }).click();
      await expect(page.getByTestId("account-certificate")).toBeVisible();
      await settle(page);
      await at(page, "home with the largest certificate");
      maxCertificate = await openCertificatePage(page);
      await at(page, "the largest certificate");
      await page.getByTestId("certificate-close").click();
      await expect(page.getByRole("dialog").getByTestId("close-figures")).toBeVisible();
      await at(page, "close early dialog");
      await page.getByRole("dialog").getByRole("button", { name: "Keep it open" }).click();
      await page.getByTestId("certificate-choice").getByRole("link").click();
      await expectTitle(page, "At maturity");
      await settle(page);
      await at(page, "maturity choice");
      await openDeposit(page);
      await at(page, "deposit a check");
      const own = await getSample(page, "5,000.00", "max");
      maxDeposit = await depositCheck(page, "Savings", "5,000.00", own.front.file, own.back.file, () => at(page, "deposit review"));
      await at(page, "deposit submitted");
      await openMemberDeposit(page, maxDeposit);
      await at(page, "the largest deposit");
      await visit(page, "/move-money/check-deposits");
      await at(page, "check deposits");
      // Staff at 320 px: the queue and the review with the longest name.
      const staff = await staffTab(tess);
      await staff.setViewportSize({ width: 320, height: 640 });
      await at(staff, "staff home");
      await openQueue(staff);
      await expect(queueRow(staff, maxDeposit)).toContainText("Maximiliana-Josephine V.");
      await at(staff, "staff queue");
      await queueRow(staff, maxDeposit).getByRole("link").click();
      await expect(staff.getByTestId("staff-approve")).toBeVisible();
      await settle(staff);
      await at(staff, "staff review");
      await staff.close();
      await page.setViewportSize(viewport);
    });
  });

  // ── E: a year on (steps 16, 6 and 7) ─────────────────────────────────
  await w.group([S.open, S.approve], async () => {
    const page = await newTab();

    await w.step(
      S.retention,
      async () => {
        // The year's catch-up first, so the run 30 days before maturity
        // brings the notice on its own (newest in the list).
        jobs(addDays(M, -45));
        jobs(addDays(M, -30));
        setClock(addDays(M, -30), "10:00");
        await signIn(page, gus);
        await openMemberDeposit(page, gusSecond);
        await expect(page.getByTestId("images-deleted")).toHaveText("The images were deleted 30 days after the decision. The details stay.");
        await expect(title(page)).toHaveText("Check deposit of $1,200.00");
        await expect(page.getByTestId("deposit-status")).toHaveText("Approved");
        await expect(page.getByTestId("deposit-available")).toBeVisible();
        await expect(page.locator("main img")).toHaveCount(0);
        await w.design(page, "a deposit, images deleted");
        expect((await download(page, `/api/v1/check-deposits/${gusSecond}/images/front`)).status).toBe(404);
        const staff = await staffTab(tess);
        await openQueue(staff);
        await visit(staff, `/staff/check-deposits/${gusSecond}`);
        await expect(title(staff)).toHaveText("Check deposit of $1,200.00");
        await expect(staff.locator("main")).toContainText("The images were deleted 30 days after the decision.");
        await expect(staff.locator("main img")).toHaveCount(0);
        await expect(staff.getByTestId("transfer-summary")).toContainText("Amount approved$1,200.00");
        await settle(staff);
        await w.design(staff, "staff review, images deleted");
        expect((await download(staff, `/api/v1/staff/check-deposits/${gusSecond}/images/front`)).status).toBe(404);
        await staff.close();
      },
      { expect: [api("/check-deposits/[id]/images/front", 404), api("/staff/check-deposits/[id]/images/front", 404)] },
    );

    // Eli's ($2,000.00, renews) and Fay's ($3,000.00, to checking), by the
    // days the jobs really ran.
    const eliHand = new Hand(2_000_00, t0);
    const fayHand = new Hand(3_000_00, t0);
    const upTo = (each: Hand, before: string) => {
      for (const day of [...new Set(runDays)].sort()) if (day > t0 && day < before) each.run(day);
    };

    await w.step(S.renew, async () => {
      const eliPage = await newTab();
      await signIn(eliPage, eli);
      const notice = await openNewest(eliPage, "certificate_maturing");
      await expect(notice.title).toHaveText("Certificate matures soon");
      await expect(notice.body).toContainText(`matures on ${formatLongDate(M)}. You chose to renew`);
      await expect(notice.body).toContainText("the interest rate would be 3.50% (APY 3.56%)");
      await w.design(eliPage, "maturity notice");
      const email = await expectEmail(eli, /matures soon/i);
      expect(email.text).toContain(formatLongDate(M));
      // To maturity, through the 1st of the month.
      for (const day of [`${year + 1}-01-01`, addDays(M, -1), M]) jobs(day);
      setClock(M, "10:00");
      upTo(eliHand, M);
      eliHand.accrueBefore(M);
      const renewedAt = eliHand.balanceCents;
      await visit(eliPage, `/accounts/${eliCertificate}`);
      await expect(eliPage.getByTestId("certificate-details")).toBeVisible();
      await settle(eliPage);
      const nextMaturity = `${year + 2}${M.slice(4)}`;
      await expect(eliPage.getByTestId("certificate-matures")).toHaveText(`${dateOf(nextMaturity)} · ${daysBetween(M, nextMaturity)} days left`);
      await expect(eliPage.getByTestId("certificate-rate")).toHaveText("3.50%");
      await expect(eliPage.getByTestId("starting-balance")).toHaveText(dollars(renewedAt));
      await expect(eliPage.getByTestId("current")).toHaveText(dollars(renewedAt));
      await expect(eliPage.getByTestId("certificate-grace")).toHaveText(`Grace period: you can close it without a penalty until ${formatDate(graceEnd)}.`);
      await expect(eliPage.locator("main")).toContainText(`Term 1: ${formatDate(t0)} to ${formatDate(M)} · 3.50% · Renewed`);
      await w.design(eliPage, "certificate renewed");
      const renewed = await openNewest(eliPage, "certificate_renewed");
      await expect(renewed.title).toHaveText("Certificate renewed");
      await expect(renewed.body).toContainText(`renewed for 12 months at an interest rate of 3.50% (APY 3.56%). It now matures on ${formatLongDate(nextMaturity)}. Until ${formatLongDate(graceEnd)} you can close it with no penalty.`);
      await expectEmail(eli, /renewed/i);
      // Closed in the grace period: no penalty.
      jobs(addDays(M, 3));
      setClock(addDays(M, 3), "10:00");
      eliHand.run(addDays(M, 3));
      const final = eliHand.final();
      await visit(eliPage, `/accounts/${eliCertificate}`);
      await expect(eliPage.getByTestId("certificate-details")).toBeVisible();
      await settle(eliPage);
      await eliPage.getByTestId("certificate-close").click();
      const dialog = eliPage.getByRole("dialog");
      await expect(dialog.getByTestId("close-figures")).toBeVisible();
      await expect(dialog.getByTestId("close-interest")).toHaveText(dollars(final.cents));
      await expect(dialog.getByTestId("close-penalty")).toHaveText(`No penalty: grace period until ${formatDate(graceEnd)}`);
      await expect(dialog.getByTestId("close-payout")).toHaveText(dollars(eliHand.balanceCents + final.cents));
      await w.design(eliPage, "close in the grace period");
      await dialog.getByTestId("confirm").click();
      await expect(eliPage.getByTestId("certificate-closed")).toBeVisible();
      await expect(eliPage.getByTestId("current")).toHaveText("$0.00");
      await expect(eliPage.locator("main")).toContainText("Closed in the grace period");
      expect((await rowsOn(eliPage)).filter((text) => text.includes("Early withdrawal penalty"))).toEqual([]);
      await eliPage.close();
    });

    await w.step(S.payOut, async () => {
      upTo(fayHand, M);
      fayHand.accrueBefore(M);
      const final = fayHand.final();
      const payout = fayHand.balanceCents + final.cents;
      const fayPage = await newTab();
      await signIn(fayPage, fay);
      const checking = await accountOf(fayPage, "checking");
      await openAccount(fayPage, "checking");
      const rows = await rowsOn(fayPage);
      const certificate = (await accountsOf(fayPage)).find((account) => account.id === fayCertificate)!;
      expect(row(rows, `From certificate ${certificate.maskedNumber}`)).toEqual({ date: dateOf(M), direction: "Credit", amount: `+${dollars(payout)}`, balance: expect.stringMatching(/^\$/) });
      expect(certificate.status).toBe("closed");
      expect(certificate.balanceCents).toBe(0);
      await w.design(fayPage, "checking with a payout");
      await visit(fayPage, `/accounts/${fayCertificate}`);
      await expect(fayPage.getByTestId("certificate-details")).toBeVisible();
      await settle(fayPage);
      await expect(fayPage.getByTestId("current")).toHaveText("$0.00");
      await expect(fayPage.locator("main")).toContainText("This certificate is closed.");
      expect(row(await rowsOn(fayPage), "Interest to date")).toEqual({ date: dateOf(M), direction: "Credit", amount: `+${dollars(final.cents)}`, balance: dollars(payout) });
      await w.design(fayPage, "certificate paid out");
      await openAccounts(fayPage);
      await expect(fayPage.getByTestId("account-certificate").getByTestId("certificate-matures")).toHaveText(`Closed ${dateOf(M)}`);
      const matured = await openNewest(fayPage, "certificate_paid_out");
      await expect(matured.title).toHaveText("Certificate matured");
      await expect(matured.body).toContainText(`${dollars(payout)}, with ${dollars(final.cents)} final interest, went to your checking ${checking.maskedNumber}, and the certificate is closed.`);
      await expectEmail(fay, /matured/i);
      await fayPage.close();
    });
  });

  // ── F: signed out ────────────────────────────────────────────────────
  await w.group([S.open, S.approve, S.narrow], async () => {
    await w.step(
      S.signedOut,
      async () => {
        const page = await newTab();
        await signIn(page, gus);
        await openAccount(page, "checking");
        await visit(page, "/move-money/check-deposits");
        await openMemberDeposit(page, gusSecond);
        await signOut(page);
        // Back through the deposit, the list and the checking pages.
        for (let i = 0; i < 3; i++) {
          await page.goBack();
          await expect(page).toHaveURL(/\/sign-in/);
          await ready(page);
          const seen = await page.content();
          expect(["$1,200.00", "$3,200.00", "Mobile check deposit", "Check deposit of"].filter((text) => seen.includes(text))).toEqual([]);
        }
        for (const route of ["/move-money/deposit-check", "/move-money/check-deposits", `/move-money/check-deposits/${gusSecond}`, "/accounts/certificates/new"]) {
          await visit(page, route);
          await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
        }
        // The staff member too.
        const staff = await staffTab(tess);
        await openQueue(staff);
        await visit(staff, `/staff/check-deposits/${gusSecond}`);
        await expect(title(staff)).toHaveText("Check deposit of $1,200.00");
        await settle(staff);
        await staff.getByRole("button", { name: "Sign out" }).click();
        await expect(staff).toHaveURL(/\/staff\/sign-in$/);
        await ready(staff);
        for (let i = 0; i < 2; i++) {
          await staff.goBack();
          await ready(staff);
          await expect(staff).toHaveURL(/\/staff\/sign-in/);
          const seen = await staff.content();
          expect(["$1,200.00", "Gus F.", "Check deposit of"].filter((text) => seen.includes(text))).toEqual([]);
        }
        await visit(staff, "/staff/check-deposits");
        await expect(staff).toHaveURL(/\/staff\/sign-in/);
        // Another member: Cleo's certificate and Gus's deposit are not found.
        const other = await newTab();
        await signIn(other, ida);
        for (const route of [`/certificates/${cleoCertificate}`, `/certificates/${cleoCertificate}/close-quote`, `/accounts/${cleoCertificate}`, `/check-deposits/${gusSecond}`]) {
          expect((await ask(other, route)).status, route).toBe(404);
        }
        expect((await ask(other, `/certificates/${cleoCertificate}/maturity`, "PUT", { action: "renew" })).status).toBe(404);
        await visit(other, `/accounts/${cleoCertificate}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        await w.design(other, "certificate not found");
        await visit(other, `/move-money/check-deposits/${gusSecond}`);
        await expect(other.getByTestId("not-found")).toBeVisible();
        expect(await other.content()).not.toContain("$1,200.00");
        // Maximiliana's certificate and deposit are as she left them.
        const own = await newTab();
        await signIn(own, max);
        expect(((await ask(own, `/certificates/${maxCertificate}`)).json.data.certificate as { status: string }).status).toBe("open");
        // Opened by the teller at 320 px: in review, nothing decided.
        expect(((await ask(own, `/check-deposits/${maxDeposit}`)).json.data.deposit as { status: string }).status).toBe("in_review");
      },
      {
        expect: [
          api("/certificates/[id]", 404),
          api("/certificates/[id]/close-quote", 404),
          api("/certificates/[id]/maturity", 404),
          api("/accounts/[id]", 404),
          api("/check-deposits/[id]", 404),
        ],
      },
    );
  });

  w.finish();
});
