import crypto from "node:crypto";
import config from "../config";
import { secretBox } from "./secret-box";

// What is sealed, and which key and label it gets. A value sealed for one
// of these never opens as another.
export enum VaultField {
  Ssn = "ssn",
  LinkedAccount = "linked-account",
}

// Identity numbers and account numbers at other banks (architecture.md
// D94). Sealed for one owner and one field, and hashed with a key: these
// numbers have so few combinations that a plain hash of one gives it away.
// Keys come from the app's encryption key by HKDF with a label each, so no
// key does two jobs. Changing that key makes every value unreadable.
class IdentityVault {
  public seal(field: VaultField, ownerId: string, value: string): string {
    return secretBox.sealBound(value, this.key(field, "seal"), this.binding(field, ownerId));
  }

  // Nothing in the app may call this: no page, route, job or script needs a
  // full number (a test fails for any call in src). It is here so the tests
  // can prove what a sealed value is bound to.
  public open(field: VaultField, ownerId: string, sealed: string): string | null {
    return secretBox.openBound(sealed, this.key(field, "seal"), this.binding(field, ownerId));
  }

  // The same text gives the same hash; without the key it says nothing.
  public hash(field: VaultField, text: string): string {
    return crypto.createHmac("sha256", this.key(field, "hash")).update(text).digest("hex");
  }

  private binding(field: VaultField, ownerId: string) {
    return `${field}:${ownerId}`;
  }

  private key(field: VaultField, use: "seal" | "hash") {
    const { encryptionKey, derivedKeyBytes } = config.secrets;
    return Buffer.from(crypto.hkdfSync("sha256", encryptionKey, "", `stallioncrestcu/${field}/${use}/v1`, derivedKeyBytes));
  }
}

export const identityVault = new IdentityVault();
