import { HydratedDocument } from "mongoose";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "./enum";

export interface IAuditActor {
  type: AuditActorType;
  id?: string | null;
  role?: string | null;
}

export interface IAuditTarget {
  type: AuditTargetType;
  id: string;
}

export interface IAuditLog {
  // Position in the chain: 1, 2, 3... (unique), so the chain can't fork.
  seq: number;
  at: Date;
  actor: IAuditActor;
  action: AuditAction;
  outcome: AuditOutcome;
  target?: IAuditTarget | null;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
  reason?: string | null;
  // A short summary of what changed or why it failed. Never secrets,
  // passwords, codes, tokens or full emails.
  details?: Record<string, unknown> | null;
  // Emptied with a deleted member (owner, 2026-12-26): its hash is of what
  // it held, and only its place in the chain is checked.
  erased?: boolean;
  prevHash: string;
  hash: string;
}

export type AuditLogDocument = HydratedDocument<IAuditLog>;

// What callers pass; the service adds seq, time, request context and hashes.
export interface IAuditRecordInput {
  actor: IAuditActor;
  action: AuditAction;
  outcome: AuditOutcome;
  target?: IAuditTarget | null;
  sessionId?: string | null;
  reason?: string | null;
  details?: Record<string, unknown> | null;
}
