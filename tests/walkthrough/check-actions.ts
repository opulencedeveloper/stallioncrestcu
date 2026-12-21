import { expect, type Page } from "@playwright/test";
import type { DrawnCheck } from "@/types/check-deposit";
import { formatDate } from "@/utils/date";
import { formatCents } from "@/utils/money";
import { memberNav, visit } from "./actions";
import { settle } from "./support";
import { expectTitle } from "./transfer-actions";

// What a member does with a check the app draws (D101), for every spec that
// deposits one.

const FOOTER = "Student project. Not a real financial institution.";

export async function openDeposit(page: Page) {
  await memberNav(page).getByRole("link", { name: "Move money" }).click();
  await expectTitle(page, "Move money");
  await page.getByTestId("choose-deposit-check").click();
  await expectTitle(page, "Deposit a check");
  await expect(page.getByTestId("get-check")).toBeVisible();
  await settle(page);
}

// "Get a check to deposit": the record the server answered with, once the
// page has drawn it.
export async function getCheck(page: Page, amount: string) {
  await page.locator("#check-amount").fill(amount);
  const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/check-deposits/checks" && response.request().method() === "POST");
  await page.getByTestId("get-check").click();
  const made = await answer;
  expect(made.status()).toBe(201);
  const { check } = ((await made.json()) as { data: { check: DrawnCheck } }).data;
  await expect(page.getByTestId("check-front")).toBeVisible();
  await expect(page.locator("#deposit-amountCents")).toBeVisible();
  await settle(page);
  return check;
}

// Both sides as drawn: the markup, to compare the member's with staff's.
export const drawingOn = (page: Page) => Promise.all((["front", "back"] as const).map((side) => page.getByTestId(`check-${side}`).innerHTML()));

// Every value of the record is on the drawing and in its text version, and
// nothing about it is an image file.
export async function expectDrawn(page: Page, check: DrawnCheck) {
  const front = page.getByTestId("check-front");
  const back = page.getByTestId("check-back");
  const [year, month, day] = check.writtenOn.split("-");
  for (const value of [check.payer, check.payee, formatCents(check.amountCents), check.number, `${month}/${day}/${year}`, check.bankName, check.routingNumber, check.accountNumber, FOOTER]) await expect(front).toContainText(value);
  for (const value of [check.payee, check.backNumber, FOOTER]) await expect(back).toContainText(value);
  await expect(front).toHaveAccessibleName("Front of the check");
  await expect(back).toHaveAccessibleName("Back of the check");
  await expect(page.locator("main img, main image, main canvas, main picture")).toHaveCount(0);
  const text = page.getByTestId("check-text");
  const button = page.getByRole("button", { name: "Read the check as text" });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(text).toBeVisible();
  for (const value of [check.payer, check.payee, formatCents(check.amountCents), check.number, formatDate(check.writtenOn), check.bankName, check.routingNumber, check.accountNumber, check.backNumber, FOOTER]) await expect(text).toContainText(value);
}

// The account and the amount as typed, up to the review page.
export async function reviewDeposit(page: Page, account: "Checking" | "Savings", amount: string) {
  const option = page.locator("#deposit-accountId option", { hasText: account });
  await page.locator("#deposit-accountId").selectOption((await option.first().getAttribute("value"))!);
  await page.locator("#deposit-amountCents").fill(amount);
  await page.getByTestId("deposit-review").click();
  await expectTitle(page, "Review your deposit");
  await settle(page);
}

export async function expectSubmitted(page: Page) {
  await expectTitle(page, "Deposit submitted");
  await expect(page.getByTestId("deposit-done")).toHaveText("Submitted. We'll tell you when it's reviewed. Your available balance doesn't change until then.");
  await settle(page);
  return (await page.locator("main").getByRole("link", { name: "View this deposit" }).getAttribute("href"))!.split("/").pop()!;
}

// From a check on the page to the submitted deposit's id.
export async function submitCheck(page: Page, account: "Checking" | "Savings", amount: string, beforeSubmit?: () => Promise<void>) {
  await reviewDeposit(page, account, amount);
  await beforeSubmit?.();
  await page.getByTestId("deposit-submit").click();
  return expectSubmitted(page);
}

// All of it: a new check for the amount, deposited with the same amount.
export async function depositNewCheck(page: Page, account: "Checking" | "Savings", amount: string) {
  await visit(page, "/move-money/deposit-check");
  await expectTitle(page, "Deposit a check");
  await settle(page);
  await getCheck(page, amount);
  return submitCheck(page, account, amount);
}

// A check not deposited yet, or free again after a rejection, chosen from
// the page's list.
export async function chooseWaiting(page: Page, check: DrawnCheck) {
  await page.getByRole("button", { name: `Deposit this check: ${formatCents(check.amountCents)}, check no. ${check.number}`, exact: true }).click();
  await expect(page.getByTestId("check-front")).toContainText(check.number);
  await settle(page);
}
