import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailTemplate } from "@/lib/server/demo-inbox/enum";
import { NotificationKind } from "@/lib/server/notification/enum";
import { POST as confirm } from "@/app/api/v1/mfa/confirm/route";
import { POST as disable } from "@/app/api/v1/mfa/disable/route";
import { POST as replaceCodes } from "@/app/api/v1/mfa/recovery-codes/route";
import { GET as status } from "@/app/api/v1/mfa/route";
import { POST as setup } from "@/app/api/v1/mfa/setup/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/demo-inbox/entity";
import Member from "@/lib/server/member/entity";
import Notification from "@/lib/server/notification/entity";
import { secretBox } from "@/lib/server/utils/secret-box";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createMfaMember, enterCode, forgetLastCode, post, signInWith, totpCode, WRONG_PASSWORD, wrongCode } from "../../support/security";

const start = (jar: CookieJar, password: string) => call(setup, "/api/v1/mfa/setup", post({ password }, jar));
const confirmWith = (jar: CookieJar, code: string) => call(confirm, "/api/v1/mfa/confirm", post({ code }, jar));
const statusOf = async (jar: CookieJar) => (await call(status, "/api/v1/mfa", { jar })).body.data as { enabled: boolean; recoveryCodesLeft: number };
const disableWith = (jar: CookieJar, password: string, code: string) => call(disable, "/api/v1/mfa/disable", post({ password, code }, jar));
const replaceWith = (jar: CookieJar, password: string, code: string) => call(replaceCodes, "/api/v1/mfa/recovery-codes", post({ password, code }, jar));

describe("turning two-factor on (MEM-004)", () => {
  afterEach(() => void vi.useRealTimers());

  it("password, then key and QR code, then a valid code: on, with 10 recovery codes shown once", async () => {
    const { jar, input } = await createVerifiedMember();
    expect(await statusOf(jar)).toMatchObject({ enabled: false, recoveryCodesLeft: 0 });
    const started = await start(jar, input.password);
    const data = started.body.data as { key: string; qrCodeDataUrl: string; expiresInSeconds: number };
    expect(data.key).toMatch(/^[A-Z2-7]{32}$/);
    // Made here, as an image the CSP already allows; no outside address.
    expect(data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(started.res.headers.get("cache-control")).toBe("no-store");
    // Nothing changed yet.
    expect((await statusOf(jar)).enabled).toBe(false);
    expect((await signInWith(input.email, input.password)).body.message).toBe("success");

    const { status: code, body } = await confirmWith(jar, totpCode(data.key));
    const { recoveryCodes } = body.data as { recoveryCodes: string[] };
    expect(code).toBe(200);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const recoveryCode of recoveryCodes) expect(recoveryCode).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    expect(await statusOf(jar)).toMatchObject({ enabled: true, recoveryCodesLeft: 10 });
    expect((await signInWith(input.email, input.password)).body.message).toBe("mfa_required");
    expect(await Notification.countDocuments({ kind: NotificationKind.MfaEnabled })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.MfaEnabled })).toBe(1);
  });

  it("asks for the password again; a wrong one starts nothing and counts toward the lock", async () => {
    const { jar, input } = await createVerifiedMember();
    for (let i = 0; i < config.lockout.maxFailures; i++) expect((await start(jar, WRONG_PASSWORD)).status).toBe(400);
    expect((await start(jar, input.password)).status).toBe(400);
    expect((await signInWith(input.email, input.password)).status).toBe(401);
    // The member stays signed in where they are.
    expect((await call(me, "/api/v1/members/me", { jar })).status).toBe(200);
    expect((await Member.findOne().select("+mfa"))!.mfa.setup).toBeNull();
  });

  it("a wrong code leaves it off; the setup can still be finished", async () => {
    const { jar, input } = await createVerifiedMember();
    const { key } = (await start(jar, input.password)).body.data as { key: string };
    expect((await confirmWith(jar, wrongCode(key))).status).toBe(400);
    expect((await statusOf(jar)).enabled).toBe(false);
    expect((await confirmWith(jar, totpCode(key))).status).toBe(200);
  });

  it("an unconfirmed setup expires and changes nothing", async () => {
    const { jar, input } = await createVerifiedMember();
    const { key } = (await start(jar, input.password)).body.data as { key: string };
    await Member.collection.updateOne({ email: input.email }, { $set: { "mfa.setup.expiresAt": new Date(Date.now() - 1000) } });
    expect((await confirmWith(jar, totpCode(key))).status).toBe(400);
    expect((await signInWith(input.email, input.password)).body.message).toBe("success");
  });

  it("starting again replaces the key; with no setup there is nothing to confirm", async () => {
    const { jar, input } = await createVerifiedMember();
    expect((await confirmWith(jar, "123456")).status).toBe(400);
    const first = (await start(jar, input.password)).body.data as { key: string };
    const second = (await start(jar, input.password)).body.data as { key: string };
    expect((await confirmWith(jar, totpCode(first.key))).status).toBe(400);
    expect((await confirmWith(jar, totpCode(second.key))).status).toBe(200);
  });

  it("can't be started while it is on (the key in use is never replaced or shown)", async () => {
    const { jar, input, key } = await createMfaMember();
    const again = await start(jar, input.password);
    expect([again.status, again.body.data]).toEqual([409, null]);
    const signedOut = new CookieJar();
    await signInWith(input.email, input.password, signedOut);
    expect((await enterCode(totpCode(key), signedOut)).status).toBe(200);
  });

  it("the confirming code can't be used again to sign in", async () => {
    const { jar, input } = await createVerifiedMember();
    const { key } = (await start(jar, input.password)).body.data as { key: string };
    const code = totpCode(key);
    await confirmWith(jar, code);
    const other = new CookieJar();
    await signInWith(input.email, input.password, other);
    expect((await enterCode(code, other)).status).toBe(400);
  });
});

describe("what is stored (SEC-011)", () => {
  it("the TOTP secret in the database is sealed, not readable", async () => {
    const { input, key, recoveryCodes } = await createMfaMember();
    const raw = await Member.collection.findOne({ email: input.email });
    const { secretSealed, recoveryCodeHashes } = raw!.mfa as { secretSealed: string; recoveryCodeHashes: string[] };
    expect(secretSealed).toMatch(/^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    expect(secretSealed).not.toContain(key);
    expect(Buffer.from(secretSealed.split(".")[3], "base64").toString("latin1")).not.toContain(key);
    expect(secretBox.open(secretSealed)).toBe(key);
    expect(recoveryCodeHashes).toHaveLength(10);
    for (const hash of recoveryCodeHashes) expect(hash).toMatch(/^\$argon2id\$/);
    const everything = JSON.stringify(raw);
    for (const code of recoveryCodes) expect(everything).not.toContain(code);
    expect(everything).not.toContain(key);
  });

  it("the unconfirmed secret is sealed too, and a changed seal opens nothing", async () => {
    const { jar, input } = await createVerifiedMember();
    const { key } = (await start(jar, input.password)).body.data as { key: string };
    const raw = await Member.collection.findOne({ email: input.email });
    const sealed = raw!.mfa.setup.secretSealed as string;
    expect(JSON.stringify(raw)).not.toContain(key);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("0".repeat(32)).toString("base64");
    expect(secretBox.open(parts.join("."))).toBeNull();
  });

  it("no key, code or recovery code is ever logged, audited, emailed or returned again", async () => {
    const lines: string[] = [];
    const spies = (["info", "warn", "error", "debug", "log"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" "))),
    );
    const { jar, input, key, recoveryCodes } = await createMfaMember();
    const signedIn = new CookieJar();
    await signInWith(input.email, input.password, signedIn);
    const code = totpCode(key);
    await enterCode(code, signedIn);
    await signInWith(input.email, input.password, signedIn);
    await enterCode(recoveryCodes[0], signedIn);
    spies.forEach((spy) => spy.mockRestore());

    const answers = [await call(status, "/api/v1/mfa", { jar }), await call(me, "/api/v1/members/me", { jar })];
    const places = {
      logs: lines.join("\n"),
      audit: JSON.stringify(await AuditLog.find().lean()),
      alerts: JSON.stringify(await Notification.find().lean()),
      emails: JSON.stringify(await EmailOutbox.find({ template: EmailTemplate.SecurityAlert }).lean()),
      answers: JSON.stringify(answers.map((answer) => answer.body)),
      model: JSON.stringify(await Member.findOne({ email: input.email }).select("+mfa +passwordHash")),
    };
    expect(lines.length).toBeGreaterThan(0);
    for (const [place, text] of Object.entries(places)) {
      for (const secret of [key, ...recoveryCodes]) expect(text.includes(secret), place).toBe(false);
      expect(new RegExp(`"${code}"`).test(text), place).toBe(false);
      expect(text.includes("argon2id"), place).toBe(false);
    }
  });
});

describe("turning it off and replacing recovery codes", () => {
  it("needs the password and a current code", async () => {
    const { jar, input, key } = await createMfaMember();
    for (const [password, code] of [[WRONG_PASSWORD, totpCode(key)], [input.password, wrongCode(key)]]) {
      const refused = await disableWith(jar, password, code);
      expect([refused.status, refused.body.description]).toEqual([400, expect.stringMatching(/^That didn't match\./)]);
    }
    expect((await statusOf(jar)).enabled).toBe(true);
    // The wrong password above didn't use the code up.
    expect((await disableWith(jar, input.password, totpCode(key))).status).toBe(200);
    expect(await statusOf(jar)).toMatchObject({ enabled: false, recoveryCodesLeft: 0 });
    expect((await signInWith(input.email, input.password)).body.message).toBe("success");
    const raw = await Member.collection.findOne({ email: input.email });
    expect(raw!.mfa).toMatchObject({ enabled: false, secretSealed: null, recoveryCodeHashes: [] });
    expect(await Notification.countDocuments({ kind: NotificationKind.MfaDisabled })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.MfaDisabled })).toBe(1);
  });

  it("a recovery code works in place of a code", async () => {
    const { jar, input, recoveryCodes } = await createMfaMember();
    expect((await disableWith(jar, input.password, recoveryCodes[9])).status).toBe(200);
  });

  it("new recovery codes make the old ones useless", async () => {
    const { jar, input, key, recoveryCodes } = await createMfaMember();
    expect((await replaceWith(jar, WRONG_PASSWORD, totpCode(key))).status).toBe(400);
    const { body } = await replaceWith(jar, input.password, totpCode(key));
    const fresh = (body.data as { recoveryCodes: string[] }).recoveryCodes;
    expect(fresh).toHaveLength(10);
    expect(fresh.filter((code) => recoveryCodes.includes(code))).toEqual([]);

    const other = new CookieJar();
    await signInWith(input.email, input.password, other);
    expect((await enterCode(recoveryCodes[0], other)).status).toBe(400);
    expect((await enterCode(fresh[0], other)).status).toBe(200);
    expect(await Notification.countDocuments({ kind: NotificationKind.RecoveryCodesReplaced })).toBe(1);
    expect(await AuditLog.countDocuments({ action: AuditAction.RecoveryCodesReplaced })).toBe(1);
  });

  it("is refused when it isn't on", async () => {
    const { jar, input } = await createVerifiedMember();
    expect((await disableWith(jar, input.password, "123456")).status).toBe(400);
    expect((await replaceWith(jar, input.password, "123456")).status).toBe(400);
  });

  it("only ever changes the member who asks", async () => {
    const a = await createMfaMember();
    const b = await createMfaMember();
    expect((await disableWith(a.jar, a.input.password, totpCode(b.key))).status).toBe(400);
    await forgetLastCode();
    expect((await disableWith(a.jar, a.input.password, totpCode(a.key))).status).toBe(200);
    expect((await statusOf(b.jar)).enabled).toBe(true);
  });
});
