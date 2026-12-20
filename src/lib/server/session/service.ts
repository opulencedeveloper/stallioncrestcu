import mongoose, { ClientSession } from "mongoose";
import config from "../config";
import { utils } from "../utils";
import Session from "./entity";
import { RefreshOutcome, SessionRevokedReason, SessionSubjectType } from "./enum";
import { INewSession, RefreshResult, SessionDocument } from "./interface";

// trusted(): our own operators, kept by sanitizeFilter (see db.ts).
const gt = (value: Date) => mongoose.trusted({ $gt: value });

class SessionService {
  private idleTimeoutMs(subjectType: SessionSubjectType) {
    return config.session[subjectType].idleTimeoutMs;
  }

  // A new sign-in: a new family with its first refresh token. Returns the
  // token once; only its hash is stored.
  async create(input: INewSession): Promise<{ session: SessionDocument; refreshToken: string }> {
    const refreshToken = utils.randomToken(config.session.refreshTokenBytes);
    const now = new Date();
    const session = await Session.create({
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      familyId: utils.randomToken(16),
      refreshTokenHash: utils.sha256(refreshToken),
      deviceIdHash: input.deviceIdHash,
      userAgent: input.userAgent,
      ipPrefix: utils.ipPrefix(input.ip),
      label: utils.deviceLabel(input.userAgent),
      mfaVerifiedAt: input.mfaVerifiedAt ?? null,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + input.absoluteLifetimeMs),
    });
    return { session, refreshToken };
  }

  // The session an access token names, if it is still live: not revoked,
  // not past its absolute end, and used within the idle timeout.
  async findLive(sessionId: string, subjectType: SessionSubjectType, subjectId: string) {
    if (!mongoose.isValidObjectId(sessionId)) return null;
    return Session.findOne({ _id: sessionId, ...this.liveFilter(subjectType, subjectId) });
  }

  async listLive(subjectType: SessionSubjectType, subjectId: string): Promise<SessionDocument[]> {
    return Session.find(this.liveFilter(subjectType, subjectId)).sort({ lastUsedAt: -1 });
  }

  private liveFilter(subjectType: SessionSubjectType, subjectId: string) {
    const now = Date.now();
    return {
      subjectType,
      subjectId,
      revokedAt: null,
      expiresAt: gt(new Date(now)),
      lastUsedAt: gt(new Date(now - this.idleTimeoutMs(subjectType))),
    };
  }

  // Activity keeps a session alive; written at most once a minute.
  async touch(session: SessionDocument) {
    const now = Date.now();
    if (now - session.lastUsedAt.getTime() < config.session.touchIntervalMs) return;
    await Session.updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date(now) } });
  }

  // Refresh-token rotation with reuse detection (architecture.md §5.1). A
  // member's token is unknown to the staff route and the other way round.
  async rotate(refreshToken: string, subjectType: SessionSubjectType): Promise<RefreshResult> {
    const hash = utils.sha256(refreshToken);
    const now = new Date();
    const next = utils.randomToken(config.session.refreshTokenBytes);

    // The current token of a live session: swapped for a new one in one
    // atomic update, so two requests can't both rotate it.
    const rotated = await Session.findOneAndUpdate(
      {
        refreshTokenHash: hash,
        subjectType,
        revokedAt: null,
        expiresAt: gt(now),
        lastUsedAt: gt(new Date(now.getTime() - this.idleTimeoutMs(subjectType))),
      },
      {
        $set: { refreshTokenHash: utils.sha256(next), previousTokenHash: hash, rotatedAt: now, lastUsedAt: now },
        $push: { retiredTokenHashes: { $each: [hash], $slice: -config.session.retiredTokenHashesKept } },
      },
      { returnDocument: "after" },
    );
    if (rotated) return { outcome: RefreshOutcome.Rotated, session: rotated, refreshToken: next };

    // The current token, but the session is over (idle, absolute or revoked).
    const current = await Session.findOne({ refreshTokenHash: hash, subjectType });
    if (current) return { outcome: RefreshOutcome.Expired, session: current };

    // A token this session already rotated away from.
    const retired = await Session.findOne({ retiredTokenHashes: hash, subjectType });
    if (!retired) return { outcome: RefreshOutcome.Invalid };
    if (retired.revokedAt) return { outcome: RefreshOutcome.Expired, session: retired };

    const isJustRotated =
      retired.previousTokenHash === hash &&
      retired.rotatedAt !== null &&
      now.getTime() - retired.rotatedAt.getTime() <= config.session.refreshReuseGraceMs;
    if (isJustRotated) return { outcome: RefreshOutcome.Grace };

    await this.revokeFamily(retired.familyId, SessionRevokedReason.RefreshReuse);
    return { outcome: RefreshOutcome.Reused, session: retired };
  }

  async revoke(sessionId: string, reason: SessionRevokedReason) {
    await Session.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } });
  }

  // Every session of a member or staff person, except one if given.
  // In a transaction when given one (a staff lock or sign-out, D71, D73).
  async revokeAll(subjectType: SessionSubjectType, subjectId: string, reason: SessionRevokedReason, exceptSessionId?: string, session?: ClientSession) {
    const result = await Session.updateMany(
      { subjectType, subjectId, revokedAt: null, ...(exceptSessionId && { _id: mongoose.trusted({ $ne: exceptSessionId }) }) },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
      { session },
    );
    return result.modifiedCount;
  }

  async revokeFamily(familyId: string, reason: SessionRevokedReason) {
    await Session.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } });
  }
}

export const sessionService = new SessionService();
