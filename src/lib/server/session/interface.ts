import { HydratedDocument, Types } from "mongoose";
import { RefreshOutcome, SessionRevokedReason, SessionSubjectType } from "./enum";

export interface ISession {
  subjectType: SessionSubjectType;
  subjectId: Types.ObjectId;
  // Every rotation of one sign-in shares this id; reuse revokes them all.
  familyId: string;
  // SHA-256 of the current opaque refresh token; the token itself is never
  // stored.
  refreshTokenHash: string;
  previousTokenHash: string | null;
  // Hashes of every token this session rotated away from (the last N), so
  // reuse of any of them is detected, not only the last one.
  retiredTokenHashes: string[];
  rotatedAt: Date | null;
  deviceIdHash: string | null;
  userAgent: string;
  ipPrefix: string;
  label: string;
  mfaVerifiedAt: Date | null;
  lastUsedAt: Date;
  // The absolute end of the session; MongoDB removes the record then.
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: SessionRevokedReason | null;
  createdAt: Date;
}

export type SessionDocument = HydratedDocument<ISession>;

export interface INewSession {
  subjectType: SessionSubjectType;
  subjectId: string;
  deviceIdHash: string | null;
  userAgent: string;
  ip: string;
  absoluteLifetimeMs: number;
  // When the sign-in included a two-factor code.
  mfaVerifiedAt?: Date | null;
}

// One of the member's own sessions, as their Security page shows it. No
// token hashes and no family id.
export interface ISessionDto {
  id: string;
  label: string;
  ipPrefix: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

export type RefreshResult =
  | { outcome: RefreshOutcome.Rotated; session: SessionDocument; refreshToken: string }
  | { outcome: RefreshOutcome.Reused; session: SessionDocument }
  | { outcome: RefreshOutcome.Expired; session: SessionDocument }
  | { outcome: RefreshOutcome.Grace | RefreshOutcome.Invalid };
