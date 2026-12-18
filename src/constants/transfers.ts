import { MoveKind } from "@/utils/enum";

// Relative to /api/v1, which useHttp prepends.
export const TRANSFER_API = {
  [MoveKind.Internal]: "/transfers/internal",
  [MoveKind.P2p]: "/transfers/member",
  [MoveKind.External]: "/transfers/external",
  [MoveKind.BillPay]: "/transfers/billpay",
  RECIPIENT: "/transfers/recipient",
  SCHEDULE: "/transfers/external/schedule",
  LIST: "/transfers",
  DETAIL: (reference: string) => `/transfers/${encodeURIComponent(reference)}`,
  CANCEL: (reference: string) => `/transfers/${encodeURIComponent(reference)}/cancel`,
  PENDING: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/pending-transfers`,
} as const;

// Match config.transfers (a test compares them). For hints and for errors
// before anything is sent: the server decides.
export const TRANSFER_LIMITS = {
  [MoveKind.Internal]: { perTransferCents: 25_000_00 },
  [MoveKind.P2p]: { perTransferCents: 2_500_00, perDayCents: 5_000_00, newRecipientCents: 500_00 },
  // In each direction.
  [MoveKind.External]: { perTransferCents: 5_000_00, perDayCents: 10_000_00 },
  // Counted apart from other banks (D53).
  [MoveKind.BillPay]: { perTransferCents: 5_000_00, perDayCents: 10_000_00 },
} as const;
export const MAX_NOTE_LENGTH = 100;
export const MAX_RECIPIENT_LENGTH = 254;

export const LINKED_ACCOUNT_API = {
  LIST: "/linked-accounts",
  BANKS: "/linked-accounts/banks",
  DETAIL: (id: string) => `/linked-accounts/${encodeURIComponent(id)}`,
} as const;
// Matches config.linkedAccounts.
export const MAX_NICKNAME_LENGTH = 30;
// In the address of the page that links an account: come back to the
// transfer afterwards.
export const LINK_FOR_TRANSFER_PARAM = "for";
export const LINK_FOR_TRANSFER = "transfer";

// The filters an address can hold, named as the API names them.
export const TRANSFER_FILTERS = ["kind", "status"] as const;

// Matches config.idempotency.header.
export const IDEMPOTENCY_HEADER = "Idempotency-Key";

// The step is in the address; what was typed never is.
export const MOVE_MONEY_PARAMS = { KIND: "kind", STEP: "step" } as const;

export const PAYEE_API = {
  LIST: "/payees",
  BILLERS: "/payees/billers",
  DETAIL: (id: string) => `/payees/${encodeURIComponent(id)}`,
} as const;

// Matches config.payees.
export const MAX_PAYEE_NICKNAME_LENGTH = 30;

export const SCHEDULE_API = {
  LIST: "/schedules",
  DETAIL: (id: string) => `/schedules/${encodeURIComponent(id)}`,
  CHANGE: (id: string) => `/schedules/${encodeURIComponent(id)}/change`,
  SKIP: (id: string) => `/schedules/${encodeURIComponent(id)}/skip`,
  CANCEL: (id: string) => `/schedules/${encodeURIComponent(id)}/cancel`,
} as const;

// Match config.schedules (a test compares them): the first or next date
// from tomorrow up to this many days ahead, at most this many dates, and
// the monthly day of "the last day of the month".
export const SCHEDULE_MAX_DAYS_AHEAD = 365;
export const SCHEDULE_MAX_COUNT = 120;
export const LAST_DAY = "last";
