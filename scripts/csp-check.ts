// Loads pages in Chromium and counts CSP violations and console errors.
//   tsx scripts/csp-check.ts http://localhost:3100 / /about-this-demo /sign-in
import { chromium } from "@playwright/test";

async function main() {
  const [base, ...paths] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI || "inline"} ${e.sample ?? ""}`),
    );
  });
  const consoleErrors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && consoleErrors.push(msg.text()));
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  let total = 0;
  for (const path of paths) {
    const before = consoleErrors.length;
    await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
    const violations = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
    const banner = await page.getByRole("region", { name: "Demo notice" }).isVisible();
    const styled = await page.evaluate(() => getComputedStyle(document.querySelector("[data-testid=demo-banner]")!).position);
    console.log(`${path}: ${violations.length} CSP violations, ${consoleErrors.length - before} console errors, banner visible=${banner}, banner position=${styled}`);
    for (const v of violations) console.log(`   CSP: ${v}`);
    for (const e of consoleErrors.slice(before)) console.log(`   console: ${e.slice(0, 300)}`);
    total += violations.length + consoleErrors.length - before;
  }
  await browser.close();
  process.exit(total === 0 ? 0 : 1);
}

main();
