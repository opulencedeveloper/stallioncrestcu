import { AuditOutcome } from "@/utils/enum";

// The audit log viewer (D78; design.md, Phase 6B).

export const auditOutcomeNames: Record<AuditOutcome, string> = {
  [AuditOutcome.Success]: "Success",
  [AuditOutcome.Failure]: "Refused",
};

// The actor's kind, as /staff/audit answers it.
const ACTOR_KINDS: Record<string, string> = {
  member: "Member",
  staff: "Staff",
  system: "System",
  job: "Job",
  anonymous: "Not signed in",
};

export const auditContent = {
  title: "Audit log",
  intro: "Who did what, when and from where. Newest first. Read only: nothing here changes a record.",
  introOwn: "Your own actions, newest first. Read only: nothing here changes a record.",
  filters: "Filters",
  from: "From",
  to: "To",
  action: "Action",
  anyAction: "Any action",
  outcome: "Outcome",
  anyOutcome: "Any outcome",
  actor: "Staff member",
  anyActor: "Anyone",
  member: "Member number",
  memberHelp: "Records about this member and their accounts",
  apply: "Apply",
  clear: "Clear",
  loading: "Loading audit records",
  empty: "No records match.",
  shown: (count: number) => (count === 1 ? "1 record shown" : `${count} records shown`),
  showMore: "Show more",
  loadingMore: "Loading…",
  actor_: (kind: string, name: string | null, role: string | null) => {
    if (kind === "staff") return `${name ?? "Staff"}${role ? ` · ${role}` : ""}`;
    if (kind === "job") return `Job${name ? ` · ${name}` : ""}`;
    return ACTOR_KINDS[kind] ?? kind;
  },
  intact: "Hash checked",
  broken: "Hash doesn't match",
  details: "Details",
  rows: { ip: "IP address", userAgent: "User agent", requestId: "Request id", session: "Session", reason: "Reason", target: "Target" },
  none: "None",
  changes: "Changes",
  // A code such as "actor_not_allowed" in words: "Actor not allowed".
  words: (code: string) => {
    const text = code.replace(/[_.-]+/g, " ").trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
  },
  dateError: "Use a date, like 2027-03-10",
  rangeError: "From must be on or before To",
};
