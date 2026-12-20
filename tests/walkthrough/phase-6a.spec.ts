import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import mongoose from "mongoose";
import { StaffRole } from "@/lib/server/staff/enum";
import { formatLongDate } from "@/utils/date";
import { assertTestDatabase } from "../support/db-guard";
import { expectHome, focusStop, ready, requestsDuring, submitSignIn, visit, type FocusStop } from "./actions";
import { addDays, holidayMonday, runAllJobs } from "./external-actions";
import { emailsTo } from "./mailbox";
import { openNewest, openNotifications } from "./notification-actions";
import { setClock } from "./payment-actions";
import { Authenticator, confirmSetup, enterCode, recoveryCodes, requestReset, submitStaffSignIn } from "./security-actions";
import { settle, Walkthrough } from "./support";
import { expectTitle } from "./transfer-actions";

// Phase 6A browser walkthrough (PROJECT_SPEC.md, architecture.md §10): the
// staff console's member search and read-only member view (D67, D68),
// staff holds and the early release of check-deposit holds (D69, D70),
// member lock and unlock (D71, D72) and sign-out of all devices (D73).
// Runs after 5B, whose clock ends early in the year after its own. Its
// members are made here (npm run db:walkthrough-member), and its staff by
// npm run db:walkthrough-staff (first sign-in sets up two-step sign-in).
//
// Timeline (Y = 5B's year + 1): G = the first Monday of March Y. Steps 1 to
// 5 on G; step 6 runs the jobs day by day from G; H = G + 14 days (a
// Monday) for steps 7 to 14, the hold of step 10 until H + 3, the check of
// step 13 approved on H and collected on H + 2; steps 15 to 18 on H + 3.

const S = {
  support: "A support user signs in with two-step sign-in and sees only Home, Members and (since 6B) the Audit log, and the Members tool on the home page",
  search: "Search by Member number, by email typed in capitals, by a last-name prefix with a first name; two letters refused in words under the field; no results says so",
  memberPage: "The member page: profile, accounts with balances, holds, cards, check deposits, scheduled transfers and payees; the account page with the history; no field to edit anything",
  lock: "Support locks a member: the sentence of the dialog; the member's other tab goes to sign-in; signing in gives the generic message; an email that says access is locked, without the reason; paying the locked member is answered as for an unknown member",
  reset: "A password reset for the locked member shows the same page as any email, sends no code, and the member stays locked",
  lockedSchedule: "The clock passes a locked member's schedule date: skipped with member_locked, with an email; money from another bank already on its way still posts",
  unlock: "Support unlocks: the member signs in again, gets the unlock email, and the notification center lists the lock, the unlock and the skipped date",
  revoke: "Sign out of all devices: both of the member's tabs go to sign-in; an email and a notification",
  teller: "A teller sees Members and Check deposits, no lock or sign-out controls, and the lock API refuses",
  hold: "A teller places a hold with a reason and an until date: the confirm dialog's sentence; a double press places one; the member sees the lower available balance, Held by Stallion Crest and the reason in words, never the note; a notification and an email; a transfer above the available balance is refused naming the amount",
  overAvailable: "A hold above the available balance is refused under the amount; a certificate has no Place a hold and the API refuses one",
  release: "Release a hold: the sentence of the dialog; the money is available again; a notification; a double press releases once",
  early: "A check deposit approved; the teller releases its hold early with a reason; Funds available early; the check is still collected on its day",
  transferHold: "A transfer to another bank waiting: its hold has no release control and says it ends with its transfer; the API refuses hold_not_releasable",
  until: "The clock passes the hold's until date: the job releases it and the member is told",
  keyboard: "Keyboard only: search, the member page, place and release a hold, lock; focus always visible",
  narrow: "320 px wide with the longest names and the largest amounts, every new staff page and the member's hold: nothing is cut off",
  signedOut: "After staff sign-out nothing shows; a member can't open a staff page or route; a made-up member id is not found",
} as const;

const api = (route: string, status: number | string) => ({ path: `/api/v1${route}`, status });
const FOOTER = "Student project. Not a real financial institution.";
const STAFF_MFA_API = "/api/v1/staff/auth/mfa";
const SESSION_OVER = ["/members/me", "/accounts", "/notifications", "/notifications/unread-count", "/auth/refresh", "/transfers", "/schedules", "/cards"].map((route) => api(route, 401));
const MEMBER = "/staff/members/[id]";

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
interface HoldRow {
  id: string | null;
  kind: string;
  amountCents: number;
  releasable: boolean;
  status: string;
}
interface StaffView {
  member: { id: string; memberNumber: string; status: string };
  accounts: (AccountRow & { holds: HoldRow[] })[];
}

// Read only, in the walkthrough database.
async function walkthroughDb<T>(read: (db: mongoose.mongo.Db) => Promise<T>) {
  const database = process.env.MONGODB_WALKTHROUGH_DB_NAME;
  assertTestDatabase(database, "_walkthrough");
  const client = new mongoose.mongo.MongoClient(process.env.MONGODB_URI!);
  try {
    return await read(client.db(database));
  } finally {
    await client.close();
  }
}
const glBalance = (code: string) => walkthroughDb(async (db) => ((await db.collection("accounts").findOne({ kind: "internal", glCode: code }))?.balanceCents as number | undefined) ?? 0);
const transferStatus = (reference: string) => walkthroughDb(async (db) => (await db.collection("transfers").findOne({ reference }))?.status as string | undefined);
const scheduleDates = (email: string) =>
  walkthroughDb(async (db) => {
    const member = await db.collection("members").findOne({ email });
    const schedules = await db.collection("schedules").find({ memberId: member!._id }).toArray();
    return db.collection("schedule_dates").find({ scheduleId: { $in: schedules.map(({ _id }) => _id) } }).toArray();
  });

test("phase 6a walkthrough", async ({ browser }, info) => {
  test.setTimeout(60 * 60_000);
  const viewport = info.project.use.viewport!;
  let lastAddress = 160;
  const nextAddress = () => `203.0.113.${++lastAddress}`;
  const w = new Walkthrough(browser, info, { phase: "6A", mode: process.env.WALKTHROUGH_MODE ?? "dev", network: "no throttling", viewport }, Object.values(S));
  const newTab = async () => w.openTab(await w.openBrowser(nextAddress()));
  const files = path.join("test-results", "walkthrough-files", info.project.name);
  fs.rmSync(files, { recursive: true, force: true });
  fs.mkdirSync(files, { recursive: true });

  // ── Dates ────────────────────────────────────────────────────────────
  const year = Number(holidayMonday().slice(0, 4)) + 2;
  const G = (() => {
    for (let date = `${year}-03-01`; ; date = addDays(date, 1)) if (new Date(`${date}T00:00:00Z`).getUTCDay() === 1) return date;
  })();
  const H = addDays(G, 14);
  const U = addDays(H, 3);
  const jobs = (date: string, time = "06:00") => {
    setClock(date, time);
    runAllJobs();
  };

  // ── People ───────────────────────────────────────────────────────────
  const person = (firstName: string, lastName: string, checking: number, savings: number): Member => ({
    firstName,
    lastName,
    email: `${firstName.toLowerCase().replace(/[^a-z]/g, "")}.sixa@example.com`,
    password: randomUUID(),
    deposits: { checking, savings },
  });
  const create = (who: Member) => execFileSync("npm", ["run", "--silent", "db:walkthrough-member"], { env: { ...process.env, WALKTHROUGH_MEMBER: JSON.stringify(who) } });
  const avery = person("Avery", "Sixa", 1_000_00, 1_000_00);
  const bowen = person("Bowen", "Sixa", 1_000_00, 1_000_00);
  const cyrus = person("Cyrus", "Sixa", 1_000_00, 1_000_00);
  const delphine = person("Delphine", "Sixa", 1_000_00, 5_000_00);
  const everett = person("Everett", "Sixa", 1_000_00, 1_000_00);
  const finn = person("Finn", "Sixa", 1_000_00, 1_000_00);
  const max = { ...person("Maximiliana-Josephine", "Van der Westhuizen-Okonkwo", 400_00, 99_999_999_99), email: "maximiliana.sixa@example.com" };
  const staffPeople: Staff[] = [
    { role: StaffRole.Support, name: "Sam Sixa" },
    { role: StaffRole.Teller, name: "Tara Sixa" },
    { role: StaffRole.ComplianceAdmin, name: "Cora Sixa" },
  ].map((each) => ({ ...each, email: `${each.name.split(" ")[0].toLowerCase()}.sixa.staff@example.com`, password: randomUUID() }));
  const [sam, tara, cora] = staffPeople;
  const apps = new Map<string, Authenticator>();

  // ── Helpers ──────────────────────────────────────────────────────────
  const title = (page: Page) => page.getByRole("heading", { level: 1 });
  const signIn = async (page: Page, who: Member) => {
    await visit(page, "/sign-in");
    expect((await submitSignIn(page, who.email, who.password)).status()).toBe(200);
    await expectHome(page, who);
    await settle(page);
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
  const accountsOf = async (page: Page) => (await ask(page, "/accounts")).json.data.accounts as AccountRow[];
  const accountOf = async (page: Page, type: string) => (await accountsOf(page)).find((account) => account.type === type && account.status === "open")!;
  const expectEmail = async (who: { email: string }, subject: RegExp, count = 1) => {
    await expect.poll(async () => (await emailsTo(who.email)).filter((message) => subject.test(message.subject)).length, { message: String(subject) }).toBe(count);
    const [message] = (await emailsTo(who.email)).filter((item) => subject.test(item.subject));
    expect(message.text.trim().endsWith(FOOTER)).toBe(true);
    expect(/demo/i.test(`${message.subject} ${message.text}`)).toBe(false);
    return message;
  };
  // Signed out: the next page asks the API, which sends the tab to sign-in.
  const expectSignedOut = async (page: Page) => {
    await visit(page, "/accounts");
    await expect(page).toHaveURL(/\/sign-in\?redirectTo=/);
    await ready(page);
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
  const staffNav = (page: Page) => page.getByRole("navigation", { name: "Staff console" });
  const search = async (page: Page, query: string) => {
    await visit(page, "/staff/members");
    await page.getByTestId("member-query").fill(query);
    await page.getByTestId("member-search").click();
    await expect(page).toHaveURL(`/staff/members?${new URLSearchParams({ q: query })}`);
  };
  const results = (page: Page) => page.getByTestId("member-row");
  const viewOf = async (page: Page, memberId: string) => (await ask(page, `/staff/members/${memberId}`)).json.data as unknown as StaffView;
  // A member's public id, as the search gives it.
  const findMember = async (page: Page, who: Member) => {
    const answer = await ask(page, `/staff/members?${new URLSearchParams({ q: who.email })}`);
    expect(answer.status).toBe(200);
    return (answer.json.data.members as { id: string }[])[0].id;
  };
  const openMember = async (page: Page, memberId: string) => {
    await visit(page, `/staff/members/${memberId}`);
    await expect(page.getByTestId("member-name")).toBeVisible();
    await expect(page.getByTestId("member-holds")).toBeVisible();
    await settle(page);
  };
  const accountCard = (page: Page, accountId: string) => page.locator(`[data-testid="member-account"][data-account="${accountId}"]`);
  const holdRow = (page: Page, text: RegExp) => page.getByTestId("member-hold").filter({ hasText: text });
  const dialog = (page: Page) => page.getByRole("dialog");
  // Reason and note in an action dialog, then the confirm button.
  const answerDialog = async (page: Page, reason: string, note = "") => {
    await page.getByTestId("action-reason").selectOption(reason);
    if (note) await page.getByTestId("action-note").fill(note);
  };
  const placeHoldForm = async (page: Page, memberId: string, accountId: string, amount: string, reason: string, until = "", note = "") => {
    await visit(page, `/staff/members/${memberId}/holds/new?account=${accountId}`);
    await expectTitle(page, "Place a hold");
    await expect(page.getByTestId("hold-amount")).toBeVisible();
    await settle(page);
    await page.getByTestId("hold-amount").fill(amount);
    await page.getByTestId("hold-reason").selectOption(reason);
    if (note) await page.getByTestId("hold-note").fill(note);
    if (until) await page.getByTestId("hold-until").fill(until);
    await page.getByTestId("hold-review").click();
  };
  const holdByApi = async (page: Page, memberId: string, body: Record<string, unknown>) => {
    const answer = await ask(page, `/staff/members/${memberId}/holds`, "POST", body, randomUUID());
    expect(answer.status, answer.json.description).toBe(201);
    return (answer.json.data.hold as { id: string }).id;
  };

  // ── Check images (as in 5B) ──────────────────────────────────────────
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
    const sample = await getSample(page, amount, "everett");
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

  // ── G: the people of this spec ───────────────────────────────────────
  setClock(G, "09:00");
  for (const who of [avery, bowen, cyrus, delphine, everett, finn, max]) create(who);
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { env: { ...process.env, WALKTHROUGH_STAFF: JSON.stringify(staffPeople) } });

  let averyId = "";
  let incomingReference = "";
  await w.group([], async () => {
    const samPage = await newTab();

    await w.step(S.support, async () => {
      await staffSignIn(samPage, sam);
      await expect(samPage.getByTestId("staff-role")).toHaveText("Support");
      // Since 6B support also has their own Audit log (D78).
      await expect(staffNav(samPage).getByRole("link")).toHaveText(["Home", "Members", "Audit log"]);
      await expect(samPage.getByTestId("staff-nav-deposits")).toHaveCount(0);
      await expect(samPage.getByTestId("staff-tool-members")).toBeVisible();
      await expect(samPage.getByTestId("staff-tool-members")).toContainText("Lock or unlock a member's sign-in");
      await expect(samPage.getByTestId("staff-tool-members")).not.toContainText("Place and release holds");
      await expect(samPage.getByTestId("staff-tool-deposits")).toHaveCount(0);
      await w.design(samPage, "support home");
    });

    await w.step(
      S.search,
      async () => {
        await staffNav(samPage).getByRole("link", { name: "Members" }).click();
        await expect(samPage).toHaveURL(/\/staff\/members$/);
        await expect(samPage.getByTestId("member-search-intro")).toBeVisible();
        await settle(samPage);
        await w.design(samPage, "members, before a search");
        // By email in capitals.
        await search(samPage, avery.email.toUpperCase());
        await expect(results(samPage)).toHaveCount(1);
        await expect(results(samPage)).toContainText("Avery Sixa");
        await expect(results(samPage)).toContainText("a•••@example.com");
        await expect(results(samPage).getByTestId("member-status")).toHaveText("Active");
        await w.design(samPage, "members, one found");
        averyId = (await results(samPage).getByRole("link").getAttribute("href"))!.split("/").pop()!;
        // By Member number.
        const number = (await viewOf(samPage, averyId)).member.memberNumber;
        await search(samPage, number);
        await expect(results(samPage)).toHaveCount(1);
        await expect(results(samPage)).toContainText(`Member number ${number}`);
        // A last-name prefix with a first name.
        await search(samPage, "Sixa Av");
        await expect(results(samPage)).toHaveCount(1);
        await expect(results(samPage)).toContainText("Avery Sixa");
        // The prefix alone finds all of them, by name.
        await search(samPage, "six");
        await expect(results(samPage)).toHaveCount(6);
        await expect(results(samPage).first()).toContainText("Avery Sixa");
        await w.design(samPage, "members, several found");
        // Two letters: refused in words under the field.
        await search(samPage, "Si");
        await expect(samPage.locator("#member-query-helper-text")).toHaveText("Type at least 3 letters of a last name, a whole email address or a Member number.");
        await expect(results(samPage)).toHaveCount(0);
        await w.design(samPage, "members, refused");
        // Typed on the same page, as a person would: Back then returns to
        // the search before.
        await samPage.getByTestId("member-query").fill("Zzqxv");
        await samPage.getByTestId("member-search").click();
        await expect(samPage).toHaveURL(/q=Zzqxv$/);
        await expect(samPage.getByTestId("member-search-empty")).toHaveText("No members match.");
        await expect(samPage.getByTestId("member-query")).toHaveValue("Zzqxv");
        await w.design(samPage, "members, none found");
        // Back keeps the search.
        await samPage.goBack();
        await expect(samPage).toHaveURL(/q=Si$/);
      },
      { expect: [api("/staff/members", 400)] },
    );

    await w.step(S.memberPage, async () => {
      // Avery's money and plans before the lock: a schedule tomorrow and
      // money coming from another bank.
      const averyPage = await newTab();
      await signIn(averyPage, avery);
      const checking = await accountOf(averyPage, "checking");
      const savings = await accountOf(averyPage, "savings");
      const schedule = await ask(averyPage, "/schedules", "POST", { kind: "internal", fromAccountId: checking.id, toAccountId: savings.id, amountCents: 100_00, frequency: "monthly", monthDay: Number(addDays(G, 1).slice(8)), startDate: addDays(G, 1), end: { type: "never" } }, randomUUID());
      expect(schedule.status, schedule.json.description).toBe(201);
      const linked = await ask(averyPage, "/linked-accounts", "POST", { bankId: "larkmoor", accountId: "larkmoor-everyday-checking" });
      expect(linked.status, linked.json.description).toBe(201);
      const linkedId = (linked.json.data.linkedAccount as { id: string }).id;
      const incoming = await ask(averyPage, "/transfers/external", "POST", { kind: "external_in", accountId: checking.id, linkedAccountId: linkedId, amountCents: 200_00 }, randomUUID());
      expect(incoming.status, incoming.json.description).toBe(201);
      incomingReference = (incoming.json.data.transfer as { reference: string }).reference;
      await averyPage.close();

      setClock(G, "10:00");
      await openMember(samPage, averyId);
      await expect(title(samPage)).toHaveText("Avery Sixa");
      for (const section of ["profile", "accounts", "holds", "cards", "deposits", "schedules", "payees"]) await expect(samPage.getByTestId(`member-${section}`)).toBeVisible();
      await expect(samPage.getByTestId("member-profile")).toContainText(avery.email);
      await expect(samPage.getByTestId("member-status-words")).toHaveText("Active");
      await expect(accountCard(samPage, checking.id).getByTestId("staff-available")).toHaveText("$1,000.00");
      await expect(accountCard(samPage, checking.id).getByTestId("staff-current")).toHaveText("$1,000.00");
      await expect(samPage.getByTestId("member-schedule-list")).toContainText("$100.00");
      // Support may not place holds.
      await expect(samPage.getByTestId("member-place-hold")).toHaveCount(0);
      await expect(samPage.getByTestId("member-lock")).toHaveText("Lock sign-in");
      await expect(samPage.getByTestId("member-revoke")).toHaveText("Sign out of all devices");
      // Read only: nothing to type into, anywhere on the page.
      await expect(samPage.locator("main input, main textarea, main select")).toHaveCount(0);
      await w.design(samPage, "member page");
      await accountCard(samPage, checking.id).getByTestId("member-history").click();
      await expect(samPage).toHaveURL(new RegExp(`/staff/members/${averyId}/accounts/${checking.id}$`));
      await expect(samPage.getByTestId("transactions-shown")).toBeVisible();
      await expect(samPage.getByTestId("statements-empty")).toBeVisible();
      await expect(samPage.getByRole("link", { name: /Download/ })).toHaveCount(0);
      await settle(samPage);
      await w.design(samPage, "member account");
    });

    await w.step(
      S.lock,
      async () => {
        const averyPage = await newTab();
        await signIn(averyPage, avery);
        await openMember(samPage, averyId);
        await samPage.getByTestId("member-lock").click();
        await expect(dialog(samPage).getByTestId("action-sentence")).toHaveText(
          "Lock online banking for Avery Sixa. Every session ends now and they can't sign in until it's unlocked. They get an email saying access is locked, without the reason.",
        );
        await expect(dialog(samPage).getByRole("button", { name: "Cancel" })).toBeFocused();
        // Other needs a note.
        await answerDialog(samPage, "other");
        await dialog(samPage).getByTestId("action-confirm").click();
        await expect(samPage.locator("#action-note-helper-text")).toHaveText("Add a note when the reason is Other");
        await w.design(samPage, "lock dialog, note needed");
        await answerDialog(samPage, "suspected_fraud", "Card used in two states at once");
        await dialog(samPage).getByTestId("action-confirm").click();
        await expect(dialog(samPage)).toHaveCount(0);
        await expect(samPage.getByTestId("member-status-words")).toHaveText("Locked");
        await expect(samPage.getByTestId("member-lock-line")).toContainText("Suspected fraud · by Sam S.");
        await expect(samPage.getByTestId("member-unlock")).toHaveText("Unlock sign-in");
        await expect(samPage.getByTestId("member-sessions")).toHaveText("0");
        await w.design(samPage, "member page, locked");
        // Locking again: nothing changed, as info.
        const again = await ask(samPage, `/staff/members/${averyId}/lock`, "POST", { reason: "account_review" }, randomUUID());
        expect([again.status, again.json.description]).toEqual([200, "Nothing changed: this member's online banking is already locked."]);
        // The member's other tab.
        await expectSignedOut(averyPage);
        const refused = await submitSignIn(averyPage, avery.email, avery.password);
        expect(refused.status()).toBe(401);
        await expect(averyPage.locator("main").getByRole("alert")).toContainText("Email or password is incorrect.");
        await averyPage.close();
        const email = await expectEmail(avery, /Online banking access locked/);
        expect(email.text).toContain("Your online banking access is locked. Contact the credit union.");
        expect(email.text).not.toMatch(/fraud|two states/i);
        // Paying Avery is answered as for nobody.
        const bowenPage = await newTab();
        await signIn(bowenPage, bowen);
        const locked = await ask(bowenPage, "/transfers/recipient", "POST", { recipient: avery.email });
        const nobody = await ask(bowenPage, "/transfers/recipient", "POST", { recipient: "nobody.sixa@example.com" });
        expect([locked.status, locked.json.description]).toEqual([nobody.status, nobody.json.description]);
        expect(locked.status).toBe(404);
        await bowenPage.close();
      },
      { expect: [...SESSION_OVER, api("/auth/sign-in", 401), api("/transfers/recipient", 404)] },
    );

    await w.step(
      S.reset,
      async () => {
        const page = await newTab();
        await visit(page, "/forgot-password");
        const askedAt = Date.now();
        const forAvery = await requestReset(page, avery.email);
        await visit(page, "/forgot-password");
        const forNobody = await requestReset(page, "nobody.sixa@example.com");
        expect(forAvery.replace(avery.email, "EMAIL")).toBe(forNobody.replace("nobody.sixa@example.com", "EMAIL"));
        await w.design(page, "reset asked, locked member");
        // No code: wait as long as an email takes, then look.
        await page.waitForTimeout(3_000);
        expect((await emailsTo(avery.email)).filter((message) => message.template === "password_reset_code" && message.createdAt.getTime() >= askedAt)).toEqual([]);
        await visit(page, "/sign-in");
        expect((await submitSignIn(page, avery.email, avery.password)).status()).toBe(401);
        expect((await viewOf(samPage, averyId)).member.status).toBe("locked");
        await page.close();
      },
      { expect: [api("/auth/sign-in", 401)] },
    );
  });

  // ── G to G + 11: the jobs run while Avery is locked (step 6) ─────────
  await w.group([S.lock], async () => {
    await w.step(S.lockedSchedule, async () => {
      for (let day = G; day <= addDays(G, 11); day = addDays(day, 1)) {
        jobs(day, "17:00");
        if ((await transferStatus(incomingReference)) === "posted" && day > addDays(G, 1)) break;
      }
      const dates = await scheduleDates(avery.email);
      expect(dates.map(({ date, result, reason }) => [date, result, reason])).toContainEqual([addDays(G, 1), "skipped", "member_locked"]);
      const skipped = await expectEmail(avery, /skipped/i);
      expect(skipped.text).toContain("your online banking access was locked");
      expect(await transferStatus(incomingReference)).toBe("posted");
    });
  });

  // ── H: unlock, sign-out everywhere, the teller's holds ───────────────
  await w.group([S.lock], async () => {
    setClock(H, "09:00");
    const samPage = await staffTab(sam);

    await w.step(S.unlock, async () => {
      await openMember(samPage, averyId);
      await samPage.getByTestId("member-unlock").click();
      await expect(dialog(samPage).getByTestId("action-sentence")).toHaveText("Unlock online banking for Avery Sixa. They can sign in again; nothing else changes.");
      await w.design(samPage, "unlock dialog");
      await answerDialog(samPage, "resolved");
      await dialog(samPage).getByTestId("action-confirm").click();
      await expect(samPage.getByTestId("member-status-words")).toHaveText("Active");
      await expect(samPage.getByTestId("member-lock")).toBeVisible();
      await expectEmail(avery, /Online banking access unlocked/);
      const averyPage = await newTab();
      await signIn(averyPage, avery);
      const kinds = await (await openNotifications(averyPage)).evaluateAll((items) => items.map((item) => item.getAttribute("data-kind")));
      for (const kind of ["access_locked", "access_unlocked", "schedule_skipped"]) expect(kinds, kind).toContain(kind);
      await w.design(averyPage, "notifications after a lock");
      const unlocked = await openNewest(averyPage, "access_unlocked");
      await expect(unlocked.title).toHaveText("Online banking access unlocked");
      // The money from the other bank is there.
      expect((await accountOf(averyPage, "checking")).balanceCents).toBe(1_000_00 + 200_00);
      await averyPage.close();
    });

    await w.step(
      S.revoke,
      async () => {
        const first = await newTab();
        await signIn(first, cyrus);
        const second = await newTab();
        await signIn(second, cyrus);
        const cyrusId = await findMember(samPage, cyrus);
        await openMember(samPage, cyrusId);
        await expect(samPage.getByTestId("member-sessions")).toHaveText("2");
        await samPage.getByTestId("member-revoke").click();
        await expect(dialog(samPage).getByTestId("action-sentence")).toHaveText("Sign Cyrus Sixa out of all devices. They can sign in again at once.");
        await w.design(samPage, "sign out everywhere dialog");
        await answerDialog(samPage, "member_request");
        await dialog(samPage).getByTestId("action-confirm").click();
        await expect(dialog(samPage)).toHaveCount(0);
        await expect(samPage.getByTestId("member-sessions")).toHaveText("0");
        for (const page of [first, second]) await expectSignedOut(page);
        await expectEmail(cyrus, /Signed out of all devices by Stallion Crest/);
        await signIn(first, cyrus);
        const alert = await openNewest(first, "signed_out_by_staff");
        await expect(alert.title).toHaveText("Signed out of all devices by Stallion Crest");
        await first.close();
        await second.close();
      },
      { expect: SESSION_OVER },
    );
  });

  let delphineId = "";
  let delphineChecking: AccountRow | null = null;
  await w.group([S.support], async () => {
    setClock(H, "10:00");
    const taraPage = await staffTab(tara);

    await w.step(
      S.teller,
      async () => {
        await expect(staffNav(taraPage).getByRole("link", { name: "Members" })).toBeVisible();
        await expect(taraPage.getByTestId("staff-nav-deposits")).toBeVisible();
        await expect(taraPage.getByTestId("staff-tool-members")).toContainText("Place and release holds");
        await expect(taraPage.getByTestId("staff-tool-deposits")).toBeVisible();
        await w.design(taraPage, "teller home");
        delphineId = await findMember(taraPage, delphine);
        await openMember(taraPage, delphineId);
        await expect(taraPage.getByTestId("member-lock")).toHaveCount(0);
        await expect(taraPage.getByTestId("member-unlock")).toHaveCount(0);
        await expect(taraPage.getByTestId("member-revoke")).toHaveCount(0);
        await expect(taraPage.getByTestId("member-place-hold")).toHaveCount(2);
        await w.design(taraPage, "member page, teller");
        const refused = await ask(taraPage, `/staff/members/${delphineId}/lock`, "POST", { reason: "account_review" }, randomUUID());
        expect(refused.status).toBe(403);
      },
      { expect: [api(`${MEMBER}/lock`, 403)] },
    );

    await w.step(
      S.hold,
      async () => {
        const delphinePage = await newTab();
        await signIn(delphinePage, delphine);
        delphineChecking = await accountOf(delphinePage, "checking");
        const masked = delphineChecking.maskedNumber;
        await openMember(taraPage, delphineId);
        await accountCard(taraPage, delphineChecking.id).getByTestId("member-place-hold").click();
        await expectTitle(taraPage, "Place a hold");
        await expect(taraPage.getByTestId("hold-amount")).toBeVisible();
        await settle(taraPage);
        await expect(taraPage.getByRole("radio", { checked: true })).toHaveAccessibleName(`Checking ${masked} · $1,000.00 available`);
        await expect(taraPage.locator("#hold-amount-helper-text")).toHaveText("Up to $1,000.00 available");
        await w.design(taraPage, "place a hold");
        // Nothing chosen: said in words.
        await taraPage.getByTestId("hold-review").click();
        await expect(taraPage.locator("#hold-amount-helper-text")).toHaveText("Enter an amount above $0.00, in dollars and cents");
        await expect(taraPage.locator("#hold-reason-helper-text")).toHaveText("Choose a reason");
        await w.design(taraPage, "place a hold, errors");
        await placeHoldForm(taraPage, delphineId, delphineChecking.id, "300.00", "account_review", U, "Branch called about a large wire");
        await expect(dialog(taraPage).getByTestId("hold-sentence")).toHaveText(
          `Place a hold of $300.00 on checking ${masked} until ${formatLongDate(U)}. Available goes from $1,000.00 to $700.00. The member is told: 'We're reviewing your account.' They won't see your note.`,
        );
        await expect(dialog(taraPage).getByRole("button", { name: "Cancel" })).toBeFocused();
        await w.design(taraPage, "place a hold, confirm");
        const sent = await requestsDuring(taraPage, /\/api\/v1\/staff\/members\/[^/]+\/holds$/, async () => {
          await dialog(taraPage).getByTestId("hold-confirm").dblclick();
          await expect(taraPage).toHaveURL(new RegExp(`/staff/members/${delphineId}(\\?done=hold-placed)?$`));
          await expect(taraPage.getByTestId("member-hold")).toHaveCount(1);
        });
        expect(sent.filter((each) => each.startsWith("POST"))).toHaveLength(1);
        await expect(taraPage.getByTestId("member-done")).toContainText("Hold placed.");
        const row = holdRow(taraPage, /Staff hold/);
        await expect(row).toContainText("$300.00 · Staff hold");
        await expect(row).toContainText(`Until ${formatLongDate(U)}`);
        await expect(row.getByTestId("member-hold-reason")).toHaveText("Account review");
        await expect(row.getByTestId("member-hold-note")).toHaveText("Note for staff: Branch called about a large wire");
        await expect(row).toContainText("Placed by Tara S. on");
        await expect(accountCard(taraPage, delphineChecking.id).getByTestId("staff-available")).toHaveText("$700.00");
        await w.design(taraPage, "member page with a hold");
        // The member's side.
        await visit(delphinePage, `/accounts/${delphineChecking.id}`);
        await expect(delphinePage.getByTestId("available")).toHaveText("$700.00");
        await expect(delphinePage.getByTestId("current")).toHaveText("$1,000.00");
        const shown = delphinePage.getByTestId("staff-hold");
        await expect(shown).toHaveCount(1);
        await expect(shown).toHaveText(`$300.00 · Held by Stallion CrestWe're reviewing your account.Until ${formatLongDate(U)}`);
        expect(await delphinePage.locator("main").innerText()).not.toMatch(/Branch called|Tara/);
        await settle(delphinePage);
        await w.design(delphinePage, "account with a staff hold");
        const alert = await openNewest(delphinePage, "hold_placed");
        await expect(alert.title).toHaveText("Money on hold");
        await expect(alert.body).toHaveText(`$300.00 of your checking ${masked} is on hold: we're reviewing your account. Until ${formatLongDate(U)}.`);
        const email = await expectEmail(delphine, /Money on hold/);
        expect(email.text).not.toMatch(/Branch called|Tara/);
        // A transfer above the available balance: refused, naming it.
        const savings = await accountOf(delphinePage, "savings");
        const over = await ask(delphinePage, "/transfers/internal", "POST", { fromAccountId: delphineChecking.id, toAccountId: savings.id, amountCents: 800_00 }, randomUUID());
        expect(over.status).toBe(422);
        expect(over.json.description).toContain("$700.00");
        await delphinePage.close();
      },
      { expect: [api("/transfers/internal", 422)] },
    );

    await w.step(
      S.overAvailable,
      async () => {
        await placeHoldForm(taraPage, delphineId, delphineChecking!.id, "800.00", "deposit_review");
        await expect(dialog(taraPage).getByTestId("hold-sentence")).toContainText("Available goes from $700.00 to");
        await dialog(taraPage).getByTestId("hold-confirm").click();
        await expect(dialog(taraPage)).toHaveCount(0);
        await expect(taraPage.locator("#hold-amount-helper-text")).toHaveText("Only $700.00 is available to hold. Nothing changed.");
        await expect(taraPage.getByTestId("hold-amount")).toBeFocused();
        await w.design(taraPage, "place a hold, over available");
        // A certificate: no hold.
        const delphinePage = await newTab();
        await signIn(delphinePage, delphine);
        const savings = await accountOf(delphinePage, "savings");
        const opened = await ask(delphinePage, "/certificates", "POST", { fromAccountId: savings.id, amountCents: 1_000_00, maturity: { action: "renew" }, termsAccepted: true }, randomUUID());
        expect(opened.status, opened.json.description).toBe(201);
        const certificateId = (opened.json.data.certificate as { id: string }).id;
        await delphinePage.close();
        await openMember(taraPage, delphineId);
        await expect(accountCard(taraPage, certificateId)).toBeVisible();
        await expect(accountCard(taraPage, certificateId).getByTestId("member-place-hold")).toHaveCount(0);
        const refused = await ask(taraPage, `/staff/members/${delphineId}/holds`, "POST", { accountId: certificateId, amountCents: 100, reason: "account_review" }, randomUUID());
        expect([refused.status, refused.json.description]).toEqual([422, "A hold can be placed only on an open checking or savings account."]);
      },
      { expect: [api(`${MEMBER}/holds`, 422)] },
    );

    await w.step(S.release, async () => {
      await holdByApi(taraPage, delphineId, { accountId: delphineChecking!.id, amountCents: 50_00, reason: "other", note: "Asked by the branch" });
      await openMember(taraPage, delphineId);
      await expect(accountCard(taraPage, delphineChecking!.id).getByTestId("staff-available")).toHaveText("$650.00");
      const row = holdRow(taraPage, /\$50\.00 · Staff hold/);
      await row.getByTestId("member-release").click();
      await expect(dialog(taraPage).getByTestId("action-sentence")).toHaveText(`Release the hold of $50.00 on checking ${delphineChecking!.maskedNumber}. The money is available at once and the member is told.`);
      await w.design(taraPage, "release dialog");
      await answerDialog(taraPage, "resolved");
      const sent = await requestsDuring(taraPage, /\/release$/, async () => {
        await dialog(taraPage).getByTestId("action-confirm").dblclick();
        await expect(dialog(taraPage)).toHaveCount(0);
      });
      expect(sent.filter((each) => each.startsWith("POST"))).toHaveLength(1);
      await expect(taraPage.getByTestId("member-done")).toContainText("The hold was released.");
      await expect(holdRow(taraPage, /\$50\.00/)).toHaveCount(0);
      await expect(accountCard(taraPage, delphineChecking!.id).getByTestId("staff-available")).toHaveText("$700.00");
      const delphinePage = await newTab();
      await signIn(delphinePage, delphine);
      const alert = await openNewest(delphinePage, "hold_released");
      await expect(alert.title).toHaveText("Hold released");
      expect((await accountOf(delphinePage, "checking")).availableCents).toBe(700_00);
      await delphinePage.close();
    });

    await w.step(S.early, async () => {
      const everettPage = await newTab();
      await signIn(everettPage, everett);
      const deposit = await depositCheck(everettPage, "1,200.00");
      setClock(H, "11:00");
      expect((await ask(taraPage, `/staff/check-deposits/${deposit}/claim`, "POST")).status).toBe(200);
      expect((await ask(taraPage, `/staff/check-deposits/${deposit}/approve`, "POST", { amountCents: 1_200_00 }, randomUUID())).status).toBe(200);
      const clearing = await glBalance("CHECK_CLEARING");
      const everettId = await findMember(taraPage, everett);
      await openMember(taraPage, everettId);
      await expect(taraPage.getByTestId("member-hold")).toHaveCount(2);
      await expect(holdRow(taraPage, /\$275\.00 · Check deposit/)).toContainText(`Until ${formatLongDate(addDays(H, 1))}`);
      const rest = holdRow(taraPage, /\$925\.00 · Check deposit/);
      await expect(rest).toContainText(`Until ${formatLongDate(addDays(H, 2))}`);
      await w.design(taraPage, "member page with check holds");
      await rest.getByTestId("member-release").click();
      await expect(dialog(taraPage).getByTestId("action-sentence")).toHaveText(
        `Release the check deposit hold of $925.00 early. The money is available at once; the check is still collected on ${formatLongDate(addDays(H, 2))}.`,
      );
      await w.design(taraPage, "early release dialog");
      await answerDialog(taraPage, "funds_verified");
      await dialog(taraPage).getByTestId("action-confirm").click();
      await expect(dialog(taraPage)).toHaveCount(0);
      await expect(taraPage.getByTestId("member-hold")).toHaveCount(1);
      // The member: available at once, told.
      expect((await accountOf(everettPage, "checking")).availableCents).toBe(1_000_00 + 925_00);
      const alert = await openNewest(everettPage, "funds_available_early");
      await expect(alert.title).toHaveText("Funds available early");
      // In the app only, no email (D70).
      expect((await emailsTo(everett.email)).filter(({ subject }) => /available early/i.test(subject))).toEqual([]);
      // The check is still collected on its day.
      jobs(addDays(H, 1));
      expect(await glBalance("CHECK_CLEARING")).toBe(clearing);
      jobs(addDays(H, 2));
      expect(await glBalance("CHECK_CLEARING")).toBe(clearing - 1_200_00);
      setClock(addDays(H, 2), "10:00");
      expect((await accountOf(everettPage, "checking")).availableCents).toBe(2_200_00);
      await everettPage.close();
    });

    await w.step(
      S.transferHold,
      async () => {
        const delphinePage = await newTab();
        await signIn(delphinePage, delphine);
        const linked = await ask(delphinePage, "/linked-accounts", "POST", { bankId: "larkmoor", accountId: "larkmoor-everyday-checking" });
        expect(linked.status, linked.json.description).toBe(201);
        const sent = await ask(delphinePage, "/transfers/external", "POST", { kind: "external_out", accountId: delphineChecking!.id, linkedAccountId: (linked.json.data.linkedAccount as { id: string }).id, amountCents: 100_00 }, randomUUID());
        expect(sent.status, sent.json.description).toBe(201);
        await delphinePage.close();
        await openMember(taraPage, delphineId);
        const row = holdRow(taraPage, /Transfer to another bank/);
        await expect(row).toContainText("$100.00 · Transfer to another bank");
        await expect(row.getByTestId("member-hold-transfer")).toHaveText("Ends with its transfer");
        await expect(row.getByTestId("member-release")).toHaveCount(0);
        await w.design(taraPage, "member page with a transfer hold");
        const hold = (await viewOf(taraPage, delphineId)).accounts.flatMap(({ holds }) => holds).find(({ kind }) => kind === "ach_pending")!;
        const refused = await ask(taraPage, `/staff/members/${delphineId}/holds/${hold.id}/release`, "POST", { reason: "resolved" }, randomUUID());
        expect([refused.status, (refused.json.data as { reason?: string }).reason]).toEqual([409, "hold_not_releasable"]);
      },
      { expect: [api(`${MEMBER}/holds/[id]/release`, 409)] },
    );
  });

  // ── H + 3: the until date, keyboard, 320 px, signed out ──────────────
  await w.group([S.hold], async () => {
    await w.step(S.until, async () => {
      jobs(U);
      setClock(U, "10:00");
      const taraPage = await staffTab(tara);
      const staffHolds = (await viewOf(taraPage, delphineId)).accounts.flatMap(({ holds }) => holds).filter(({ kind }) => kind === "staff");
      expect(staffHolds).toEqual([]);
      const delphinePage = await newTab();
      await signIn(delphinePage, delphine);
      await visit(delphinePage, `/accounts/${delphineChecking!.id}`);
      await expect(delphinePage.getByTestId("available")).toBeVisible();
      await expect(delphinePage.getByTestId("staff-hold")).toHaveCount(0);
      const alert = await openNewest(delphinePage, "hold_released");
      await expect(alert.title).toHaveText("Hold released");
      await expect(alert.body).toContainText("$300.00");
      await delphinePage.close();
      await taraPage.close();
    });
  });

  await w.group([S.support], async () => {
    await w.step(S.keyboard, async () => {
      setClock(U, "11:00");
      const page = await staffTab(cora);
      const stops: FocusStop[] = [];
      const tabTo = async (what: string | RegExp) => {
        for (let i = 0; i < 80; i++) {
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
      await press('a "Members"');
      await expect(page).toHaveURL(/\/staff\/members$/);
      await ready(page);
      await tabTo("member-query");
      await page.keyboard.type(finn.email);
      await page.keyboard.press("Enter");
      await expect(results(page)).toHaveCount(1);
      await settle(page);
      await press(/^a "Finn Sixa/);
      await expect(page.getByTestId("member-name")).toHaveText("Finn Sixa");
      await settle(page);
      // Place a hold on checking.
      await press('a "Place a hold"');
      await expectTitle(page, "Place a hold");
      await expect(page.getByTestId("hold-amount")).toBeVisible();
      await settle(page);
      await tabTo("hold-amount");
      await page.keyboard.type("25.00");
      await tabTo("hold-reason");
      await page.keyboard.type("Account");
      await expect(page.getByTestId("hold-reason")).toHaveValue("account_review");
      await press('button "Review"');
      await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
      await press('button "Place hold"');
      await expect(page.getByTestId("member-hold")).toHaveCount(1);
      await settle(page);
      // Release it.
      await press('button "Release"');
      await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
      await tabTo("action-reason");
      await page.keyboard.type("Resolved");
      await press('button "Release hold"');
      await expect(dialog(page)).toHaveCount(0);
      await expect(page.getByTestId("member-no-holds")).toBeVisible();
      await settle(page);
      // Lock.
      await press('button "Lock sign-in"');
      await tabTo("action-reason");
      await page.keyboard.type("Account");
      await press('button "Lock sign-in"');
      await expect(page.getByTestId("member-status-words")).toHaveText("Locked");
      expect(stops.filter(({ problem }) => problem).map(({ what, problem }) => `${what}: ${problem}`)).toEqual([]);
      await page.close();
    });

    await w.step(S.narrow, async () => {
      const page = await staffTab(cora);
      await page.setViewportSize({ width: 320, height: 640 });
      const at = (on: Page, what: string) => w.design(on, `320 px, ${what}`);
      await at(page, "staff home");
      // A last name with spaces, typed whole without a comma, is found as
      // a last name prefix (D67, Phase 6B task 1a; 6A searched "Van").
      await search(page, "Van der Westhuizen-Okonkwo");
      // 5B's member of the same name is there too in a full run.
      await expect(results(page).first()).toContainText("Maximiliana-Josephine Van der Westhuizen-Okonkwo");
      await settle(page);
      await at(page, "members found");
      const maxId = await findMember(page, max);
      const maxSavings = (await viewOf(page, maxId)).accounts.find(({ type }) => type === "savings")!;
      await placeHoldForm(page, maxId, maxSavings.id, "99,999,999.99", "legal_order", addDays(U, 90), "A long note for staff about a legal order that came in today");
      await expect(dialog(page).getByTestId("hold-sentence")).toContainText("Place a hold of $99,999,999.99");
      await at(page, "place a hold, confirm");
      await dialog(page).getByTestId("hold-confirm").click();
      await expect(page.getByTestId("member-hold")).toHaveCount(1);
      await settle(page);
      await at(page, "member page");
      await page.getByTestId("member-release").click();
      await expect(dialog(page)).toBeVisible();
      await at(page, "release dialog");
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await page.getByTestId("member-lock").click();
      await expect(dialog(page)).toBeVisible();
      await at(page, "lock dialog");
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await visit(page, `/staff/members/${maxId}/holds/new?account=${maxSavings.id}`);
      await expect(page.getByTestId("hold-amount")).toBeVisible();
      await at(page, "place a hold");
      await visit(page, `/staff/members/${maxId}/accounts/${maxSavings.id}`);
      await expect(page.getByTestId("transactions-shown")).toBeVisible();
      await settle(page);
      await at(page, "member account");
      await page.close();
      // The member's hold at 320 px.
      const maxPage = await newTab();
      await maxPage.setViewportSize({ width: 320, height: 640 });
      await signIn(maxPage, max);
      await visit(maxPage, `/accounts/${maxSavings.id}`);
      await expect(maxPage.getByTestId("staff-hold")).toContainText("$99,999,999.99 · Held by Stallion Crest");
      await expect(maxPage.getByTestId("staff-hold")).toContainText("A legal order.");
      await settle(maxPage);
      await at(maxPage, "account with the largest staff hold");
      await maxPage.close();
    });

    await w.step(
      S.signedOut,
      async () => {
        const page = await staffTab(cora);
        const finnId = await findMember(page, finn);
        await openMember(page, finnId);
        await page.getByRole("button", { name: "Sign out", exact: true }).click();
        await expect(page).toHaveURL(/\/staff\/sign-in$/);
        await ready(page);
        for (let i = 0; i < 2; i++) {
          await page.goBack();
          await ready(page);
          await expect(page).toHaveURL(/\/staff\/sign-in/);
          const seen = await page.content();
          expect(["Finn Sixa", finn.email, "Lock sign-in"].filter((text) => seen.includes(text))).toEqual([]);
        }
        for (const route of ["/staff/members", `/staff/members/${finnId}`]) {
          await visit(page, route);
          await expect(page).toHaveURL(/\/staff\/sign-in/);
        }
        // A member: no staff page or route.
        const bowenPage = await newTab();
        await signIn(bowenPage, bowen);
        await visit(bowenPage, "/staff/members");
        await expect(bowenPage).toHaveURL(/\/staff\/sign-in/);
        // Still signed in as a member: the member's cookies go with each ask.
        for (const route of ["/staff/members?q=Sixa", `/staff/members/${finnId}`]) expect((await ask(bowenPage, route)).status, route).toBe(401);
        expect((await ask(bowenPage, `/staff/members/${finnId}/lock`, "POST", { reason: "other", note: "x" }, randomUUID())).status).toBe(401);
        await bowenPage.close();
        // A made-up id.
        const staff = await staffTab(cora);
        await visit(staff, "/staff/members/AAAAAAAAAAAAAAAA");
        await expect(staff.getByTestId("not-found")).toBeVisible();
        await w.design(staff, "member not found");
        expect((await ask(staff, "/staff/members/AAAAAAAAAAAAAAAA")).status).toBe(404);
        await staff.close();
      },
      { expect: [api("/staff/members", 401), api(MEMBER, 401), api(MEMBER, 404), api(`${MEMBER}/lock`, 401)] },
    );
  });

  w.finish();
});
