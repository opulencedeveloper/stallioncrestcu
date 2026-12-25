import { NO_LIMIT_CENTS } from "@/constants/limits";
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
  // Abroad (owner, 2026-12-25): POST sends, GET gives countries and rates.
  INTERNATIONAL: "/transfers/international",
  INTERNATIONAL_OPTIONS: "/transfers/international/options",
} as const;

// Match config.transfers (a test compares them). For hints and for errors
// before anything is sent: the server decides.
export const TRANSFER_LIMITS = {
  // No limit on any transfer (owner, 2026-12-25): only the balance.
  [MoveKind.Internal]: { perTransferCents: NO_LIMIT_CENTS },
  [MoveKind.P2p]: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS, newRecipientCents: NO_LIMIT_CENTS },
  [MoveKind.External]: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS },
  // Counted apart from other banks (D53).
  [MoveKind.BillPay]: { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS },
} as const;
// Matches config.transfers.externalIn.
export const EXTERNAL_IN_LIMITS = { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS } as const;
// Matches config.transfers.international (a test compares them).
export const INTERNATIONAL_LIMITS = { perTransferCents: NO_LIMIT_CENTS, perDayCents: NO_LIMIT_CENTS } as const;
// Match the API's (international/validator.ts).
export const MAX_FOREIGN_BANK_NAME = 60;
export const MAX_RECIPIENT_NAME = 70;
export const MAX_NOTE_LENGTH = 100;
export const MAX_RECIPIENT_LENGTH = 254;

export const LINKED_ACCOUNT_API = {
  LIST: "/linked-accounts",
  DETAIL: (id: string) => `/linked-accounts/${encodeURIComponent(id)}`,
} as const;
// Matches config.linkedAccounts.
export const MAX_NICKNAME_LENGTH = 30;
export const MAX_BANK_NAME_LENGTH = 60;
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
