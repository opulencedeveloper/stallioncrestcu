import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as refresh } from "@/app/api/v1/auth/refresh/route";
import { POST as signOut } from "@/app/api/v1/auth/sign-out/route";
import { GET as demoInbox } from "@/app/api/v1/demo-inbox/route";
import { GET as me } from "@/app/api/v1/members/me/route";
import { DELETE as revoke } from "@/app/api/v1/sessions/[id]/route";
import { POST as revokeOthers } from "@/app/api/v1/sessions/revoke-others/route";
import { GET as list } from "@/app/api/v1/sessions/route";
import config from "@/lib/server/config";
import Device from "@/lib/server/device/entity";
import { deviceService } from "@/lib/server/device/service";
import Member from "@/lib/server/member/entity";
import { memberService } from "@/lib/server/member/service";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { NEW_PASSWORD, requestReset, resetCodeFromLog, resetWith, signInWith } from "../../support/security";

// The Phase 1B hole: someone who signed in once with a stolen password was a
// known browser for good, so it could read a fresh reset code in its inbox
// and take the account back after the member had locked it out (D26).

const inboxText = async (jar: CookieJar) => JSON.stringify((await call(demoInbox, "/api/v1/demo-inbox", { jar })).body.data);
const meStatus = async (jar: CookieJar) => (await call(me, "/api/v1/members/me", { jar })).status;
const signOutOthers = (jar: CookieJar) => call(revokeOthers, "/api/v1/sessions/revoke-others", { method: "POST", jar });
const newDeviceAlerts = () => Notification.countDocuments({ kind: NotificationKind.NewDevice });
const later = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
const pastCooldown = () => later(config.passwordReset.resendCooldownSeconds * 1000 + 1000);

interface Dto { id: string; isCurrent: boolean }
const sessionsOf = async (jar: CookieJar) => ((await call(list, "/api/v1/sessions", { jar })).body.data as { sessions: Dto[] }).sessions;
const end = (jar: CookieJar, id: string) => call(revoke, `/api/v1/sessions/${id}`, { method: "DELETE", jar, params: { id } });

// A member in their own browser, and a thief who signed in once with the
// stolen password in another one.
async function stolenPassword() {
  const { jar: owner, input } = await createVerifiedMember();
  const thief = new CookieJar();
  expect((await signInWith(input.email, input.password, thief, "203.0.113.50")).body.message).toBe("success");
  expect(await newDeviceAlerts()).toBe(1);
  return { owner, thief, email: input.email, password: input.password };
}

// What the thief tries next: ask for a new code and read it in the inbox.
async function tryToTakeItBack(thief: CookieJar, email: string) {
  pastCooldown();
  await requestReset(email, thief);
  const code = await resetCodeFromLog(email);
  expect(code).toMatch(/^\d{6}$/); // one was made …
  expect(await inboxText(thief)).not.toContain(code!); // … and the thief can't see it
}

describe("a browser stops being known when the member locks it out (D26, MEM-005, MEM-006)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("the takeover after a password reset fails, step by step", async () => {
    const { owner, thief, email } = await stolenPassword();
    await requestReset(email, owner);
    expect((await resetWith(email, (await resetCodeFromLog(email))!, owner)).status).toBe(200);
    expect(await meStatus(thief)).toBe(401);
    await tryToTakeItBack(thief, email);
    expect((await signInWith(email, NEW_PASSWORD)).status).toBe(200);
  });

  it("the takeover after \"sign out other devices\" fails, step by step, and a code already in the inbox is dead", async () => {
    const { owner, thief, email, password } = await stolenPassword();
    await requestReset(email, thief);
    const waiting = (await resetCodeFromLog(email))!;
    expect(await inboxText(thief)).toContain(waiting);
    expect((await signOutOthers(owner)).status).toBe(200);
    expect(await meStatus(thief)).toBe(401);
    expect((await resetWith(email, waiting, thief)).status).toBe(400);
    await tryToTakeItBack(thief, email);
    expect((await signInWith(email, password, owner)).status).toBe(200);
    expect(await newDeviceAlerts()).toBe(1); // the member's own browser stayed known
  });

  it("a browser that already signed out is forgotten too, with no other session in the list", async () => {
    const { owner, thief, email, password } = await stolenPassword();
    expect((await call(signOut, "/api/v1/auth/sign-out", { method: "POST", jar: thief })).status).toBe(200);
    expect(await sessionsOf(owner)).toHaveLength(1);
    expect(await Device.countDocuments()).toBe(2); // signing out alone leaves it known
    const answer = await signOutOthers(owner);
    expect([answer.status, answer.body.description]).toEqual([200, "Other browsers were signed out and forgotten. The next time one signs in, it counts as new."]);
    expect(answer.body.data).toEqual({ sessionsEnded: 0 });
    expect(await Device.countDocuments()).toBe(1);
    await tryToTakeItBack(thief, email);
    await signInWith(email, password, thief);
    expect(await newDeviceAlerts()).toBe(2);
  });

  it("the browser doing the reset stays known, and an unknown one doesn't become known by it", async () => {
    const { owner, email } = await stolenPassword();
    expect(await Device.countDocuments()).toBe(2);
    await requestReset(email, owner);
    await resetWith(email, (await resetCodeFromLog(email))!, owner);
    expect(await Device.countDocuments()).toBe(1);
    await signInWith(email, NEW_PASSWORD, owner);
    expect(await newDeviceAlerts()).toBe(1);
    pastCooldown();
    await requestReset(email, owner);
    const code = (await resetCodeFromLog(email))!;
    expect(await inboxText(owner)).toContain(code);

    await resetWith(email, code, new CookieJar());
    expect(await Device.countDocuments()).toBe(0);
  });

  it("ending one session forgets its browser and cancels a waiting code; a third browser stays known", async () => {
    const { owner, thief, email, password } = await stolenPassword();
    const third = new CookieJar();
    await signInWith(email, password, third);
    await requestReset(email, thief);
    const waiting = (await resetCodeFromLog(email))!;
    const thiefSession = (await sessionsOf(thief)).find((s) => s.isCurrent)!;
    expect((await end(owner, thiefSession.id)).status).toBe(200);
    expect((await resetWith(email, waiting, thief)).status).toBe(400);
    expect(await Device.countDocuments()).toBe(2);
    await tryToTakeItBack(thief, email);
  });

  it("ending an older session of this same browser, or signing out, leaves the browser known", async () => {
    const { jar, input } = await createVerifiedMember();
    await signInWith(input.email, input.password, jar);
    const older = (await sessionsOf(jar)).find((s) => !s.isCurrent)!;
    expect((await end(jar, older.id)).status).toBe(200);
    expect(await Device.countDocuments()).toBe(1);
    await end(jar, (await sessionsOf(jar))[0].id);
    expect(await Device.countDocuments()).toBe(1);
  });

  it("refresh token reuse forgets that session's browser and cancels a waiting code", async () => {
    const { owner, thief, email } = await stolenPassword();
    await requestReset(email, thief);
    const waiting = (await resetCodeFromLog(email))!;
    const old = thief.get("sc_rt")!;
    expect((await call(refresh, "/api/v1/auth/refresh", { method: "POST", jar: thief })).status).toBe(200);
    later(config.session.refreshReuseGraceMs + 1000);
    thief.set("sc_rt", old);
    expect((await call(refresh, "/api/v1/auth/refresh", { method: "POST", jar: thief })).status).toBe(401);
    expect(await Device.countDocuments()).toBe(1);
    expect((await resetWith(email, waiting, thief)).status).toBe(400);
    expect(await meStatus(owner)).toBe(200);
    // Nor does it learn about the alert that followed.
    expect(await inboxText(thief)).not.toContain("A session was ended");
    vi.useRealTimers();
    await tryToTakeItBack(thief, email);
  });

  it("a forgotten browser that signs in again is new, and causes an alert", async () => {
    const { owner, thief, email, password } = await stolenPassword();
    await signOutOthers(owner);
    await signInWith(email, password, thief);
    expect(await newDeviceAlerts()).toBe(2);
  });

  it("another member's browsers are left alone", async () => {
    const other = await createVerifiedMember();
    const { owner } = await stolenPassword();
    await signOutOthers(owner);
    expect(await deviceService.isKnown((await Member.findOne({ email: other.input.email }))!.id, (await Device.findOne().lean())!.deviceIdHash)).toBe(true);
    expect(await Device.countDocuments()).toBe(2);
  });

  it("a sign-in that was still running while the member signed out other devices doesn't become known", async () => {
    const { jar: owner, input } = await createVerifiedMember();
    const thief = new CookieJar();
    const recordSignIn = memberService.recordSignIn.bind(memberService);
    vi.spyOn(memberService, "recordSignIn").mockImplementationOnce(async (id) => {
      await recordSignIn(id);
      await signOutOthers(owner);
    });
    expect((await signInWith(input.email, input.password, thief)).status).toBe(401);
    expect(thief.get("sc_at")).toBeUndefined();
    expect(await Device.countDocuments()).toBe(1);
  });

  it("a code request that was still running while the member signed out other devices gives a dead code", async () => {
    const { owner, thief, email } = await stolenPassword();
    const isKnown = deviceService.isKnown.bind(deviceService);
    vi.spyOn(deviceService, "isKnown").mockImplementationOnce(async (...args) => {
      const known = await isKnown(...args);
      await signOutOthers(owner);
      return known;
    });
    await requestReset(email, thief);
    expect((await resetWith(email, (await resetCodeFromLog(email))!, thief)).status).toBe(400);
  });
});
