// Why a look at the audit log was refused (D78). Audited.
export enum AuditViewRefusal {
  ActorNotAllowed = "actor_not_allowed",
  InvalidRequest = "invalid_request",
  NotFound = "not_found",
}

// The filters, by kind: the audit record of a view names the kinds used,
// never what was typed.
export enum AuditFilter {
  From = "from",
  To = "to",
  Action = "action",
  Outcome = "outcome",
  Actor = "actor",
  Member = "member",
}
