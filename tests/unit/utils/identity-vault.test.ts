import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { identityVault, VaultField } from "@/lib/server/utils/identity-vault";
import { secretBox } from "@/lib/server/utils/secret-box";

const { Ssn, LinkedAccount } = VaultField;
const NUMBER = "912241234";
const [ANA, BEN] = ["64b000000000000000000001", "64b000000000000000000002"];

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sources(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("identity numbers and account numbers at rest (D94)", () => {
  it("opens only for the member and the field it was sealed for", () => {
    const sealed = identityVault.seal(Ssn, ANA, NUMBER);
    expect(sealed).toMatch(/^v2\./);
    expect(sealed).not.toContain(NUMBER);
    expect(identityVault.open(Ssn, ANA, sealed)).toBe(NUMBER);
    expect(identityVault.open(Ssn, BEN, sealed)).toBeNull();
    expect(identityVault.open(LinkedAccount, ANA, sealed)).toBeNull();
    expect(identityVault.seal(Ssn, ANA, NUMBER)).not.toBe(sealed);
  });

  it("doesn't open an altered value, or one of the other kind", () => {
    const sealed = identityVault.seal(Ssn, ANA, NUMBER);
    const parts = sealed.split(".");
    const flipped = Buffer.from(parts[3], "base64");
    flipped[0] ^= 1;
    expect(identityVault.open(Ssn, ANA, [...parts.slice(0, 3), flipped.toString("base64")].join("."))).toBeNull();
    expect(identityVault.open(Ssn, ANA, secretBox.seal(NUMBER))).toBeNull();
    expect(secretBox.open(sealed)).toBeNull();
    expect(secretBox.open(["v1", ...parts.slice(1)].join("."))).toBeNull();
  });

  it("hashes with a key: not a plain hash, and another for each field", () => {
    const hash = identityVault.hash(Ssn, NUMBER);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(identityVault.hash(Ssn, NUMBER)).toBe(hash);
    expect(hash).not.toBe(crypto.createHash("sha256").update(NUMBER).digest("hex"));
    expect(hash).not.toBe(crypto.createHmac("sha256", config.secrets.encryptionKey).update(NUMBER).digest("hex"));
    expect(identityVault.hash(LinkedAccount, NUMBER)).not.toBe(hash);
  });

  // Sealed as Phase 1B did it, byte by byte: a two-factor secret already
  // stored must still open.
  it("still opens a two-factor secret sealed before Phase 7B", () => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", config.secrets.encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update("JBSWY3DPEHPK3PXP", "utf8"), cipher.final()]);
    const old = ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ciphertext.toString("base64")].join(".");
    expect(secretBox.open(old)).toBe("JBSWY3DPEHPK3PXP");
    expect(secretBox.open(secretBox.seal("JBSWY3DPEHPK3PXP"))).toBe("JBSWY3DPEHPK3PXP");
  });

  it("is opened nowhere in the app: nothing needs a full number", () => {
    const opening = /identityVault\s*(\?\.|\.|\[)\s*["'`]?open|openBound|\{[^}]*\bopen\b[^}]*\}\s*=\s*identityVault/;
    const callers = [...sources("src"), ...sources("scripts")].filter((file) => opening.test(fs.readFileSync(file, "utf8")));
    expect(callers.map((file) => path.relative(process.cwd(), file)).sort()).toEqual(["src/lib/server/utils/identity-vault.ts", "src/lib/server/utils/secret-box.ts"]);
    expect(["identityVault.open(a)", "identityVault['open'](a)", "const { open } = identityVault"].every((planted) => opening.test(planted))).toBe(true);
  });
});
