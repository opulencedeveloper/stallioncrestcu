import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { memberService } from "@/lib/server/member/service";
import { describePage, siteNotice } from "@/resources/layout";
import GlobalError from "@/app/global-error";
import { BANNED_UI_WORDS, OLD_NAME_WORDS } from "../../support/banned-words";
import { BRAND } from "@/constants/brand";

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

describe("SAFE-004: the routing number", () => {
  const routing = config.demo.routingNumber;
  it("is 9 digits with a prefix outside every valid ABA range", () => {
    expect(routing).toMatch(/^\d{9}$/);
    expect(VALID_ABA_PREFIXES).not.toContain(Number(routing.slice(0, 2)));
  });
  it("fails the ABA checksum, so it can never be a real bank's", () => {
    expect(abaChecksumOk(routing)).toBe(false);
    expect(abaChecksumOk("011000015")).toBe(true); // a known-valid number checks the formula
  });
  it("is typed in one place only, config: no other file in src holds it", () => {
    const holders = filesUnder(path.resolve("src"))
      .filter((file) => fs.readFileSync(file, "latin1").replace(/[\s_.-]/g, "").includes(routing))
      .map((file) => path.relative(process.cwd(), file));
    expect(holders).toEqual(["src/lib/server/config/index.ts"]);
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

// "APY" is shown on savings from Phase 5A (owner, 2026-12-19); "APR" never.
describe("interest wording (owner answer Q15, and 2026-12-19)", () => {
  it("never says APR anywhere in the app", () => {
    for (const file of filesUnder(path.resolve("src"))) {
      expect(/\bAPR\b/.test(fs.readFileSync(file, "utf8")), file).toBe(false);
    }
  });
});

describe("SAFE-001/002: the footer line", () => {
  it("is exactly the safeguard sentence, the same in the page descriptions and emails", () => {
    expect(siteNotice).toBe("Tavren Holt");
    expect(describePage("X")).toBe(`${siteNotice} X`);
    expect(config.app.notice).toBe(siteNotice);
  });
  it("is near the top of README.md", () => {
    const top = fs.readFileSync(path.resolve("README.md"), "utf8").split("\n").slice(0, 5).join("\n");
    expect(top).toContain(siteNotice);
  });
  it("is in the root layout, last, and on the page that replaces a failed root layout", () => {
    // Last in the root layout, after the page (and after the public footer,
    // which only the pages of signed-out visitors render; owner, Phase 5A review).
    expect(fs.readFileSync(path.resolve("src/app/layout.tsx"), "utf8")).toMatch(/\{children\}\s*<\/Box>\s*<SiteNotice \/>\s*<\/Box>/);
    const html = renderToStaticMarkup(createElement(GlobalError, { error: new Error("secret detail"), retry: () => undefined }));
    expect(html).toContain(`${siteNotice}</p></body>`);
    expect(html).toContain('content="noindex, nofollow"');
    expect(html).not.toContain("secret detail");
    expect(html).not.toContain("<style");
  });
  it("every page describes itself starting with the sentence", () => {
    const pages = filesUnder(path.resolve("src/app")).filter((file) => /\/(page|layout)\.tsx$/.test(file));
    const bad = pages.filter((file) => {
      const text = fs.readFileSync(file, "utf8");
      return /description:/.test(text) && !/description: describePage\(/.test(text);
    });
    expect(pages.length).toBeGreaterThan(10);
    expect(bad).toEqual([]);
  });
});

describe('the word "demo" is gone from everything users see (owner, 2026-12-15)', () => {
  // Every string literal, template and JSX text in the app, without the
  // names users never see: imports, code names, test ids and API paths.
  const hidden = /^(DEMO-|DEMO_FUNDING|demo|demoId)$/;
  it("no text in src, public or a page address says it", () => {
    const found: string[] = [];
    for (const file of filesUnder(path.resolve("src")).filter((name) => /\.tsx?$/.test(name))) {
      const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, kind);
      const walk = (node: ts.Node) => {
        if (ts.isImportDeclaration(node)) return;
        const text = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text : "";
        if (/demo/i.test(text) && !hidden.test(text.trim())) found.push(`${path.relative(process.cwd(), file)}: ${text.trim()}`);
        ts.forEachChild(node, walk);
      };
      walk(source);
    }
    expect(found).toEqual([]);
    expect(filesUnder(path.resolve("public")).filter((file) => /demo/i.test(file) || /demo/i.test(fs.readFileSync(file, "latin1")))).toEqual([]);
    expect(filesUnder(path.resolve("src/app")).map((file) => path.relative("src/app", file)).filter((file) => /demo/i.test(file) && !file.startsWith("api/"))).toEqual([]);
  });

  // What the owner reads: every script with its output and comments, the
  // terminal messages of init.sh, the README and .env.example (Phase 4B,
  // task 1d). Only code names that stored data uses may stay.
  it("no script, terminal message, README or .env.example says it", () => {
    const codeNames = /config\.demo\b|\bdemoId\w*|\b\w+DemoId\w*|\bDEMO_FUNDING\b|\bDemoFunding\b|"DEMO-"|OLD_LAST_NAME = "Demo"/g;
    const files = [...filesUnder(path.resolve("scripts")), ...["init.sh", "README.md", ".env.example"].map((name) => path.resolve(name))];
    const found = files.flatMap((file) =>
      fs
        .readFileSync(file, "utf8")
        .split("\n")
        .map((line, index) => [line.replace(codeNames, ""), `${path.relative(process.cwd(), file)}:${index + 1}`])
        .filter(([line]) => /demo/i.test(line))
        .map(([line, where]) => `${where}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });
});

describe("no test, simulation or made-up wording in anything users see (owner, 2026-12-21)", () => {
  // Exact code names users never see, each with its reason. Nothing else.
  const codeNames = new Set([
    "practice", // EmailTransport.Practice, a stored code
    "simulated", // EmailFailure.Simulated, a stored code
    "The clock can be moved only in the test and walkthrough databases", // thrown only by test and walkthrough scripts
  ]);
  const allowed = (text: string) => text === siteNotice || codeNames.has(text);

  it("no text in src says it", () => {
    const found: string[] = [];
    for (const file of filesUnder(path.resolve("src")).filter((name) => /\.tsx?$/.test(name))) {
      const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, kind);
      const walk = (node: ts.Node) => {
        if (ts.isImportDeclaration(node)) return;
        const text = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text.trim() : "";
        if (BANNED_UI_WORDS.test(text) && !allowed(text)) found.push(`${path.relative(process.cwd(), file)}: ${text}`);
        ts.forEachChild(node, walk);
      };
      walk(source);
    }
    expect(found).toEqual([]);
  });

  it("no public file or page address says it", () => {
    expect(filesUnder(path.resolve("public")).filter((file) => BANNED_UI_WORDS.test(path.basename(file)) || BANNED_UI_WORDS.test(fs.readFileSync(file, "latin1")))).toEqual([]);
    const pages = filesUnder(path.resolve("src/app")).map((file) => path.relative("src/app", file)).filter((file) => !file.startsWith("api/"));
    expect(pages.filter((file) => BANNED_UI_WORDS.test(file.replace(/[/_.()[\]-]+/g, " ")))).toEqual([]);
  });

  it("the pattern catches each word and lets the footer line through", () => {
    for (const word of ["test", "Sample", "SIMULATED", "fake", "made up", "made-up", "mock", "dummy", "fictional", "fictitious", "invented", "practice", "pretend", "not a real check", "isn't real", "no real money"]) {
      expect(BANNED_UI_WORDS.test(`a ${word} b`), word).toBe(true);
    }
    expect(allowed(siteNotice)).toBe(true);
    expect(BANNED_UI_WORDS.test("Mockup")).toBe(false);
  });
});

// Phase 7C (owner, 2026-12-21): the product is Tavren Holt, named in one
// place, and its old name and mark are gone from everything users see. The
// internal names that keep the old name (docs/architecture.md §2) are run
// together, so a whole-word search never finds them; the test proves both.
describe("the name Tavren Holt, and no old name, crest or shield (owner, 2026-12-21)", () => {
  // The only places the old name may stay: users never see them.
  const INTERNAL_NAMES = /stallioncrestcu(_dev|_test|_walkthrough|_demo)?\b|stallioncrestcu\/(ssn|linked-account)\/(seal|hash)\/v1|"stallioncrest"/g;
  const texts = (file: string) => {
    const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, kind);
    const out: string[] = [];
    const walk = (node: ts.Node) => {
      if (ts.isImportDeclaration(node)) return;
      if (ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) out.push(node.text.trim());
      ts.forEachChild(node, walk);
    };
    walk(source);
    return out.filter(Boolean);
  };
  const sources = () => filesUnder(path.resolve("src")).filter((name) => /\.tsx?$/.test(name));

  it("the name is Tavren Holt, the short and the full name alike, and config reads it from the one constant", () => {
    expect(BRAND.NAME).toBe("Tavren Holt");
    expect(config.app.name).toBe(BRAND.NAME);
    expect(config.app.shortName).toBe(BRAND.NAME);
    expect(config.mfa.issuer).toBe(BRAND.NAME);
  });

  it("no other file in src types the name: it comes from src/constants/brand.ts", () => {
    const holders = sources()
      .filter((file) => texts(file).some((text) => /Tavren Holt/.test(text)))
      .map((file) => path.relative(process.cwd(), file));
    expect(holders).toEqual(["src/constants/brand.ts"]);
  });

  it("no plain string holds the name's placeholder instead of the name", () => {
    const found = sources().flatMap((file) => texts(file).filter((text) => /\$\{(BRAND\.NAME|config\.app\.(short)?[nN]ame)\}/.test(text) && !/`/.test(text)).map((text) => `${path.relative(process.cwd(), file)}: ${text}`));
    const plain = found.filter((line) => fs.readFileSync(path.resolve(line.split(":")[0]), "utf8").includes(`"${line.slice(line.indexOf(": ") + 2)}"`));
    expect(plain).toEqual([]);
  });

  it("no text in src says the old name, crest or shield", () => {
    const found = sources().flatMap((file) =>
      texts(file)
        .filter((text) => OLD_NAME_WORDS.test(text.replace(INTERNAL_NAMES, " ")))
        .map((text) => `${path.relative(process.cwd(), file)}: ${text}`),
    );
    expect(found).toEqual([]);
  });

  it("no public file, page address or browser icon says it", () => {
    const files = [...filesUnder(path.resolve("public")), ...filesUnder(path.resolve("src/app")).filter((file) => /\.(svg|ico|png)$/.test(file))];
    expect(files.filter((file) => OLD_NAME_WORDS.test(path.basename(file)) || OLD_NAME_WORDS.test(fs.readFileSync(file, "latin1")))).toEqual([]);
    const pages = filesUnder(path.resolve("src/app")).map((file) => path.relative("src/app", file));
    expect(pages.filter((file) => OLD_NAME_WORDS.test(file.replace(/[/_.()[\]-]+/g, " ")))).toEqual([]);
  });

  it("the pattern catches each word, whole and in any case, and never the internal names", () => {
    for (const text of ["Stallion Crest", "STALLION", "the crest", "a Shield", "shields"]) expect(OLD_NAME_WORDS.test(text), text).toBe(true);
    for (const text of ["stallioncrestcu_dev", "stallioncrestcu_walkthrough", "stallioncrestcu/ssn/seal/v1", "stallioncrestcu", "crestfallen", "Tavren Holt"]) expect(OLD_NAME_WORDS.test(text), text).toBe(false);
  });

  it("the weak-password list keeps the old name and has the new one", () => {
    expect(config.password.commonPasswords).toEqual(expect.arrayContaining(["stallioncrest", "Tavren Holt"]));
  });
});

// Phase 7B (D93, D101): the Social Security number field exists, and nothing
// can be uploaded, so nothing users see may say otherwise.
describe("no text about photos or uploads, or that there is no Social Security number (owner, 2026-12-21)", () => {
  const OLD_WORDS = /\bnever asks? for (a|your) Social Security number\b|\bno Social Security number\b|\bphoto(s|graph\w*)?\b|\bupload(s|ed|ing)?\b/i;

  it("no text in src says it", () => {
    const found: string[] = [];
    for (const file of filesUnder(path.resolve("src")).filter((name) => /\.tsx?$/.test(name))) {
      const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, kind);
      const walk = (node: ts.Node) => {
        if (ts.isImportDeclaration(node)) return;
        const text = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text.trim() : "";
        if (OLD_WORDS.test(text)) found.push(`${path.relative(process.cwd(), file)}: ${text}`);
        ts.forEachChild(node, walk);
      };
      walk(source);
    }
    expect(found).toEqual([]);
  });

  it("the pattern catches each of them", () => {
    for (const text of ["We never ask for a Social Security number", "there is no Social Security number field", "Photograph your check", "Add the photo", "two photos", "Upload it", "uploaded"]) expect(OLD_WORDS.test(text), text).toBe(true);
    expect(OLD_WORDS.test("Have your Social Security number ready")).toBe(false);
  });

  it("no file input, camera capture or multipart form exists in the app, and nothing reads one", () => {
    const found = filesUnder(path.resolve("src"))
      .filter((file) => /\.tsx?$/.test(file) && /type=["']file["']|type: ["']file["']|capture=|multipart\/form-data|\.formData\(\)|FileReader|createImageBitmap|createObjectURL\((?!new Blob)|getUserMedia|GridFSBucket|from "sharp"/.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.relative(process.cwd(), file));
    expect(found).toEqual([]);
    const { dependencies, devDependencies } = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as Record<string, Record<string, string>>;
    expect(Object.keys({ ...dependencies, ...devDependencies })).not.toContain("sharp");
  });
});

describe("SAFE-006: the Member number and the phone rule (D1, D93)", () => {
  it("is XXXX-XXXX from an alphabet without look-alikes, never a 9-digit number", () => {
    for (let i = 0; i < 500; i++) {
      const id = memberService.generateMemberNumber();
      expect(id).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(id.replace(/\D/g, "")).not.toMatch(/^\d{9}$/);
    }
  });
  it("an older record's prefix is stored but never shown", () => {
    expect(memberService.memberNumber({ demoId: "DEMO-K7QF-2MXP" })).toBe("K7QF-2MXP");
    expect(memberService.memberNumber({ demoId: "K7QF-2MXP" })).toBe("K7QF-2MXP");
  });
  it("accepts only fictional 555-0100…555-0199 phone numbers", () => {
    const pattern = config.demo.phonePattern;
    for (const ok of ["212-555-0142", "(415) 555-0100", "312.555.0199", "2125550150"]) expect(pattern.test(ok), ok).toBe(true);
    for (const bad of ["212-555-0200", "212-555-1234", "212-867-5309", "112-555-0142", "555-0142"]) expect(pattern.test(bad), bad).toBe(false);
  });
});

describe("SAFE-007: only the app itself talks to the outside, and only to Resend (D48, D50)", () => {
  const server = filesUnder(path.resolve("src")).filter((file) => /\.tsx?$/.test(file));
  it("no package that could send email or move money", () => {
    const { dependencies } = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as { dependencies: Record<string, string> };
    const outside = /nodemailer|smtp|sendgrid|mailgun|postmark|^resend$|aws-sdk|mailchimp|sparkpost|plaid|stripe|dwolla|adyen|paypal|braintree|square/i;
    expect(Object.keys(dependencies).filter((name) => outside.test(name))).toEqual([]);
  });
  it("the only outside address in the app's code is Resend's, in one place", () => {
    const found: string[] = [];
    for (const file of server) {
      for (const [address] of fs.readFileSync(file, "utf8").matchAll(/\b(?:https?|wss?|smtps?|ftps?|sftp):\/\/[^\s"'`)]+/g)) found.push(`${path.relative(process.cwd(), file)} ${address}`);
    }
    // app.invalid: the base for reading a relative path; nothing is asked of it.
    // Smartsupp live chat (owner, 2026-12-25): the visitor's browser loads it
    // and talks to it; the server never does. Its loader is in LiveChat.tsx,
    // and its hosts are in the page CSP.
    const smartsupp = /^(src\/components\/shared\/LiveChat\.tsx|src\/proxy\.ts) (https|wss):\/\/(www|\*)\.smartsupp(chat|cdn)?\.com\b/;
    const inert = /^src\/lib\/server\/utils\/index\.ts https:\/\/app\.invalid$|^\S+ https?:\/\/(localhost|127\.0\.0\.1)\b|^src\/lib\/server\/email\/resend\.ts https:\/\/resend\.com\/docs\//;
    expect(found.filter((line) => !inert.test(line) && !smartsupp.test(line))).toEqual(["src/lib/server/config/index.ts https://api.resend.com/emails"]);
  });
  it("server code calls fetch in one file, and opens no other connection", () => {
    const calls = /\bfetch\(|\baxios\b|\bXMLHttpRequest\b|from "(node:)?(https?|http2|net|tls|dgram|dns|undici)"/;
    const naming = server.map((file) => path.relative(process.cwd(), file)).filter((file) => /^src\/(lib\/server|app\/api|proxy|instrumentation)/.test(file) && calls.test(fs.readFileSync(file, "utf8")));
    expect(naming).toEqual(["src/lib/server/email/resend.ts"]);
  });
  it("the Inbox is gone: no page, route or text", () => {
    const found = server.filter((file) => /inbox/i.test(file) || /inbox/i.test(fs.readFileSync(file, "utf8")));
    expect(found.map((file) => path.relative(process.cwd(), file))).toEqual([]);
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
