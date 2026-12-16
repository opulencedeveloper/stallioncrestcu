import { MoveKind } from "@/utils/enum";

// Relative to /api/v1, which useHttp prepends.
export const TRANSFER_API = {
  [MoveKind.Internal]: "/transfers/internal",
  [MoveKind.P2p]: "/transfers/member",
  [MoveKind.External]: "/transfers/external",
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
