import { AuditOutcome } from "@/utils/enum";

// The audit log viewer (D78).

// Mirrors IAuditRowDto in src/lib/server/audit-log/interface.ts.
export interface AuditRow {
  id: number;
  at: string;
  actor: { kind: string; name: string | null; role: string | null };
  action: string;
  actionWords: string;
  outcome: AuditOutcome;
  target: { kind: string; label: string } | null;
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

export interface AuditPage {
  records: AuditRow[];
  nextCursor: number | null;
  ownOnly: boolean;
}

// GET /staff/audit/actors: the filters' choices.
export interface AuditChoices {
  actors: { id: string; name: string; role: string }[];
  actions: { value: string; words: string }[];
}

export interface AuditFilters {
  from: string;
  to: string;
  action: string;
  outcome: string;
  actor: string;
  member: string;
}
