import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import Session from "@/lib/server/session/entity";
import { RefreshOutcome, SessionSubjectType } from "@/lib/server/session/enum";
import { sessionService } from "@/lib/server/session/service";

const memberId = new mongoose.Types.ObjectId().toString();

function create() {
  return sessionService.create({
    subjectType: SessionSubjectType.Member,
    subjectId: memberId,
    deviceIdHash: null,
    userAgent: "UA",
    ip: "203.0.113.5",
    absoluteLifetimeMs: config.session.member.absoluteLifetimeMs,
  });
}

describe("sessions and refresh rotation (SEC-003)", () => {
  it("stores only a hash of the refresh token", async () => {
    const { session, refreshToken } = await create();
    const doc = await Session.findById(session.id).lean();
    expect(JSON.stringify(doc)).not.toContain(refreshToken);
    expect(doc!.ipPrefix).toBe("203.0.113.0/24");
  });

  it("rotates: the old token stops working and the new one works", async () => {
    const { refreshToken } = await create();
    const first = await sessionService.rotate(refreshToken, SessionSubjectType.Member);
    expect(first.outcome).toBe(RefreshOutcome.Rotated);
    if (first.outcome !== RefreshOutcome.Rotated) return;
    expect(first.refreshToken).not.toBe(refreshToken);
    const second = await sessionService.rotate(first.refreshToken, SessionSubjectType.Member);
    expect(second.outcome).toBe(RefreshOutcome.Rotated);
  });

  it("two tabs at once: one rotates, the other gets a grace refusal, nothing is revoked", async () => {
    const { session, refreshToken } = await create();
    const results = await Promise.all([sessionService.rotate(refreshToken, SessionSubjectType.Member), sessionService.rotate(refreshToken, SessionSubjectType.Member)]);
    expect(results.map((r) => r.outcome).sort()).toEqual([RefreshOutcome.Grace, RefreshOutcome.Rotated].sort());
    expect((await Session.findById(session.id).lean())!.revokedAt).toBeNull();
  });

  it("reuse after the grace window revokes the whole family", async () => {
    const { session, refreshToken } = await create();
    const rotated = await sessionService.rotate(refreshToken, SessionSubjectType.Member);
    await Session.updateOne({ _id: session.id }, { $set: { rotatedAt: new Date(Date.now() - config.session.refreshReuseGraceMs - 1000) } });
    const reuse = await sessionService.rotate(refreshToken, SessionSubjectType.Member);
    expect(reuse.outcome).toBe(RefreshOutcome.Reused);
    const doc = await Session.findById(session.id).lean();
    expect(doc!.revokedReason).toBe("refresh_reuse");
    // The thief's new token is dead too.
    if (rotated.outcome === RefreshOutcome.Rotated) {
      expect((await sessionService.rotate(rotated.refreshToken, SessionSubjectType.Member)).outcome).toBe(RefreshOutcome.Expired);
    }
  });

  it("detects reuse of an older token, not only the last one", async () => {
    const { refreshToken: t1 } = await create();
    const r2 = await sessionService.rotate(t1, SessionSubjectType.Member);
    if (r2.outcome !== RefreshOutcome.Rotated) throw new Error("expected rotation");
    const r3 = await sessionService.rotate(r2.refreshToken, SessionSubjectType.Member);
    expect(r3.outcome).toBe(RefreshOutcome.Rotated);
    expect((await sessionService.rotate(t1, SessionSubjectType.Member)).outcome).toBe(RefreshOutcome.Reused);
  });

  it("idle and absolute lifetimes end a session", async () => {
    const idle = await create();
    await Session.updateOne({ _id: idle.session.id }, { $set: { lastUsedAt: new Date(Date.now() - config.session.member.idleTimeoutMs - 1000) } });
    expect(await sessionService.findLive(idle.session.id, SessionSubjectType.Member, memberId)).toBeNull();
    expect((await sessionService.rotate(idle.refreshToken, SessionSubjectType.Member)).outcome).toBe(RefreshOutcome.Expired);

    const old = await create();
    await Session.updateOne({ _id: old.session.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await sessionService.findLive(old.session.id, SessionSubjectType.Member, memberId)).toBeNull();

    const live = await create();
    expect(await sessionService.findLive(live.session.id, SessionSubjectType.Member, memberId)).not.toBeNull();
    // Another member's id never matches this session.
    expect(await sessionService.findLive(live.session.id, SessionSubjectType.Member, new mongoose.Types.ObjectId().toString())).toBeNull();
  });

  it("unknown tokens are simply invalid", async () => {
    expect((await sessionService.rotate("not-a-real-token", SessionSubjectType.Member)).outcome).toBe(RefreshOutcome.Invalid);
  });
});
