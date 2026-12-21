// npm run screens:signed-in -- setup <folder>
// npm run screens:signed-in -- shoot <folder> <name>
// npm run screens:signed-in -- compare <folder> <before> <after>
//
// Phase 7A task 8: proof that the redesign of the public and sign-in pages
// left the signed-in member app and the staff console as they were. The
// same pages are photographed before and after, from the same walkthrough
// database and the same clock, and compared pixel by pixel.
//
// setup:   empties the walkthrough database, sets its clock to a fixed
//          moment, makes a member with history and the three staff, signs
//          each in once (so the browser is a known device and the staff
//          member's two-step sign-in is set up), and saves a copy of the
//          database and what the browser keeps, all in <folder>.
// shoot:   puts that copy back, sets the clock to the same moment, signs in
//          again and takes full-page pictures at 390×844 and 1440×900 into
//          <folder>/<name>/.
// compare: counts the differing pixels of each pair, in a browser canvas
//          (no image package).
//
// The app must be running as a production build on the walkthrough
// database at SCREENS_URL (default http://localhost:3200). <folder> is
// outside the repository: the pictures are never committed, and what it
// keeps (passwords, the two-step key) is never printed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { assertTestDatabase } from "../tests/support/db-guard";
import { createWalkthroughHistory, type WalkthroughHistory } from "../tests/support/walkthrough-history";
import { createWalkthroughStaff, type WalkthroughStaff } from "../tests/support/walkthrough-staff";
import { Authenticator, confirmSetup, enterCode, recoveryCodes, submitStaffSignIn } from "../tests/walkthrough/security-actions";

const walkthroughDb = process.env.MONGODB_WALKTHROUGH_DB_NAME;
assertTestDatabase(walkthroughDb, "_walkthrough");
const baseURL = process.env.SCREENS_URL ?? "http://localhost:3200";
// Wednesday, January 20, 2027, 10:00 AM ET: for the money clock and the browser's.
const FIXED = new Date("2027-01-20T15:00:00.000Z");
const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
  desktop: { viewport: { width: 1440, height: 900 } },
} as const;

const [mode, folderArg, ...rest] = process.argv.slice(2);
if (!folderArg) throw new Error("A folder is needed");
const folder = path.resolve(folderArg);
if (folder.startsWith(process.cwd())) throw new Error("Use a folder outside the repository");
const file = (name: string) => path.join(folder, name);

function mongo(args: string[], input?: Buffer) {
  const container = execFileSync("docker", ["ps", "-q", "--filter", "ancestor=mongo:8"], { encoding: "utf8" }).trim().split("\n")[0];
  if (!container) throw new Error("MongoDB isn't running (./init.sh --db-only)");
  return execFileSync("docker", ["exec", "-i", container, ...args], { input, maxBuffer: 1024 * 1024 * 1024 });
}

// The money clock at FIXED, written straight into the copy put back (moveTo
// only moves forward, and real time has gone on since the copy was made).
function fixClock() {
  const offsetMs = FIXED.getTime() - Date.now();
  mongo(["mongosh", "--quiet", walkthroughDb!, "--eval", `db.clock.updateOne({ _id: "offset" }, { $set: { offsetMs: ${offsetMs} } }, { upsert: true })`]);
}

async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .MuiSkeleton-root'));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map((a) => a.finished.catch(() => undefined))).then(() => undefined));
}

async function memberSignIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await settled(page);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/dashboard$/);
  await settled(page);
}

interface Saved {
  member: { email: string; password: string };
  staff: { email: string; password: string; key: string };
}

async function setup(browser: Browser) {
  fs.mkdirSync(folder, { recursive: true });
  execFileSync("npm", ["run", "--silent", "db:reset-walkthrough"], { stdio: "inherit" });
  execFileSync("npm", ["run", "--silent", "db:walkthrough-clock", "--", FIXED.toISOString()], { stdio: "inherit" });
  // The history's hold is placed by a staff member, so staff come first.
  const staff = (JSON.parse(createWalkthroughStaff()) as WalkthroughStaff[]).find((person) => person.role === "compliance_admin")!;
  const history = JSON.parse(createWalkthroughHistory()) as WalkthroughHistory;
  const context = await browser.newContext({ baseURL });
  await context.addInitScript(NAME_HELPER);
  const page = await context.newPage();
  await memberSignIn(page, history.robin.email, history.robin.password);
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await page.waitForURL(/\/sign-in$/);
  await page.goto("/staff/sign-in");
  await settled(page);
  await submitStaffSignIn(page, staff.email, staff.password);
  await page.waitForURL(/\/staff\/setup-mfa$/);
  await settled(page);
  await page.getByRole("button", { name: "Show the QR code" }).click();
  const app = new Authenticator(await page.getByTestId("mfa-key").innerText());
  const key = (await page.getByTestId("mfa-key").innerText()).replace(/\s/g, "");
  await confirmSetup(page, await app.next(page));
  await recoveryCodes(page);
  await page.getByRole("button", { name: "Continue to staff home" }).click();
  await page.waitForURL(/\/staff$/);
  await settled(page);
  // Only the known-device cookie goes on: every shot signs in afresh.
  const state = await context.storageState();
  await context.close();
  fs.writeFileSync(file("browser.json"), JSON.stringify({ cookies: state.cookies.filter((c) => c.name.endsWith("sc_dev")), origins: [] }));
  const saved: Saved = { member: { email: history.robin.email, password: history.robin.password }, staff: { email: staff.email, password: staff.password, key } };
  fs.writeFileSync(file("people.json"), JSON.stringify(saved));
  fs.writeFileSync(file("database.archive"), mongo(["mongodump", "--quiet", "--db", walkthroughDb!, "--archive"]));
  console.log("Saved the walkthrough database copy and the browser state.");
}

async function shoot(browser: Browser, name: string) {
  const saved = JSON.parse(fs.readFileSync(file("people.json"), "utf8")) as Saved;
  mongo(["mongorestore", "--quiet", "--drop", "--nsInclude", `${walkthroughDb}.*`, "--archive"], fs.readFileSync(file("database.archive")));
  fixClock();
  const out = path.join(folder, name);
  fs.mkdirSync(out, { recursive: true });
  const app = new Authenticator(saved.staff.key);
  for (const [size, options] of Object.entries(SIZES)) {
    const context: BrowserContext = await browser.newContext({ ...options, baseURL, storageState: file("browser.json") });
    await context.addInitScript(NAME_HELPER);
    const page = await context.newPage();
    await page.clock.setFixedTime(FIXED);
    const snap = async (label: string) => {
      await settled(page);
      // The staff bar asks for its waiting count only after it knows the role.
      if (label.startsWith("staff-")) await page.getByTestId("staff-nav-deposits").waitFor();
      await page.screenshot({ path: path.join(out, `${size}-${label}.png`), fullPage: true, animations: "disabled", caret: "hide" });
    };
    await memberSignIn(page, saved.member.email, saved.member.password);
    await snap("member-home");
    await page.goto("/accounts");
    await settled(page);
    const account = page.locator('main a[href^="/accounts/"]:not([href*="certificates"])').first();
    await page.goto((await account.getAttribute("href"))!);
    await snap("account-history");
    for (const [label, at] of [["move-money", "/move-money"], ["cards", "/cards"], ["security", "/security"]] as const) {
      await page.goto(at);
      await snap(label);
    }
    await page.goto("/staff/sign-in");
    await settled(page);
    await submitStaffSignIn(page, saved.staff.email, saved.staff.password);
    await page.waitForURL(/\/staff\/mfa$/);
    await settled(page);
    await enterCode(page, await app.next(page), "/api/v1/staff/auth/mfa");
    await page.waitForURL(/\/staff$/);
    await snap("staff-home");
    await page.goto(`/staff/members?q=${encodeURIComponent(saved.member.email)}`);
    await settled(page);
    await page.locator('main a[href^="/staff/members/"]').first().click();
    await page.waitForURL(/\/staff\/members\/[^/?]+$/);
    await snap("staff-member");
    await context.close();
  }
  console.log(`Pictures in ${name}/`);
}

async function compare(browser: Browser, before: string, after: string) {
  const page = await browser.newPage();
  await page.addInitScript(NAME_HELPER);
  await page.goto("about:blank");
  const names = fs.readdirSync(path.join(folder, before)).filter((n) => n.endsWith(".png")).sort();
  const rows: string[] = [];
  for (const name of names) {
    const a = fs.readFileSync(path.join(folder, before, name)).toString("base64");
    const bPath = path.join(folder, after, name);
    if (!fs.existsSync(bPath)) {
      rows.push(`${name}: missing after`);
      continue;
    }
    const b = fs.readFileSync(bPath).toString("base64");
    const result = await page.evaluate(async ([one, two]) => {
      const load = (data: string) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = `data:image/png;base64,${data}`;
      });
      const [x, y] = await Promise.all([load(one), load(two)]);
      const pixels = (img: HTMLImageElement) => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height).data;
      };
      const size = `${x.width}×${x.height} / ${y.width}×${y.height}`;
      if (x.width !== y.width || x.height !== y.height) return { size, differing: -1, total: x.width * x.height, box: "" };
      const p = pixels(x);
      const q = pixels(y);
      let differing = 0;
      let [minX, minY, maxX, maxY] = [Infinity, Infinity, -1, -1];
      for (let i = 0; i < p.length; i += 4) {
        if (p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2] || p[i + 3] !== q[i + 3]) {
          differing += 1;
          const px = (i / 4) % x.width;
          const py = Math.floor(i / 4 / x.width);
          [minX, minY, maxX, maxY] = [Math.min(minX, px), Math.min(minY, py), Math.max(maxX, px), Math.max(maxY, py)];
        }
      }
      return { size, differing, total: x.width * x.height, box: differing ? `x ${minX}–${maxX}, y ${minY}–${maxY}` : "" };
    }, [a, b] as const);
    rows.push(`${name}: ${result.size}, ${result.differing === -1 ? "sizes differ" : `${result.differing} of ${result.total} pixels differ${result.box ? ` (${result.box})` : ""}`}`);
  }
  fs.writeFileSync(path.join(folder, `compare-${before}-${after}.txt`), `${rows.join("\n")}\n`);
  console.log(rows.join("\n"));
}

// tsx keeps function names with a __name helper, also inside the functions
// this script sends to the page; the page gets the same helper.
const NAME_HELPER = "window.__name = (fn) => fn;";

async function main() {
  const browser = await chromium.launch();
  try {
    if (mode === "setup") await setup(browser);
    else if (mode === "shoot") await shoot(browser, rest[0] ?? "shots");
    else if (mode === "compare") await compare(browser, rest[0], rest[1]);
    else throw new Error("setup, shoot or compare");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`signed-in screens failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
