import { AuditAction, AuditOutcome } from "../audit/enum";

export interface IAuditQuery {
  from?: string;
  to?: string;
  action?: AuditAction;
  outcome?: AuditOutcome;
  // A staff member's public id.
  actor?: string;
  // A Member number as shown.
  member?: string;
  cursor?: number;
}

// One row of the viewer (D78). Every field is from this list: never a
// secret, a code, a token, a full account number or a staff note.
export interface IAuditRowDto {
  id: number;
  at: string;
  actor: { kind: string; name: string | null; role: string | null };
  action: string;
  actionWords: string;
  outcome: AuditOutcome;
  target: { kind: string; label: string } | null;
  // The record's hash matches its content and the record before it.
  intact: boolean;
  detail: {
    ip: string | null;
    userAgent: string | null;
    requestId: string | null;
    session: string | null;
    reason: string | null;
    changes: Record<string, string | number | boolean | string[]>;
  };
}

export interface IAuditPageDto {
  records: IAuditRowDto[];
  nextCursor: number | null;
  // Support: only their own actions.
  ownOnly: boolean;
}

export interface IAuditActorDto {
  id: string;
  name: string;
  role: string;
}

// One choice of the Action filter.
export interface IAuditActionDto {
  value: string;
  words: string;
}
