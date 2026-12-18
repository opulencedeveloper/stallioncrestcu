import { execFileSync } from "node:child_process";
import { expect, type Page, type Response } from "@playwright/test";
import { formatCents } from "@/utils/money";
import { memberNav } from "./actions";
import { settle } from "./support";

// What a member does to move money, and what they should see.

export type Kind = "internal" | "p2p" | "external" | "billpay";
export const TITLES: Record<Kind, string> = { internal: "Between my accounts", p2p: "To another member", external: "To or from another bank", billpay: "Pay a bill" };
export const SENT: Record<Kind, string> = { internal: "Money moved", p2p: "Money sent", external: "Transfer submitted", billpay: "Payment submitted" };
export const MONEY_POST = /\/api\/v1\/transfers\/(internal|member|external|billpay)$/;

const DIRECTIONS = { out: "Send to another bank", in: "Bring from another bank" };

const title = (page: Page) => page.getByRole("heading", { level: 1 });
export const expectTitle = (page: Page, text: string) => expect(title(page)).toHaveText(text);

export async function openMoveMoney(page: Page, kind: Kind) {
  await memberNav(page).getByRole("link", { name: "Move money" }).click();
  await expectTitle(page, "Move money");
  await page.getByRole("button", { name: TITLES[kind] }).click();
  await expectTitle(page, TITLES[kind]);
  await expect(page.locator("#transfer-amount")).toBeVisible();
  await settle(page);
}

export interface Details {
  // With another bank: "from" is then the account here, whichever way.
  direction?: "out" | "in";
  linked?: string;
  from?: "Checking" | "Savings";
  to?: "Checking" | "Savings";
  recipient?: string;
  payee?: string;
  amount?: string;
  note?: string;
  // When (D54): a date, or a repeating rule.
  date?: string;
  repeat?: Repeat;
}

export interface Repeat {
  frequency: "weekly" | "biweekly" | "monthly";
  monthDay?: string;
  startDate: string;
  endCount?: number;
  endDate?: string;
}

async function choose(page: Page, id: string, name: string) {
  const option = page.locator(`#transfer-${id} option`, { hasText: name });
  await page.locator(`#transfer-${id}`).selectOption((await option.getAttribute("value"))!);
}

export async function fillDetails(page: Page, { direction, from, to, linked, recipient, payee, amount, note, date, repeat }: Details) {
  if (direction) await page.getByRole("radio", { name: DIRECTIONS[direction] }).check();
  if (from) await choose(page, "fromId", from);
  if (to) await choose(page, "toId", to);
  if (linked) await choose(page, "linkedId", linked);
  if (recipient !== undefined) await page.locator("#transfer-recipient").fill(recipient);
  if (amount !== undefined) await page.locator("#transfer-amount").fill(amount);
  if (note !== undefined) await page.locator("#transfer-note").fill(note);
  if (payee) await choose(page, "payeeId", payee);
  const when = page.getByRole("group", { name: "When" });
  if (date === undefined && !repeat && (await when.count())) await when.getByRole("radio", { name: "Now" }).check();
  if (date !== undefined) {
    await when.getByRole("radio", { name: "On a date" }).check();
    await page.locator("#transfer-date").fill(date);
  }
  if (repeat) {
    await when.getByRole("radio", { name: "Repeating" }).check();
    await page.locator("#transfer-frequency").selectOption(repeat.frequency);
    if (repeat.monthDay) await page.locator("#transfer-monthDay").selectOption(repeat.monthDay);
    await page.locator("#transfer-startDate").fill(repeat.startDate);
    const ends = page.getByRole("group", { name: "Ends" });
    if (repeat.endCount !== undefined) {
      await ends.getByRole("radio", { name: "After a number of payments" }).check();
      await page.locator("#transfer-endCount").fill(String(repeat.endCount));
    } else if (repeat.endDate) {
      await ends.getByRole("radio", { name: "On a date" }).check();
      await page.locator("#transfer-endDate").fill(repeat.endDate);
    }
  }
}

export const reviewTitle = ({ date, repeat, payee }: Details) => (date || repeat ? "Review your schedule" : payee ? "Review your payment" : "Review your transfer");
export const pressReview = (page: Page) => page.getByRole("button", { name: "Review", exact: true }).click();

export async function review(page: Page, details: Details) {
  await fillDetails(page, details);
  await pressReview(page);
  await expectTitle(page, reviewTitle(details));
  await settle(page);
}

// The list on review and done: what is on screen, by its label.
export async function summary(page: Page): Promise<Record<string, string>> {
  return Object.fromEntries(
    await page.getByTestId("transfer-summary").locator("> div").evaluateAll((rows) => rows.map((row) => [row.querySelector("dt")!.textContent, row.querySelector("dd")!.textContent])),
  );
}

export async function expectDone(page: Page, kind: Kind) {
  await expectTitle(page, SENT[kind]);
  await expect(page.getByTestId("transfer-reference")).toHaveText(/^[A-Z0-9-]{8,}$/);
  await settle(page);
  return page.getByTestId("transfer-reference").innerText();
}

// Presses the button on the review step. Returns the reference.
export async function send(page: Page, kind: Kind) {
  await page.getByTestId("transfer-send").click();
  return expectDone(page, kind);
}

export async function transfer(page: Page, kind: Kind, details: Details) {
  await openMoveMoney(page, kind);
  await review(page, details);
  return send(page, kind);
}

export const errorAt = (page: Page, field: string) => page.locator(`#transfer-${field}-helper-text`);

export async function expectAvailable(page: Page, cents: Record<"checking" | "savings", number>) {
  await memberNav(page).getByRole("link", { name: "Home" }).click();
  for (const [type, amount] of Object.entries(cents)) await expect(page.getByTestId(`account-${type}`).getByTestId("available")).toHaveText(formatCents(amount));
}

// Still the page that was loaded at the start: nothing reloaded it.
export const markPage = (page: Page) => page.evaluate(() => void ((window as unknown as { marked: boolean }).marked = true));
export const isMarked = (page: Page) => page.evaluate(() => Boolean((window as unknown as { marked?: boolean }).marked));

// Through holdService in the walkthrough database; there is no route.
export function setHold(email: string, type: "checking" | "savings", cents?: number) {
  execFileSync("npm", ["run", "--silent", "db:walkthrough-hold"], { env: { ...process.env, WALKTHROUGH_HOLD: JSON.stringify({ email, type, cents }) } });
}

// Everything the API and the pages gave this person.
export function listen(page: Page) {
  const seen: string[] = [];
  const reading: Promise<unknown>[] = [];
  page.on("response", (response: Response) => {
    const { pathname } = new URL(response.url());
    const isPage = response.request().isNavigationRequest();
    if (pathname.startsWith("/api/v1/") || isPage) reading.push(response.text().then((text) => seen.push(text), () => undefined));
  });
  return async () => {
    await Promise.all(reading);
    return seen.join("\n");
  };
}

// Notes, in the same moment a step's heading appears, whether it has focus.
// Focus that comes a moment later takes it from someone already pressing Tab.
export async function watchHeadings(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = [];
    let last = document.querySelector("h1")?.textContent;
    new MutationObserver(() => {
      const heading = document.querySelector("h1");
      if (!heading || heading.textContent === last) return;
      last = heading.textContent;
      seen.push(`${last}: ${document.activeElement === heading ? "focused" : "not focused yet"}`);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    Object.assign(window, { headingsSeen: seen });
  });
  return () => page.evaluate(() => [...(window as unknown as { headingsSeen: string[] }).headingsSeen]);
}
