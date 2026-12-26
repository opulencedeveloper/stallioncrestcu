// The staff side of members, holds and locks (D67 to D73). Kept with the
// staff screens: no member or public file names a staff address.

const member = (id: string) => `/staff/members/${encodeURIComponent(id)}`;
const account = (id: string, accountId: string) => `${member(id)}/accounts/${encodeURIComponent(accountId)}`;

// Relative to /api/v1, which useHttp prepends.
export const STAFF_MEMBER_API = {
  SEARCH: (query: string, cursor?: string | null) => `/staff/members?${new URLSearchParams({ q: query, ...(cursor && { cursor }) })}`,
  DETAIL: member,
  ACCOUNT: account,
  TRANSACTIONS: (id: string, accountId: string) => `${account(id, accountId)}/transactions`,
  STATEMENT: (id: string, accountId: string, period: string) => `${account(id, accountId)}/statements/${encodeURIComponent(period)}`,
  HOLDS: (id: string) => `${member(id)}/holds`,
  PAST_ACTIVITY: (id: string) => `${member(id)}/past-activity`,
  PAST_ACTIVITY_FINISH: (id: string) => `${member(id)}/past-activity/finish`,
  RELEASE: (id: string, holdId: string) => `${member(id)}/holds/${encodeURIComponent(holdId)}/release`,
  LOCK: (id: string) => `${member(id)}/lock`,
  DELETE: (id: string) => `${member(id)}/delete`,
  UNLOCK: (id: string) => `${member(id)}/unlock`,
  REVOKE_SESSIONS: (id: string) => `${member(id)}/sessions/revoke`,
} as const;

// The address's mark that the place-hold page finished (design.md §7).
export const DONE_PARAM = "done";
export const HOLD_PLACED = "hold-placed";
// The search page's mark that a member was deleted (owner, 2026-12-26).
export const MEMBER_DELETED = "member-deleted";
