import crypto from "node:crypto";

// A random code from an alphabet, for references and public ids. Unbiased
// (crypto.randomInt), and not a secret.
export function randomCode(alphabet: string, length: number) {
  return Array.from({ length }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
}
