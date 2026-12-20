// What a staff member typed in the search box, as the audit records it
// (D67): the kind, never the text.
export enum MemberQueryKind {
  MemberNumber = "member_number",
  Email = "email",
  Name = "name",
}

// Why a staff request about a member was refused (D67, D71, D73); in the
// audit record and the answer's data.reason.
export enum StaffMemberRefusal {
  InvalidQuery = "invalid_query",
  InvalidRequest = "invalid_request",
  InvalidKey = "invalid_key",
  KeyMismatch = "key_mismatch",
  NotFound = "not_found",
  MemberNotActive = "member_not_active",
}
