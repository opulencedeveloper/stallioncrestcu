import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import { GET as demoInbox } from "@/app/api/v1/demo-inbox/route";
import { call, CookieJar } from "./http";

let counter = 0;

// A complete, valid (fake) application. Emails use example.com (reserved
// for documentation, RFC 2606).
export function application(overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    firstName: "Avery",
    lastName: "Sample",
    email: `member${counter}.${Date.now()}@example.com`,
    password: "correct horse battery staple",
    dateOfBirth: "1990-04-12",
    address: { line1: "100 Example Street", city: "Springfield", state: "IL", zip: "62701" },
    phone: "212-555-0142",
    acceptTerms: true,
    ...overrides,
  };
}

// The newest 6-digit code in this browser's demo inbox.
export async function latestCode(jar: CookieJar, ip?: string) {
  const { body } = await call(demoInbox, "/api/v1/demo-inbox", { jar, ip });
  const messages = (body.data as { messages: { text: string }[] }).messages;
  const match = messages.map((m) => /code is (\d{6})/.exec(m.text)).find(Boolean);
  if (!match) throw new Error("No code in the demo inbox");
  return match[1];
}

// Signs a new member up and verifies them; the jar ends up signed in.
export async function createVerifiedMember(jar = new CookieJar(), overrides: Record<string, unknown> = {}, ip?: string) {
  const input = application(overrides);
  const signed = await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar, ip });
  if (signed.status !== 201) throw new Error(`sign-up failed: ${signed.status} ${signed.body?.description}`);
  const code = await latestCode(jar, ip);
  const verified = await call(verifyEmail, "/api/v1/auth/verify-email", { method: "POST", body: { email: input.email, code }, jar, ip });
  if (verified.status !== 200) throw new Error(`verify failed: ${verified.status} ${verified.body?.description}`);
  return { jar, input };
}
