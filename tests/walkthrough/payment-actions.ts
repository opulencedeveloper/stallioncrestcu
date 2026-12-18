import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { memberNav } from "./actions";
import { addDays, runJobs } from "./external-actions";
import { settle } from "./support";
import { expectTitle } from "./transfer-actions";

// Payees, bill payments and schedules in the browser (Phase 4B), and the
// walkthrough clock on dates in summer time as well as winter time.

// ── Time ────────────────────────────────────────────────────────────────

// That time in New York on that date, summer or winter.
export function nyMoment(date: string, time: string) {
  for (const offset of ["-05:00", "-04:00"]) {
    const moment = new Date(`${date}T${time}:00${offset}`);
    const there = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(moment);
    if (there.replace(",", "") === `${date} ${time}`) return moment;
  }
  throw new Error(`No such time in New York: ${date} ${time}`);
}

export function setClock(date: string, time: string) {
  execFileSync("npm", ["run", "--silent", "db:walkthrough-clock", "--", nyMoment(date, time).toISOString()], { env: process.env });
}

export function jobsAt(date: string, time: string) {
  setClock(date, time);
  runJobs();
}

// Memorial Day: the last Monday of May.
export function memorialDay(year: number) {
  for (let day = 31; ; day--) {
    const date = `${year}-05-${day}`;
    if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  }
}

export const lastDayOf = (month: string) => addDays(`${nextMonth(month)}-01`, -1);
const nextMonth = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
};

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
// The walkthrough's dates have no holiday but the ones named here.
export function businessDayOn(date: string, holidays: string[]) {
  let day = date;
  while ([0, 6].includes(weekday(day)) || holidays.includes(day)) day = addDays(day, 1);
  return day;
}
export const nextBusinessDay = (date: string, holidays: string[]) => businessDayOn(addDays(date, 1), holidays);

// ── Payees ──────────────────────────────────────────────────────────────

export interface Biller {
  category: string;
  name: string;
  last4: string;
}
export const ELECTRIC: Biller = { category: "Electricity", name: "Velmorra Electric", last4: "4410" };
export const ELECTRIC_TOO: Biller = { category: "Electricity", name: "Velmorra Electric", last4: "4427" };
export const WATER: Biller = { category: "Water", name: "Tolvane Water", last4: "2093" };
// Every payment here comes back: R03, no account found.
export const PHONE_RETURNS: Biller = { category: "Phone", name: "Corvaline Mobile", last4: "3304" };
export const INSURANCE: Biller = { category: "Insurance", name: "Kestlemere Insurance", last4: "8806" };
// Every payment here comes back: R02, the account is closed.
export const CARD_CLOSED: Biller = { category: "Credit card", name: "Ombrevale Card Services", last4: "5512" };
export const RENT: Biller = { category: "Rent", name: "Wrenholt Court Apartments", last4: "1162" };

export const billerName = ({ name, last4 }: Biller) => `${name} ••••${last4}`;
// As the choices and the review show it.
export const payeeOption = (biller: Biller, nickname?: string) => (nickname ? `${nickname}: ${billerName(biller)}` : billerName(biller));

export async function openPayees(page: Page) {
  await memberNav(page).getByRole("link", { name: "Move money" }).click();
  await expectTitle(page, "Move money");
  await page.locator("main").getByRole("link", { name: "Payees" }).click();
  await expectTitle(page, "Payees");
  await expect(page.getByTestId("payee-list").or(page.getByTestId("payees-empty"))).toBeVisible();
  await settle(page);
}

// On the page that adds one.
export async function chooseBiller(page: Page, { category, name, last4 }: Biller, nickname?: string) {
  await expectTitle(page, "Add a payee");
  await page.getByRole("radio", { name: category, exact: true }).check();
  await page.getByRole("radio", { name, exact: true }).check();
  await page.getByRole("radio", { name: `Account ••••${last4}`, exact: true }).check();
  if (nickname) await page.getByLabel("Nickname (optional)").fill(nickname);
}
export const pressAddPayee = (page: Page) => page.getByRole("button", { name: "Add payee" }).click();

export const payeeRow = (page: Page, { name, last4 }: Biller) => page.getByTestId("payee").filter({ hasText: name }).filter({ hasText: `Account ••••${last4}` });

// From the list of payees and back to it.
export async function addPayee(page: Page, biller: Biller, nickname?: string) {
  await openPayees(page);
  await page.locator("main").getByRole("link", { name: "Add a payee" }).click();
  await expect(page.getByRole("radio").first()).toBeVisible();
  await chooseBiller(page, biller, nickname);
  await pressAddPayee(page);
  await expectTitle(page, "Payees");
  await expect(payeeRow(page, biller)).toBeVisible();
  await settle(page);
}

// ── Schedules ───────────────────────────────────────────────────────────

export async function openSchedules(page: Page) {
  await memberNav(page).getByRole("link", { name: "Move money" }).click();
  await expectTitle(page, "Move money");
  await page.locator("main").getByRole("link", { name: "Schedules" }).click();
  await expectTitle(page, "Schedules");
  await expect(page.getByTestId("schedules-active").or(page.getByTestId("schedules-empty"))).toBeVisible();
  await settle(page);
}

export const scheduleRow = (page: Page, id: string) => page.locator(`[data-testid="schedule-row"][data-schedule="${id}"]`);

// From the list to the schedule's own page.
export async function openSchedule(page: Page, id: string) {
  await openSchedules(page);
  await scheduleRow(page, id).click();
  await expect(page.getByTestId("schedule-next-steps")).toBeVisible();
  await settle(page);
}

// On the done step of a new schedule: its id, from the link to it.
export async function setUpSchedule(page: Page) {
  await page.getByTestId("transfer-send").click();
  await expectTitle(page, "Schedule set up");
  await expect(page.getByTestId("schedule-done")).toBeVisible();
  await settle(page);
  const href = await page.locator("main").getByRole("link", { name: "View schedule" }).getAttribute("href");
  return href!.split("/").pop()!;
}

// "2027-05-11 made", oldest first; the page lists the newest first.
export const datesOn = async (page: Page) =>
  (
    await page
      .getByTestId("schedule-dates")
      .locator("li")
      .evaluateAll((items) => items.map((item) => `${item.getAttribute("data-date")} ${item.getAttribute("data-result")}`))
  ).reverse();
export const upcomingOn = (page: Page) =>
  page
    .getByTestId("schedule-upcoming")
    .locator("li")
    .evaluateAll((items) => items.map((item) => item.getAttribute("data-date")));

export async function expectSchedule(page: Page, id: string, status: string, dates: string[]) {
  await openSchedule(page, id);
  await expect(page.getByTestId("schedule-status")).toHaveText(status);
  if (dates.length) expect(await datesOn(page)).toEqual(dates);
  else await expect(page.getByTestId("schedule-dates")).toHaveCount(0);
}

// On a schedule's page: a button, its dialog, and the answer.
export async function scheduleAction(page: Page, button: "Skip next" | "Cancel schedule") {
  await page.locator("main").getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("confirm").click();
  await expect(page.getByTestId("schedule-notice")).toBeVisible();
  await settle(page);
}
