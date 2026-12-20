import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

// SEC-013 (Phase 6A task 1c): no secrets in the repo; secrets only in env.
// This test reads only files git tracks (`git ls-files`), never .env.local
// or any other untracked file; .env.example is tracked and has no values.
const ROOT = path.resolve(__dirname, "../../..");
const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

// The three framework values read outside config today, each by exact file
// and name (CONVENTIONS.md §7: everything else only in config).
const ALLOWED_ENV_READS: Record<string, string[]> = {
  "src/proxy.ts": ["NODE_ENV"],
  "src/store/redux/index.ts": ["NODE_ENV"],
  "src/instrumentation.ts": ["NEXT_RUNTIME"],
};
const CONFIG_FILE = "src/lib/server/config/index.ts";

const sourceFiles = tracked.filter((file) => file.startsWith("src/") && /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file));

describe("SEC-013: environment variables are read only in config", () => {
  it("reads process.env nowhere in src but config, and the three framework values where they are read", () => {
    const outside: string[] = [];
    for (const file of sourceFiles) {
      if (file.startsWith("src/lib/server/config/")) continue;
      const reads = [...read(file).matchAll(/process\.env(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[[^\]]*\])?/g)];
      for (const [whole, name] of reads) {
        if (!name || !ALLOWED_ENV_READS[file]?.includes(name)) outside.push(`${file}: ${whole}`);
      }
    }
    expect(outside).toEqual([]);
    for (const [file, names] of Object.entries(ALLOWED_ENV_READS)) {
      for (const name of names) expect(read(file), `${file} ${name}`).toContain(`process.env.${name}`);
    }
  });

  it("lists every variable config reads in .env.example, each with an empty value", () => {
    const source = read(CONFIG_FILE);
    const readByConfig = [...source.matchAll(/(?:requireEnv|optionalEnv)\("([A-Z0-9_]+)"\)/g)].map(([, name]) => name);
    expect(readByConfig.length).toBeGreaterThanOrEqual(10);
    const example = read(".env.example");
    const lines = example.split("\n").filter((line) => line.trim() && !line.trim().startsWith("#"));
    const listed = new Map(lines.map((line) => [line.split("=")[0].trim(), line.slice(line.indexOf("=") + 1)]));
    expect(lines.every((line) => /^[A-Z0-9_]+=$/.test(line)), lines.join("\n")).toBe(true);
    for (const name of readByConfig) expect(listed.has(name), name).toBe(true);
    expect([...listed.values()].filter((value) => value !== "")).toEqual([]);
  });
});

describe("SEC-013: no secret in a tracked file", () => {
  it("has no connection string with a user name or password in any tracked text file", () => {
    // A scheme, then a user name and password before an @ and the host;
    // for a database a user name alone counts too.
    const withCredentials = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`<>]+:[^\s/@'"`<>]+@/i;
    const databaseUser = /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|amqps?):\/\/[^\s/@'"`<>]+@/i;
    const found = tracked
      .filter((file) => !/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|zip|gz)$/i.test(file))
      .filter((file) => {
        const text = read(file);
        return !text.includes("\0") && (withCredentials.test(text) || databaseUser.test(text));
      });
    expect(found).toEqual([]);
  });

  it("ignores .env, .env.local and every other .env.* file, but not .env.example; none of them is tracked but the example", () => {
    const isIgnored = (file: string) => spawnSync("git", ["check-ignore", "--no-index", "-q", file], { cwd: ROOT }).status === 0;
    for (const file of [".env", ".env.local", ".env.production", ".env.development.local", ".env.test", "env.local"]) {
      expect(isIgnored(file), file).toBe(true);
    }
    expect(isIgnored(".env.example")).toBe(false);
    expect(tracked.filter((file) => path.basename(file).startsWith(".env") || path.basename(file) === "env.local")).toEqual([".env.example"]);
  });
});

describe("SEC-013: gitleaks before every commit", () => {
  const HOOK = path.join(ROOT, ".githooks/pre-commit");

  it("has the npm script that scans the whole git history, and only what git holds", () => {
    const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    expect(scripts["secrets:check"]).toBe("gitleaks git --redact --no-banner .");
    expect(JSON.stringify(scripts)).not.toMatch(/gitleaks (dir|detect --no-git|protect)/);
    expect(fs.existsSync(path.join(ROOT, ".gitleaks.toml"))).toBe(false);
  });

  it("has a versioned, executable pre-commit hook, and init.sh points this clone at it", () => {
    expect(tracked).toContain(".githooks/pre-commit");
    expect(fs.statSync(HOOK).mode & 0o111).not.toBe(0);
    const hook = read(".githooks/pre-commit");
    expect(hook).toContain("gitleaks git --pre-commit --staged --redact");
    expect(hook).not.toMatch(/gitleaks dir/);
    expect(read("init.sh")).toContain("git config --local core.hooksPath .githooks");
  });

  it("refuses a commit when gitleaks is missing", () => {
    const result = spawnSync("/bin/sh", [HOOK], { cwd: ROOT, env: { NODE_ENV: "test", PATH: "/usr/bin:/bin" }, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("gitleaks is not installed");
  });

  // In a throwaway repository outside this one: a token made at run time
  // (so no secret is written in this file) is refused; a clean file isn't.
  it("refuses a staged secret and lets a clean change through", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sc-hook-"));
    try {
      const run = (...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
      run("init", "-q");
      run("config", "user.email", "hook-test@example.com");
      run("config", "user.name", "Hook test");
      run("config", "commit.gpgsign", "false");
      fs.mkdirSync(path.join(dir, ".githooks"));
      fs.copyFileSync(HOOK, path.join(dir, ".githooks/pre-commit"));
      fs.chmodSync(path.join(dir, ".githooks/pre-commit"), 0o755);
      run("config", "core.hooksPath", ".githooks");

      fs.writeFileSync(path.join(dir, "notes.txt"), "Nothing secret here.\n");
      run("add", "notes.txt");
      const clean = run("commit", "-q", "-m", "clean");
      expect(clean.status, clean.stderr).toBe(0);

      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
      const token = ["gh", "p_", Array.from(crypto.randomBytes(36), (byte) => alphabet[byte % alphabet.length]).join("")].join("");
      fs.writeFileSync(path.join(dir, "settings.txt"), `token = "${token}"\n`);
      run("add", "settings.txt");
      const leaked = run("commit", "-q", "-m", "leak");
      expect(leaked.status).not.toBe(0);
      expect(leaked.stderr).toContain("gitleaks found a possible secret");
      expect(`${leaked.stdout}${leaked.stderr}`).not.toContain(token);
      expect(run("log", "--oneline").stdout.trim().split("\n")).toHaveLength(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
