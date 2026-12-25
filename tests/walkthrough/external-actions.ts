import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { formatCents } from "@/utils/money";
import { memberNav } from "./actions";
import { settle } from "./support";
import { expectTitle, openMoveMoney, review, send, type Details } from "./transfer-actions";

// Transfers with other banks in the browser, and the walkthrough's own
// clock and jobs. Dates are worked out here, not read from the app.

// ── Time ────────────────────────────────────────────────────────────────

// The spec's calendar hangs on a weekend with a holiday: the Monday in
// January that the Federal Reserve is closed (Martin Luther King Jr. Day,
// the third Monday). The week before it and the four after it have no other.
export function holidayMonday(now = new Date()) {
  for (let year = now.getUTCFullYear(); ; year++) {
    const firstWeekday = new Date(Date.UTC(year, 0, 1)).getUTCDay();
    const monday = `${year}-01-${15 + ((8 - firstWeekday) % 7)}`;
    if (moment(addDays(monday, -7), "09:00") > now) return monday;
  }
}

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
// January to early March: New York is five hours behind UTC.
const moment = (date: string, time: string) => new Date(`${date}T${time}:00-05:00`);
const words = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(`${date}T00:00:00Z`));
export const dateOf = (date: string) => words(date, { dateStyle: "medium" });
export const weekdayOf = (date: string) => words(date, { weekday: "long", month: "long", day: "numeric" });

export function moveClock(date: string, time: string) {
  execFileSync("npm", ["run", "--silent", "db:walkthrough-clock", "--", moment(date, time).toISOString()], { env: process.env });
}

// The jobs that move transfers (Phases 4A and 4B), as the owner runs them.
// The month jobs of Phase 5A (interest and the fee) are left out here: the
// money these specs keep by hand has no interest or fee in it. The Phase
// 5A spec runs everything that is due (runAllJobs).
const TRANSFER_JOBS = ["schedules", "ach-cutoff", "ach-settlement", "ach-returns", "hold-release"];
export function runJobs() {
  const printed = execFileSync("npm", ["run", "--silent", "jobs:run", "--", ...TRANSFER_JOBS, "--database", "walkthrough"], { env: process.env, encoding: "utf8" });
  expect(printed).toContain("ach-cutoff");
  expect(printed).not.toContain("FAILED");
}

// Everything that is due, the month jobs too (Phase 5A).
export function runAllJobs() {
  const printed = execFileSync("npm", ["run", "--silent", "jobs:run", "--", "due", "--database", "walkthrough"], { env: process.env, encoding: "utf8" });
  expect(printed).toContain("monthly-fee");
  expect(printed).not.toContain("FAILED");
  return printed;
}

export function runJobsAt(date: string, time: string) {
  moveClock(date, time);
  runJobs();
}

// ── Money kept by hand ──────────────────────────────────────────────────

type AccountType = "checking" | "savings";

export interface Line {
  date: string;
  text: string;
  cents: number;
  balanceCents: number;
}

// What a member's accounts and history should show.
export class Wallet {
  readonly lines: Record<AccountType, Line[]> = { checking: [], savings: [] };
  readonly held: Record<AccountType, number> = { checking: 0, savings: 0 };
  readonly current: Record<AccountType, number>;

  constructor(opened: Record<AccountType, number>) {
    this.current = { ...opened };
  }

  available(type: AccountType) {
    return this.current[type] - this.held[type];
  }

  // Newest first, like the page. Money out is negative.
  post(type: AccountType, date: string, text: string, cents: number) {
    this.current[type] += cents;
    this.lines[type].unshift({ date, text, cents, balanceCents: this.current[type] });
  }

  row({ date, text, cents, balanceCents }: Line) {
    return [dateOf(date), text, cents > 0 ? "Credit" : "Debit", formatCents(cents, { sign: "always" }), formatCents(balanceCents)].join(" | ");
  }

  rows(type: AccountType, count?: number) {
    return this.lines[type].slice(0, count).map((line) => this.row(line));
  }
}

export async function expectMoney(page: Page, wallet: Wallet) {
  // From another page: staying on Home asks for nothing new.
  await memberNav(page).getByRole("link", { name: "Security" }).click();
  await expectTitle(page, "Security");
  await memberNav(page).getByRole("link", { name: "Home" }).click();
  for (const type of ["checking", "savings"] as const) {
    const card = page.getByTestId(`account-${type}`);
    await expect(card.getByTestId("available")).toHaveText(formatCents(wallet.available(type)));
    await expect(card.getByTestId("current")).toHaveText(formatCents(wallet.current[type]));
  }
}

// ── Linked accounts ─────────────────────────────────────────────────────

export interface Sample {
  bank: string;
  type: "Checking" | "Savings";
  number: string;
  name: string;
}
// Made up: no bank has it, and it is never kept.
export const SAMPLE_ROUTING = "880000016";
const sample = (bank: string, type: Sample["type"], last4: string): Sample => ({ bank, type, number: `99001234${last4}`, name: `${bank} ${type} ••••${last4}` });
// How each one answers: README.md.
export const WORKS = sample("Larkmoor Bank", "Checking", "4021");
export const ALSO_WORKS = sample("Brindlecove Bank", "Checking", "6662");
export const NO_ACCOUNT = sample("Tarnwick Bank", "Savings", "9083");
export const NO_MONEY = sample("Ferrowmere Bank", "Checking", "1174");
export const CLOSED = sample("Osterfell Bank", "Checking", "5508");

export async function openLinkedAccounts(page: Page) {
  await memberNav(page).getByRole("link", { name: "Move money" }).click();
  await expectTitle(page, "Move money");
  await page.locator("main").getByRole("link", { name: "Linked accounts" }).click();
  await expectTitle(page, "Linked accounts");
  await expect(page.getByTestId("linked-list").or(page.getByTestId("linked-empty"))).toBeVisible();
  await settle(page);
}

// On the page that links one.
export async function chooseSample(page: Page, { bank, type, number }: Sample, nickname?: string) {
  await expectTitle(page, "Link an account");
  // The bank is typed, not chosen (owner, 2026-12-25), with any 9-digit
  // routing number; the last 4 of the account number decide its answers.
  await page.getByRole("textbox", { name: "Bank name" }).fill(bank);
  await page.getByRole("textbox", { name: "Routing number" }).fill(SAMPLE_ROUTING);
  await page.getByRole("radio", { name: type, exact: true }).check();
  await page.getByRole("textbox", { name: "Account number", exact: true }).fill(number);
  await page.getByRole("textbox", { name: "Account number again" }).fill(number);
  if (nickname) await page.getByLabel("Nickname (optional)").fill(nickname);
}
export const pressReviewLink = (page: Page) => page.getByRole("button", { name: "Review", exact: true }).click();
// From the details, through the review with the last 4 only.
export async function pressLink(page: Page) {
  await pressReviewLink(page);
  await expectTitle(page, "Check the account");
  await page.getByRole("button", { name: "Link account" }).click();
}

// From the list of linked accounts and back to it.
export async function link(page: Page, chosen: Sample, nickname?: string) {
  await openLinkedAccounts(page);
  await page.locator("main").getByRole("link", { name: "Link an account" }).click();
  await chooseSample(page, chosen, nickname);
  await pressLink(page);
  await expectTitle(page, "Linked accounts");
  await expect(linkedRow(page, chosen)).toBeVisible();
  await settle(page);
}

export const linkedRow = (page: Page, { name }: Sample) => page.getByTestId("linked-account").filter({ hasText: name });

// ── Transfers ───────────────────────────────────────────────────────────

// Details, review, done. Returns the reference.
export async function submitExternal(page: Page, details: Details) {
  await openMoveMoney(page, "external");
  await review(page, details);
  return send(page, "external");
}

export async function openTransfers(page: Page) {
  await memberNav(page).getByRole("link", { name: "Move money" }).click();
  await expectTitle(page, "Move money");
  await page.locator("main").getByRole("link", { name: "Your transfers" }).click();
  await expectTitle(page, "Your transfers");
  await expect(page.getByTestId("transfer-list").or(page.getByTestId("transfers-empty"))).toBeVisible();
  await settle(page);
}

export const transferRow = (page: Page, reference: string) => page.locator(`[data-testid="transfer-row"][data-reference="${reference}"]`);

// From the list to the transfer's own page.
export async function openTransfer(page: Page, reference: string) {
  await openTransfers(page);
  await transferRow(page, reference).getByRole("link").click();
  await expect(page.getByTestId("transfer-reference")).toHaveText(reference);
  await settle(page);
}

// "processing Jan 12, 2027", in order.
export const stepsOn = (page: Page) =>
  page.getByTestId("transfer-steps").getByRole("listitem").evaluateAll((items) => items.map((item) => `${item.getAttribute("data-step")} ${item.querySelector("span")!.textContent}`));

export async function expectState(page: Page, reference: string, state: string, steps: [string, string][]) {
  await openTransfer(page, reference);
  await expect(page.getByTestId("transfer-status")).toHaveText(state);
  expect(await stepsOn(page)).toEqual(steps.map(([step, date]) => `${step} ${dateOf(date)}`));
}

export const cancelButton = (page: Page) => page.locator("main").getByRole("button", { name: "Cancel transfer" });

// On the transfer's page, from the button to the answer.
export async function pressCancel(page: Page) {
  await cancelButton(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("confirm").click();
  await expect(page.getByTestId("cancel-notice")).toBeVisible();
  await settle(page);
}
