export enum StaffRole {
  Teller = "teller",
  Support = "support",
  ComplianceAdmin = "compliance_admin",
}

export enum StaffStatus {
  Active = "active",
  Disabled = "disabled",
}

// What staff can be allowed to do: one per staff cell of the table in
// architecture.md §6. Every staff route names one of these
// (auth.requireStaff). Nothing here sets or edits a balance, ever.
export enum Permission {
  // Open the staff console and view own staff profile (D29).
  StaffHome = "staff.home",
  // Look up members, view balances and history (read-only).
  MembersRead = "members.read",
  HoldsManage = "holds.manage",
  CheckDepositsReview = "check_deposits.review",
  MembersLock = "members.lock",
  MemberSessionsRevoke = "member_sessions.revoke",
  ReversalsRequest = "reversals.request",
  // Second approver, never the requester.
  ReversalsApprove = "reversals.approve",
  DisputesResolve = "disputes.resolve",
  AuditReadOwn = "audit.read_own",
  AuditReadAll = "audit.read_all",
  // Phase 7C (D104): cash at the counter, and its second person (a Manager,
  // never the requester).
  CashPost = "cash.post",
  CashApprove = "cash.approve",
  // Add past activity to a member's history (owner, 2026-12-25).
  PastActivityPost = "past_activity.post",
  // Delete a member (owner, 2026-12-26): Managers only.
  MembersDelete = "members.delete",
}
