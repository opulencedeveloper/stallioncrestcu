import { describe, expect, it } from "vitest";
import { POST as disable } from "@/app/api/v1/mfa/disable/route";
import { POST as replaceCodes } from "@/app/api/v1/mfa/recovery-codes/route";
import { POST as revokeOthers } from "@/app/api/v1/sessions/revoke-others/route";
import { POST as staffSignOut } from "@/app/api/v1/staff/auth/sign-out/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction as A } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import config from "@/lib/server/config";
import { call, CookieJar } from "../../support/http";
import {
  createMfaMember, createSignedInStaff, enterCode, forgetLastCode, NEW_PASSWORD, post, requestReset, resetCodeFromLog, resetWith,
  signInWith, STAFF_PASSWORD, staffEnterCode, staffSignInWith, totpCode, WRONG_PASSWORD, wrongCode,
} from "../../support/security";

// One long story through every security event of Phase 1B, then what the
// audit log says about it.
describe("audit trail of sign-in security (AUD-001)", () => {
  it("records every event with who, what, when and where, no secrets, and an intact hash chain", async () => {
    const { jar, input, key, recoveryCodes } = await createMfaMember();
    const other = new CookieJar();
    await signInWith(input.email, input.password, other);
    await enterCode(wrongCode(key), other);
    await enterCode(recoveryCodes[0], other);
    await call(revokeOthers, "/api/v1/sessions/revoke-others", { method: "POST", jar });
    const replaced = await call(replaceCodes, "/api/v1/mfa/recovery-codes", post({ password: input.password, code: totpCode(key) }, jar));
    await forgetLastCode();
    await call(disable, "/api/v1/mfa/disable", post({ password: input.password, code: totpCode(key) }, jar));
    for (let i = 0; i < config.lockout.maxFailures; i++) await signInWith(input.email, WRONG_PASSWORD);
    await requestReset(input.email);
    const resetCode = (await resetCodeFromLog(input.email))!;
    await resetWith(input.email, resetCode === "000000" ? "111111" : "000000");
    await resetWith(input.email, resetCode);

    const staff = await createSignedInStaff();
    await call(staffSignOut, "/api/v1/staff/auth/sign-out", { method: "POST", jar: staff.jar });
    await staffSignInWith(staff.email, WRONG_PASSWORD);
    const again = new CookieJar();
    await staffSignInWith(staff.email, STAFF_PASSWORD, again);
    await staffEnterCode(wrongCode(staff.key), again);
    await staffEnterCode(totpCode(staff.key), again);

    const records = await AuditLog.find().sort({ seq: 1 }).lean();
    const actions = (type: string) => new Set(records.filter((r) => r.target?.type === type || r.actor.type === type).map((r) => r.action));
    const member = actions("member");
    for (const action of [
      A.MfaSetupStarted, A.MfaEnabled, A.SignInMfaRequired, A.MfaFailure, A.RecoveryCodeUsed, A.SignInSuccess, A.NewDevice, A.OtherSessionsRevoked,
      A.RecoveryCodesReplaced, A.MfaDisabled, A.SignInFailure, A.SignInLocked, A.PasswordResetRequested, A.PasswordResetFailure, A.PasswordResetDone,
    ]) expect(member.has(action), `member ${action}`).toBe(true);
    const byStaff = actions("staff");
    for (const action of [A.StaffMfaSetupRequired, A.MfaSetupStarted, A.MfaEnabled, A.SignInSuccess, A.SignOut, A.SignInFailure, A.SignInMfaRequired, A.MfaFailure])
      expect(byStaff.has(action), `staff ${action}`).toBe(true);

    for (const record of records) {
      expect(record.actor.type).toBeTruthy();
      expect(record.at).toBeInstanceOf(Date);
      expect(record.requestId, record.action).toBeTruthy();
      expect(record.ip, record.action).toBeTruthy();
    }
    for (const record of records.filter((r) => r.actor.type === "staff")) expect(record.actor.role).toBe("teller");

    const text = JSON.stringify(records);
    const secrets = [
      input.email, staff.email, input.password, NEW_PASSWORD, STAFF_PASSWORD, WRONG_PASSWORD, key, staff.key, ...recoveryCodes, ...staff.recoveryCodes,
      ...(replaced.body.data as { recoveryCodes: string[] }).recoveryCodes, jar.get("sc_at"), jar.get("sc_rt"), staff.jar.get("sc_staff_at"), again.get("sc_staff_rt"),
    ].filter(Boolean) as string[];
    expect(secrets.length).toBeGreaterThan(35);
    secrets.forEach((secret, i) => expect(text.includes(secret), `secret ${i}`).toBe(false));
    expect(text).not.toContain(`"${resetCode}"`);

    expect(await auditService.verifyChain()).toBeNull();
  });
});
