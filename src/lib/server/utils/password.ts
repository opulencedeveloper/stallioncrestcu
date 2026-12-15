import { hash, verify } from "@node-rs/argon2";
import crypto from "node:crypto";
import config from "../config";

// argon2id (the library's default algorithm), OWASP minimum parameters
// (D8, architecture.md §5.2). The parameters are stored in each hash, so
// they can be raised later without breaking existing passwords.
class Password {
  public async hash(password: string) {
    return this.limited(() => hash(password, config.password.argon2));
  }

  // With no stored hash it still verifies against a dummy hash, so an
  // unknown email takes as long as a wrong password.
  public async verify(password: string, storedHash: string | undefined | null) {
    const target = storedHash ?? (await this.dummyHash());
    const ok = await this.limited(() => verify(target, password).catch(() => false));
    return Boolean(storedHash) && ok;
  }

  private dummy: Promise<string> | null = null;

  private dummyHash() {
    this.dummy ??= this.hash(crypto.randomBytes(16).toString("hex"));
    return this.dummy;
  }

  private active = 0;
  private readonly waiting: (() => void)[] = [];

  // At most config.security.maxConcurrentHashes at once: each takes 19 MiB,
  // so a burst of sign-ins can't exhaust the server's memory.
  private async limited<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= config.security.maxConcurrentHashes) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}

export const password = new Password();
