import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import EmailOutbox from "@/lib/server/email/entity";
import { call, CookieJar } from "./http";
import { nextSsn } from "./ssn";

let counter = 0;

// A complete, valid application with an identity number of its own (D93). Emails use example.com (reserved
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
    ssn: nextSsn(),
    citizenship: "us_citizen",
    employmentStatus: "employed",
    occupation: "Librarian",
    eligibility: "community",
    acceptTerms: true,
    acceptElectronicDocuments: true,
    ...overrides,
  };
}

// The newest 6-digit code emailed to this address, from email_outbox: only
// the test and walkthrough databases keep the text (D48).
export async function latestCode(email: string) {
  const messages = await EmailOutbox.find({ recipient: email }).sort({ createdAt: -1, _id: -1 }).lean();
  const match = messages.map((m) => /code is (\d{6})/.exec(m.text ?? "")).find(Boolean);
  if (!match) throw new Error("No code was emailed to this address");
  return match[1];
}

// Signs a new member up and verifies them; the jar ends up signed in.
export async function createVerifiedMember(jar = new CookieJar(), overrides: Record<string, unknown> = {}, ip?: string) {
  const input = application(overrides);
  const signed = await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input, jar, ip });
  if (signed.status !== 201) throw new Error(`sign-up failed: ${signed.status} ${signed.body?.description}`);
  const code = await latestCode(input.email);
  const verified = await call(verifyEmail, "/api/v1/auth/verify-email", { method: "POST", body: { email: input.email, code }, jar, ip });
  if (verified.status !== 200) throw new Error(`verify failed: ${verified.status} ${verified.body?.description}`);
  return { jar, input };
}

// Every email to this address, oldest first, as it is kept in the test
// database (D48).
export const emailsTo = (email: string) => EmailOutbox.find({ recipient: email }).sort({ createdAt: 1, _id: 1 }).lean();
