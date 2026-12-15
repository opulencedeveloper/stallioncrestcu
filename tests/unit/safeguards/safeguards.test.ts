import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { EmailTransport } from "@/lib/server/demo-inbox/enum";
import { memberService } from "@/lib/server/member/service";
import { aboutContent } from "@/resources/about";
import { demoNoticeContent, siteContent } from "@/resources/layout";

// ABA routing checksum: 3·(d1+d4+d7) + 7·(d2+d5+d8) + (d3+d6+d9) ≡ 0 (mod 10).
function abaChecksumOk(routing: string) {
  const d = routing.split("").map(Number);
  return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
}
// First two digits of every valid ABA routing number.
const VALID_ABA_PREFIXES = [
  ...Array.from({ length: 13 }, (_, i) => i), // 00–12
  ...Array.from({ length: 12 }, (_, i) => 21 + i), // 21–32
  ...Array.from({ length: 12 }, (_, i) => 61 + i), // 61–72
  80,
];

function filesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

describe("SAFE-004: demo routing number", () => {
  const routing = config.demo.routingNumber;
  it("is 9 digits with a prefix outside every valid ABA range", () => {
    expect(routing).toMatch(/^\d{9}$/);
    expect(VALID_ABA_PREFIXES).not.toContain(Number(routing.slice(0, 2)));
  });
  it("fails the ABA checksum, so it can never be a real bank's", () => {
    expect(abaChecksumOk(routing)).toBe(false);
    expect(abaChecksumOk("011000015")).toBe(true); // a known-valid number checks the formula
  });
  it("is labeled DEMO", () => {
    expect(config.demo.routingLabel).toBe("DEMO");
  });
  it("is typed in one place only, config: no other file in src holds it", () => {
    const holders = filesUnder(path.resolve("src"))
      .filter((file) => fs.readFileSync(file, "latin1").replace(/[\s_.-]/g, "").includes(routing))
      .map((file) => path.relative(process.cwd(), file));
    expect(holders).toEqual(["src/lib/server/config/index.ts"]);
  });
  it("the about page shows the number and its DEMO label from config", () => {
    const shown = aboutContent({ routingNumber: "111", routingLabel: "LABEL" }).sections.flatMap((section) => section.items);
    expect(shown.filter((item) => item.includes("routing number"))).toEqual([
      "The routing number 111 is a fixed demo number that no real bank can have. It is always labeled LABEL.",
    ]);
    const page = fs.readFileSync(path.resolve("src/app/(landing)/about-this-demo/page.tsx"), "utf8");
    expect(page).toContain("config.demo");
  });
});

describe("SAFE-003: no regulator names, logos or claims", () => {
  const banned = /\b(FDIC|NCUA)\b|Equal Housing|federally insured|insured by|NCUSIF/i;
  const files = [...filesUnder(path.resolve("src")), ...filesUnder(path.resolve("public"))];
  it("scans the app's source and public files", () => {
    expect(files.length).toBeGreaterThan(20);
  });
  it.each(files.map((file) => [path.relative(process.cwd(), file)]))("%s has no banned term", (file) => {
    const text = fs.readFileSync(file, "latin1");
    expect(banned.exec(text)?.[0] ?? null).toBeNull();
  });
});

describe("interest wording (owner answer Q15)", () => {
  it("never says APR or APY anywhere in the app", () => {
    for (const file of filesUnder(path.resolve("src"))) {
      expect(/\bAP[RY]\b/.test(fs.readFileSync(file, "utf8")), file).toBe(false);
    }
  });
});

describe("SAFE-001/002: demo notice wording", () => {
  it("is exactly the safeguard sentence, in the banner, footer and metadata", () => {
    expect(demoNoticeContent.banner).toBe("Demo project. Not a real bank. No real money.");
    expect(demoNoticeContent.footer).toContain("Not a real bank. No real money.");
    expect(siteContent.description.startsWith("Demo project.")).toBe(true);
    expect(siteContent.titleSuffix).toBe(" · Demo");
  });
});

describe("SAFE-006: Demo ID instead of an SSN (D1)", () => {
  it("is DEMO-XXXX-XXXX from an alphabet without look-alikes, never a 9-digit number", () => {
    for (let i = 0; i < 500; i++) {
      const id = memberService.generateDemoId();
      expect(id).toMatch(/^DEMO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(id.replace(/\D/g, "")).not.toMatch(/^\d{9}$/);
    }
  });
  it("accepts only fictional 555-0100…555-0199 phone numbers", () => {
    const pattern = config.demo.phonePattern;
    for (const ok of ["212-555-0142", "(415) 555-0100", "312.555.0199", "2125550150"]) expect(pattern.test(ok), ok).toBe(true);
    for (const bad of ["212-555-0200", "212-555-1234", "212-867-5309", "112-555-0142", "555-0142"]) expect(pattern.test(bad), bad).toBe(false);
  });
});

describe("SAFE-007: email is log-only", () => {
  it("has one transport, the log, and no code or package that could send a real email", () => {
    expect(Object.values(EmailTransport)).toEqual(["log"]);
    expect(config.email.transport).toBe("log");
    const { dependencies } = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as { dependencies: Record<string, string> };
    const mailer = /nodemailer|smtp|sendgrid|mailgun|postmark|^resend$|aws-sdk|mailchimp|sparkpost/i;
    expect(Object.keys(dependencies).filter((name) => mailer.test(name))).toEqual([]);
    const senders = filesUnder(path.resolve("src")).filter((file) => /nodemailer|createTransport|smtps?:\/\/|api\.(sendgrid|mailgun|postmarkapp|resend)\./i.test(fs.readFileSync(file, "utf8")));
    expect(senders).toEqual([]);
  });
});

describe("STAFF-001: the staff console is not linked from public or member pages", () => {
  it("only staff code, the route list and the page guard name a staff page", () => {
    const allowed = /^src\/(app\/staff|app\/api\/v1\/staff|components\/staff|lib\/server|constants\/(auth|routes)\.ts|proxy\.ts|hooks\/useHttp\.ts)/;
    const files = filesUnder(path.resolve("src")).filter((file) => /\.(ts|tsx)$/.test(file)).map((file) => path.relative(process.cwd(), file));
    const naming = files.filter((file) => /["'`]\/staff\b|ROUTES\.STAFF_/.test(fs.readFileSync(file, "utf8").replace(/^import .*$/gm, "")));
    expect(naming.filter((file) => !allowed.test(file))).toEqual([]);
    expect(naming).toContain("src/components/staff/StaffSignInForm.tsx");
  });
});
