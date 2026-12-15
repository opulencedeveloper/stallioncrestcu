import { Secret, TOTP } from "otpauth";
import { EmailTemplate } from "@/lib/server/demo-inbox/enum";
import { POST as mfaSignIn } from "@/app/api/v1/auth/mfa/route";
import { POST as forgotPassword } from "@/app/api/v1/auth/forgot-password/route";
import { POST as resetPassword } from "@/app/api/v1/auth/reset-password/route";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import { POST as confirmSetup } from "@/app/api/v1/mfa/confirm/route";
import { POST as startSetup } from "@/app/api/v1/mfa/setup/route";
import { POST as staffMfa } from "@/app/api/v1/staff/auth/mfa/route";
import { POST as staffSetupConfirm } from "@/app/api/v1/staff/auth/mfa-setup/confirm/route";
import { POST as staffSetupStart } from "@/app/api/v1/staff/auth/mfa-setup/route";
import { POST as staffSignIn } from "@/app/api/v1/staff/auth/sign-in/route";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/demo-inbox/entity";
import Member from "@/lib/server/member/entity";
import RateLimit from "@/lib/server/rate-limit/entity";
import Staff from "@/lib/server/staff/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { staffService } from "@/lib/server/staff/service";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { password as passwords } from "@/lib/server/utils/password";
import { call, CookieJar } from "./http";
import { createVerifiedMember } from "./members";

export const NEW_PASSWORD = "amber glacier compass 77";
export const WRONG_PASSWORD = "not the password at all";

// The code an authenticator app would show for this key, `steps` × 30 s
// from now.
export function totpCode(key: string, steps = 0) {
  return new TOTP({ algorithm: "SHA1", digits: 6, period: 30, secret: Secret.fromBase32(key) }).generate({
    timestamp: Date.now() + steps * 30_000,
  });
}

// A 6-digit code that fits none of the steps around now.
export function wrongCode(key: string) {
  const near = [-2, -1, 0, 1, 2].map((steps) => totpCode(key, steps));
  for (let n = 0; ; n++) {
    const code = String(n).padStart(6, "0");
    if (!near.includes(code)) return code;
  }
}

// As if the last code had been used long ago, instead of waiting 30 s.
export async function forgetLastCode() {
  await Member.collection.updateMany({ "mfa.enabled": true }, { $set: { "mfa.lastUsedStep": 0 } });
  await Staff.collection.updateMany({ "mfa.enabled": true }, { $set: { "mfa.lastUsedStep": 0 } });
}

export const post = (body: unknown, jar?: CookieJar, ip?: string) => ({ method: "POST", body, jar, ip });

export const signInWith = (email: string, password: string, jar = new CookieJar(), ip?: string) =>
  call(signIn, "/api/v1/auth/sign-in", post({ email, password }, jar, ip));

export const enterCode = (code: string, jar: CookieJar, redirectTo?: string) =>
  call(mfaSignIn, "/api/v1/auth/mfa", post({ code, ...(redirectTo && { redirectTo }) }, jar));

// A verified member with two-factor on, turned on through the API.
export async function createMfaMember() {
  const member = await createVerifiedMember();
  const started = await call(startSetup, "/api/v1/mfa/setup", post({ password: member.input.password }, member.jar));
  const { key } = started.body.data as { key: string };
  const confirmed = await call(confirmSetup, "/api/v1/mfa/confirm", post({ code: totpCode(key) }, member.jar));
  if (confirmed.status !== 200) throw new Error(`two-factor setup failed: ${confirmed.body.description}`);
  await forgetLastCode();
  return { ...member, key, recoveryCodes: (confirmed.body.data as { recoveryCodes: string[] }).recoveryCodes };
}

export const requestReset = (email: string, jar = new CookieJar()) =>
  call(forgotPassword, "/api/v1/auth/forgot-password", post({ email }, jar));

export const resetWith = (email: string, code: string, jar = new CookieJar(), password = NEW_PASSWORD) =>
  call(resetPassword, "/api/v1/auth/reset-password", post({ email, code, password }, jar));

// Straight from the email log, as no browser may be allowed to show it.
export async function resetCodeFromLog(email: string) {
  const message = await EmailOutbox.findOne({ to: email, template: EmailTemplate.PasswordResetCode }).sort({ createdAt: -1 }).lean();
  return /code is (\d{6})/.exec(message?.text ?? "")?.[1] ?? null;
}

let staffCounter = 0;
export const STAFF_PASSWORD = "copper meadow signal 19";

export async function createStaff(role = StaffRole.Teller) {
  const email = `staff${++staffCounter}.${Date.now()}@example.com`;
  const staff = await staffService.create({ email, name: "Casey Placeholder", role, passwordHash: await passwords.hash(STAFF_PASSWORD) });
  return { id: staff.id as string, email, role };
}

export const staffSignInWith = (email: string, password = STAFF_PASSWORD, jar = new CookieJar()) =>
  call(staffSignIn, "/api/v1/staff/auth/sign-in", post({ email, password }, jar));

export const staffEnterCode = (code: string, jar: CookieJar) => call(staffMfa, "/api/v1/staff/auth/mfa", post({ code }, jar));

// Signed in for the first time, two-factor set up on the way.
export async function createSignedInStaff(role = StaffRole.Teller, jar = new CookieJar()) {
  const staff = await createStaff(role);
  await staffSignInWith(staff.email, STAFF_PASSWORD, jar);
  const started = await call(staffSetupStart, "/api/v1/staff/auth/mfa-setup", { method: "POST", jar });
  const { key } = started.body.data as { key: string };
  const confirmed = await call(staffSetupConfirm, "/api/v1/staff/auth/mfa-setup/confirm", post({ code: totpCode(key) }, jar));
  if (confirmed.status !== 200) throw new Error(`staff setup failed: ${confirmed.body.description}`);
  await forgetLastCode();
  return { ...staff, jar, key, recoveryCodes: (confirmed.body.data as { recoveryCodes: string[] }).recoveryCodes };
}

// As if this client had already used up its window.
export async function exhaust(bucket: RateLimitBucket, ip: string) {
  await RateLimit.collection.insertOne({
    key: `${bucket}:${ip}`,
    count: config.security.rateLimits[bucket].limit,
    resetAt: new Date(Date.now() + 60_000),
  });
}
