import { expect } from "vitest";
import { POST as forgotPassword } from "@/app/api/v1/auth/forgot-password/route";
import { POST as mfaSignIn } from "@/app/api/v1/auth/mfa/route";
import { POST as refresh } from "@/app/api/v1/auth/refresh/route";
import { POST as resendCode } from "@/app/api/v1/auth/resend-code/route";
import { POST as resetPassword } from "@/app/api/v1/auth/reset-password/route";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import { POST as signOut } from "@/app/api/v1/auth/sign-out/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import { GET as readDetails, POST as addDetails } from "@/app/api/v1/members/me/details/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import { POST as mfaConfirm } from "@/app/api/v1/mfa/confirm/route";
import { POST as mfaDisable } from "@/app/api/v1/mfa/disable/route";
import { POST as mfaCodes } from "@/app/api/v1/mfa/recovery-codes/route";
import { GET as mfaStatus } from "@/app/api/v1/mfa/route";
import { POST as mfaSetup } from "@/app/api/v1/mfa/setup/route";
import { DELETE as endSession } from "@/app/api/v1/sessions/[id]/route";
import { POST as revokeOthers } from "@/app/api/v1/sessions/revoke-others/route";
import { GET as sessions } from "@/app/api/v1/sessions/route";
import config from "@/lib/server/config";
import Member from "@/lib/server/member/entity";
import { memberService } from "@/lib/server/member/service";
import { AuditAction, AuditActorType } from "@/lib/server/audit/enum";
import Session from "@/lib/server/session/entity";
import { ANONYMOUS, memberActor, type Probe } from "../../../support/audit-coverage";
import { call, CookieJar } from "../../../support/http";
import { application, createVerifiedMember, latestCode } from "../../../support/members";
import { failingSsn, nextSsn } from "../../../support/ssn";
import { createMfaMember, forgetLastCode, NEW_PASSWORD, resetCodeFromLog, totpCode, WRONG_PASSWORD, wrongCode } from "../../../support/security";

export type Case = (probe: Probe) => Promise<void>;

const SYSTEM = { type: AuditActorType.System, id: null };
const idOf = async (email: string) => (await memberService.findByEmail(email))!.id as string;
const post = (body: unknown, jar: CookieJar, headers: Record<string, string>) => ({ method: "POST", body, jar, headers });

export const authCases: Record<string, Case> = {
  "POST /api/v1/auth/sign-up": async (probe) => {
    const input = application();
    const first = await call(signUp, "/api/v1/auth/sign-up", post(input, new CookieJar(), probe.as(ANONYMOUS, { session: false })));
    expect(first.status).toBe(201);
    // The same address again before it is verified: a new code.
    expect((await call(signUp, "/api/v1/auth/sign-up", post(input, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(201);
    // Started again once a code may be sent again.
    await Member.collection.updateOne({ email: input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 3600_000) } });
    expect((await call(signUp, "/api/v1/auth/sign-up", post(input, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(201);
    // An address that already has a membership: a notice, the same answer.
    const { input: existing } = await createVerifiedMember();
    const notice = await call(signUp, "/api/v1/auth/sign-up", post({ ...application(), email: existing.email }, new CookieJar(), probe.as(ANONYMOUS, { session: false })));
    expect(notice.status).toBe(201);
  },

  "POST /api/v1/auth/verify-email": async (probe) => {
    const input = application();
    await call(signUp, "/api/v1/auth/sign-up", post(input, new CookieJar(), {}));
    const jar = new CookieJar();
    const code = await latestCode(input.email);
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await call(verifyEmail, "/api/v1/auth/verify-email", post({ email: input.email, code: wrong }, jar, probe.as(ANONYMOUS, { session: false })))).status).toBe(400);
    const id = await idOf(input.email);
    // The code is checked before anyone is signed in; the accounts, their
    // opening deposits and the card are the system's (D34, D56).
    const by = { [AuditAction.VerifyEmailSuccess]: ANONYMOUS, [AuditAction.AccountsOpened]: SYSTEM, [AuditAction.JournalPosted]: SYSTEM, [AuditAction.CardIssued]: SYSTEM };
    const ok = await call(verifyEmail, "/api/v1/auth/verify-email", post({ email: input.email, code }, jar, probe.as(memberActor(id), { by })));
    expect(ok.status).toBe(200);
    // The identity check fails: declined, nobody is signed in (D96).
    const failing = application({ ssn: failingSsn() });
    await call(signUp, "/api/v1/auth/sign-up", post(failing, new CookieJar(), {}));
    const declined = await call(verifyEmail, "/api/v1/auth/verify-email", post({ email: failing.email, code: await latestCode(failing.email) }, new CookieJar(), probe.as(ANONYMOUS, { session: false })));
    expect(declined.status).toBe(422);
  },

  "POST /api/v1/auth/resend-code": async (probe) => {
    const input = application();
    await call(signUp, "/api/v1/auth/sign-up", post(input, new CookieJar(), {}));
    await Member.collection.updateOne({ email: input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 3600_000) } });
    const answer = await call(resendCode, "/api/v1/auth/resend-code", post({ email: input.email }, new CookieJar(), probe.as(ANONYMOUS, { session: false })));
    expect(answer.status).toBe(200);
    expect((await call(resendCode, "/api/v1/auth/resend-code", post({ email: "not an email" }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(400);
  },

  "POST /api/v1/auth/sign-in": async (probe) => {
    const { input } = await createVerifiedMember();
    const id = await idOf(input.email);
    // A new browser: signed in, and the new-device alert.
    const jar = new CookieJar();
    expect((await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: input.password }, jar, probe.as(memberActor(id))))).status).toBe(200);
    // Before the password is known to be right, nobody is signed in.
    expect((await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: WRONG_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(401);
    // The try that locks (D27).
    for (let i = 2; i < config.lockout.maxFailures; i++) await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: WRONG_PASSWORD }, new CookieJar(), {}));
    expect((await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: WRONG_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(401);
    // A member from before Phase 2 signing in: accounts, opening deposits,
    // the card (D34, D56) and the public id (D68).
    const old = application();
    await call(signUp, "/api/v1/auth/sign-up", post(old, new CookieJar(), {}));
    await Member.collection.updateOne({ email: old.email }, { $set: { status: "active", emailVerifiedAt: new Date() }, $unset: { publicId: "" } });
    const oldId = await idOf(old.email);
    const by = { [AuditAction.AccountsOpened]: SYSTEM, [AuditAction.JournalPosted]: SYSTEM, [AuditAction.CardIssued]: SYSTEM };
    expect((await call(signIn, "/api/v1/auth/sign-in", post({ email: old.email, password: old.password }, new CookieJar(), probe.as(memberActor(oldId), { by })))).status).toBe(200);
    // Not verified yet.
    const pending = application();
    await call(signUp, "/api/v1/auth/sign-up", post(pending, new CookieJar(), {}));
    const unverified = await call(signIn, "/api/v1/auth/sign-in", post({ email: pending.email, password: pending.password }, new CookieJar(), probe.as(ANONYMOUS, { session: false })));
    expect(unverified.status).toBe(200);
    // Two-factor on: the code step comes next.
    const mfa = await createMfaMember();
    const step = await call(signIn, "/api/v1/auth/sign-in", post({ email: mfa.input.email, password: mfa.input.password }, new CookieJar(), probe.as(ANONYMOUS, { session: false })));
    expect(step.body.message).toBe("mfa_required");
  },

  "POST /api/v1/auth/mfa": async (probe) => {
    const mfa = await createMfaMember();
    const id = await idOf(mfa.input.email);
    const jar = new CookieJar();
    await call(signIn, "/api/v1/auth/sign-in", post({ email: mfa.input.email, password: mfa.input.password }, jar, {}));
    expect((await call(mfaSignIn, "/api/v1/auth/mfa", post({ code: wrongCode(mfa.key) }, jar, probe.as(ANONYMOUS, { session: false })))).status).toBe(400);
    expect((await call(mfaSignIn, "/api/v1/auth/mfa", post({ code: totpCode(mfa.key) }, jar, probe.as(memberActor(id))))).status).toBe(200);
    // A recovery code instead.
    const other = new CookieJar();
    await forgetLastCode();
    await call(signIn, "/api/v1/auth/sign-in", post({ email: mfa.input.email, password: mfa.input.password }, other, {}));
    // The recovery code is used before the session exists.
    expect((await call(mfaSignIn, "/api/v1/auth/mfa", post({ code: mfa.recoveryCodes[0] }, other, probe.as(memberActor(id), { by: { [AuditAction.RecoveryCodeUsed]: ANONYMOUS } })))).status).toBe(200);
  },

  "POST /api/v1/auth/refresh": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    const id = await idOf(input.email);
    const before = jar.get("sc_rt")!;
    expect((await call(refresh, "/api/v1/auth/refresh", post({}, jar, probe.as(memberActor(id))))).status).toBe(200);
    // A token nobody issued.
    const unknown = new CookieJar();
    unknown.set("sc_rt", "b".repeat(43));
    expect((await call(refresh, "/api/v1/auth/refresh", post({}, unknown, probe.as(ANONYMOUS, { session: false })))).status).toBe(401);
    // The rotated token used again after the grace: the whole family ends.
    const stolen = new CookieJar();
    stolen.set("sc_rt", before);
    await Session.collection.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });
    expect((await call(refresh, "/api/v1/auth/refresh", post({}, stolen, probe.as(memberActor(id))))).status).toBe(401);
    // Past its idle time.
    const idle = await createVerifiedMember();
    await Session.collection.updateMany({ subjectId: (await memberService.findByEmail(idle.input.email))!._id }, { $set: { lastUsedAt: new Date(Date.now() - 24 * 3600_000) } });
    expect((await call(refresh, "/api/v1/auth/refresh", post({}, idle.jar, probe.as(memberActor(await idOf(idle.input.email)))))).status).toBe(401);
  },

  "POST /api/v1/auth/sign-out": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    expect((await call(signOut, "/api/v1/auth/sign-out", post({}, jar, probe.as(memberActor(await idOf(input.email)))))).status).toBe(200);
  },

  "POST /api/v1/auth/forgot-password": async (probe) => {
    const { input } = await createVerifiedMember();
    expect((await call(forgotPassword, "/api/v1/auth/forgot-password", post({ email: input.email }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(200);
    expect((await call(forgotPassword, "/api/v1/auth/forgot-password", post({ email: "not an email" }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(400);
  },

  "POST /api/v1/auth/reset-password": async (probe) => {
    const { input } = await createVerifiedMember();
    const id = await idOf(input.email);
    await call(forgotPassword, "/api/v1/auth/forgot-password", post({ email: input.email }, new CookieJar(), {}));
    const code = (await resetCodeFromLog(input.email))!;
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await call(resetPassword, "/api/v1/auth/reset-password", post({ email: input.email, code: wrong, password: NEW_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(400);
    expect((await call(resetPassword, "/api/v1/auth/reset-password", post({ email: input.email, code, password: NEW_PASSWORD }, new CookieJar(), probe.as(ANONYMOUS, { session: false })))).status).toBe(200);
    void id;
  },

  "GET /api/v1/members/me": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    expect((await call(me, "/api/v1/members/me", { jar, headers: probe.as(memberActor(await idOf(input.email))) })).status).toBe(200);
  },

  "GET /api/v1/members/me/details": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    expect((await call(readDetails, "/api/v1/members/me/details", { jar, headers: probe.as(memberActor(await idOf(input.email))) })).status).toBe(200);
  },

  "POST /api/v1/members/me/details": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    const id = await idOf(input.email);
    await Member.collection.updateOne({ email: input.email }, { $unset: { ssn: 1, citizenship: 1, employmentStatus: 1, occupation: 1, eligibility: 1 } });
    const body = (ssn: string) => ({ ssn, citizenship: "us_citizen", employmentStatus: "retired", eligibility: "family", acceptTerms: true, acceptElectronicDocuments: true });
    expect((await call(addDetails, "/api/v1/members/me/details", post(body(failingSsn()), jar, probe.as(memberActor(id))))).status).toBe(422);
    expect((await call(addDetails, "/api/v1/members/me/details", post(body(nextSsn()), jar, probe.as(memberActor(id))))).status).toBe(201);
  },

  "GET /api/v1/mfa": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    expect((await call(mfaStatus, "/api/v1/mfa", { jar, headers: probe.as(memberActor(await idOf(input.email))) })).status).toBe(200);
  },

  "POST /api/v1/mfa/setup": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    const id = await idOf(input.email);
    expect((await call(mfaSetup, "/api/v1/mfa/setup", post({ password: WRONG_PASSWORD }, jar, probe.as(memberActor(id))))).status).toBe(400);
    expect((await call(mfaSetup, "/api/v1/mfa/setup", post({ password: input.password }, jar, probe.as(memberActor(id))))).status).toBe(200);
  },

  "POST /api/v1/mfa/confirm": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    const id = await idOf(input.email);
    const started = await call(mfaSetup, "/api/v1/mfa/setup", post({ password: input.password }, jar, {}));
    const { key } = started.body.data as { key: string };
    expect((await call(mfaConfirm, "/api/v1/mfa/confirm", post({ code: wrongCode(key) }, jar, probe.as(memberActor(id))))).status).toBe(400);
    expect((await call(mfaConfirm, "/api/v1/mfa/confirm", post({ code: totpCode(key) }, jar, probe.as(memberActor(id))))).status).toBe(200);
  },

  "POST /api/v1/mfa/disable": async (probe) => {
    const mfa = await createMfaMember();
    const id = await idOf(mfa.input.email);
    expect((await call(mfaDisable, "/api/v1/mfa/disable", post({ password: WRONG_PASSWORD, code: totpCode(mfa.key) }, mfa.jar, probe.as(memberActor(id))))).status).toBe(400);
    await forgetLastCode();
    expect((await call(mfaDisable, "/api/v1/mfa/disable", post({ password: mfa.input.password, code: totpCode(mfa.key) }, mfa.jar, probe.as(memberActor(id))))).status).toBe(200);
  },

  "POST /api/v1/mfa/recovery-codes": async (probe) => {
    const mfa = await createMfaMember();
    const id = await idOf(mfa.input.email);
    expect((await call(mfaCodes, "/api/v1/mfa/recovery-codes", post({ password: mfa.input.password, code: wrongCode(mfa.key) }, mfa.jar, probe.as(memberActor(id))))).status).toBe(400);
    await forgetLastCode();
    expect((await call(mfaCodes, "/api/v1/mfa/recovery-codes", post({ password: mfa.input.password, code: totpCode(mfa.key) }, mfa.jar, probe.as(memberActor(id))))).status).toBe(200);
  },

  "GET /api/v1/sessions": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    expect((await call(sessions, "/api/v1/sessions", { jar, headers: probe.as(memberActor(await idOf(input.email))) })).status).toBe(200);
  },

  "DELETE /api/v1/sessions/[id]": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    const id = await idOf(input.email);
    const second = new CookieJar();
    await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: input.password }, second, {}));
    const list = (await call(sessions, "/api/v1/sessions", { jar })).body.data as { sessions: { id: string; current: boolean }[] };
    const other = list.sessions.find((session) => !session.current)!;
    expect((await call(endSession, `/api/v1/sessions/${other.id}`, { method: "DELETE", jar, params: { id: other.id }, headers: probe.as(memberActor(id)) })).status).toBe(200);
    expect((await call(endSession, `/api/v1/sessions/${other.id}`, { method: "DELETE", jar, params: { id: other.id }, headers: probe.as(memberActor(id)) })).status).toBeGreaterThanOrEqual(400);
  },

  "POST /api/v1/sessions/revoke-others": async (probe) => {
    const { jar, input } = await createVerifiedMember();
    await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: input.password }, new CookieJar(), {}));
    expect((await call(revokeOthers, "/api/v1/sessions/revoke-others", post({}, jar, probe.as(memberActor(await idOf(input.email)))))).status).toBe(200);
  },
};
