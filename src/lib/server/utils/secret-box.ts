import crypto from "node:crypto";
import config from "../config";

// Encrypts secrets stored for members with AES-256-GCM, so a database leak
// doesn't leak them: the key lives only in the environment. The stored form
// is "<version>.<iv>.<tag>.<ciphertext>", base64. Version 1 is for TOTP
// secrets (Phase 1B); version 2 is bound to an owner and a field as
// additional data, under a key of its own (Phase 7B, identity-vault.ts).
class SecretBox {
  public seal(plaintext: string): string {
    return this.encrypt(config.secrets.version, plaintext, config.secrets.encryptionKey);
  }

  // Null when the value was altered, or sealed with another key.
  public open(sealed: string): string | null {
    return this.decrypt(config.secrets.version, sealed, config.secrets.encryptionKey);
  }

  public sealBound(plaintext: string, key: Buffer, binding: string): string {
    return this.encrypt(config.secrets.boundVersion, plaintext, key, binding);
  }

  // Null also when it was sealed for another owner or field.
  public openBound(sealed: string, key: Buffer, binding: string): string | null {
    return this.decrypt(config.secrets.boundVersion, sealed, key, binding);
  }

  private encrypt(version: string, plaintext: string, key: Buffer, binding?: string): string {
    const { algorithm, ivBytes } = config.secrets;
    const iv = crypto.randomBytes(ivBytes);
    const cipher = crypto.createCipheriv(algorithm, key, iv) as crypto.CipherGCM;
    if (binding) cipher.setAAD(Buffer.from(binding, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return [version, ...[iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64"))].join(".");
  }

  private decrypt(wanted: string, sealed: string, key: Buffer, binding?: string): string | null {
    const [version, iv, tag, ciphertext] = sealed.split(".");
    if (version !== wanted || !iv || !tag || !ciphertext) return null;
    try {
      const decipher = crypto.createDecipheriv(config.secrets.algorithm, key, Buffer.from(iv, "base64")) as crypto.DecipherGCM;
      if (binding) decipher.setAAD(Buffer.from(binding, "utf8"));
      decipher.setAuthTag(Buffer.from(tag, "base64"));
      return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }
}

export const secretBox = new SecretBox();
