import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PastMember } from "../support/history";
import { formatDate } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { memberNav } from "./actions";
import { settle } from "./support";

// What a member does on the account pages, and what they should see there,
// worked out from the history that was posted (walkthrough-history.ts).

export interface ExpectedRow {
  date: string;
  memo: string;
  type: "opening_deposit" | "internal_transfer";
  isCredit: boolean;
  cents: number;
  balanceCents: number;
}

// Newest first, like the page.
export function expectedRows(member: PastMember, account: "checking" | "savings", openingCents: number): ExpectedRow[] {
  let balanceCents = openingCents;
  const rows: ExpectedRow[] = [{ date: member.openedOn, memo: "Opening deposit", type: "opening_deposit", isCredit: true, cents: openingCents, balanceCents }];
  for (const transfer of member.transfers) {
    const isCredit = Boolean(transfer.toChecking) === (account === "checking");
    balanceCents += isCredit ? transfer.amountCents : -transfer.amountCents;
    rows.push({ date: transfer.date, memo: transfer.memo, type: "internal_transfer", isCredit, cents: transfer.amountCents, balanceCents });
  }
  return rows.reverse();
}

// A row as a person reads it, the same from the list and from the table.
const asShown = (row: ExpectedRow) =>
  [formatDate(row.date), row.memo, row.isCredit ? "Credit" : "Debit", formatCents(row.isCredit ? row.cents : -row.cents, { sign: "always" }), formatCents(row.balanceCents)].join(" | ");
export const shown = (rows: ExpectedRow[]) => rows.map(asShown);

// The rows on screen: the list on phones and tablets, the table on desktop.
export async function rowsOn(page: Page) {
  return page.locator('[data-testid="transaction"]:visible').evaluateAll((rows) =>
    rows.map((row) => {
      const text = row.textContent ?? "";
      const [amount, balance] = [...row.querySelectorAll("[data-amount]")].map((el) => el.textContent);
      const memo = row.querySelector("[data-testid=transaction-memo]")?.textContent;
      return [/[A-Z][a-z]{2} \d{1,2}, \d{4}/.exec(text.replace(memo ?? "", ""))?.[0], memo, /(Credit|Debit) [+−]\$/.exec(text)?.[1], amount, balance].join(" | ");
    }),
  );
}

export const referencesOn = (page: Page) =>
  page.locator('[data-testid="transaction"]:visible .tabular').evaluateAll((els) => els.map((el) => el.textContent ?? "").filter((text) => /^[A-Z0-9-]{8,}$/.test(text)));

export async function showAll(page: Page) {
  const more = page.getByRole("button", { name: "Show more" });
  const status = page.getByTestId("transactions-shown");
  await expect(status).toBeVisible();
  let clicks = 0;
  while (await more.isVisible()) {
    const before = await status.innerText();
    await more.click();
    await expect(status).not.toHaveText(before);
    await settle(page);
    clicks += 1;
  }
  return clicks;
}

export async function openAccounts(page: Page) {
  await memberNav(page).getByRole("link", { name: "Accounts" }).click();
  await expect(page).toHaveURL(/\/accounts$/);
  await expect(page.getByTestId("accounts")).toBeVisible();
}

// From the navigation to the account. Returns its address.
export async function openAccount(page: Page, type: "checking" | "savings") {
  await openAccounts(page);
  await page.getByTestId(`account-${type}`).getByRole("link").click();
  await expect(page).toHaveURL(/\/accounts\/[a-z2-9]{20}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^${type} ••••\\d{4}$`, "i"));
  await expect(page.getByTestId("transactions-shown")).toBeVisible();
  await settle(page);
  return new URL(page.url()).pathname;
}

export async function openFilters(page: Page) {
  const button = page.getByRole("button", { name: /^Filters/ });
  if ((await button.getAttribute("aria-expanded")) === "false") await button.click();
  await expect(page.locator("#filter-search")).toBeVisible();
}

// The history for the filters now in the address: rows, or the line that says
// there are none. A quiet page is not enough: there is a moment between the
// new address and its request when nothing is open and only the skeleton shows.
const historyShown = (page: Page) => expect(page.getByTestId("transactions-shown").or(page.getByTestId("transactions-empty"))).toBeVisible();

// For filters that differ from those in use: the address has to change.
export async function applyFilters(page: Page) {
  const before = page.url();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).not.toHaveURL(before);
  await historyShown(page);
  await settle(page);
}

export async function clearFilters(page: Page) {
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
  await historyShown(page);
  await settle(page);
}

export async function downloadCsv(page: Page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
  return { name: download.suggestedFilename(), text: new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(await download.path())) };
}

export interface PdfText {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PdfPage {
  width: number;
  height: number;
  items: PdfText[];
}

// Prints the page to a PDF, as "Save as PDF" does, and reads its text back
// with positions. Written under test-results/ only (git-ignored).
export async function printPdf(page: Page, name: string): Promise<PdfPage[]> {
  const file = path.join("test-results", "pdf", name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = await page.pdf({ path: file, format: "Letter", preferCSSPageSize: true });
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, verbosity: 0 });
  const pdf = await task.promise;
  const pages: PdfPage[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const sheet = await pdf.getPage(number);
    const [, , width, height] = sheet.view;
    const { items } = await sheet.getTextContent();
    pages.push({
      width,
      height,
      items: items.flatMap((item) =>
        "str" in item && item.str.trim() ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height }] : [],
      ),
    });
  }
  await task.destroy();
  return pages;
}

// The text of a page, line by line from the top.
export function pdfLines({ items }: PdfPage) {
  const lines = new Map<number, PdfText[]>();
  for (const item of items) {
    const key = [...lines.keys()].find((y) => Math.abs(y - item.y) < 2) ?? item.y;
    lines.set(key, [...(lines.get(key) ?? []), item]);
  }
  return [...lines.entries()].sort(([a], [b]) => b - a).map(([y, line]) => ({
    y,
    text: line.sort((a, b) => a.x - b.x).map((item) => item.text.trim()).join(" ").replace(/\s+/g, " "),
  }));
}
