import { TransferKind } from "@/utils/enum";

// Relative to /api/v1, which useHttp prepends.
export const TRANSFER_API = {
  [TransferKind.Internal]: "/transfers/internal",
  [TransferKind.P2p]: "/transfers/member",
  RECIPIENT: "/transfers/recipient",
} as const;

// Match config.transfers (a test compares them). For hints and for errors
// before anything is sent: the server decides.
export const TRANSFER_LIMITS = {
  [TransferKind.Internal]: { perTransferCents: 25_000_00 },
  [TransferKind.P2p]: { perTransferCents: 2_500_00, perDayCents: 5_000_00, firstTransferCents: 500_00 },
} as const;
export const MAX_NOTE_LENGTH = 100;
export const MAX_RECIPIENT_LENGTH = 254;

// Matches config.idempotency.header.
export const IDEMPOTENCY_HEADER = "Idempotency-Key";

// The step is in the address; what was typed never is.
export const MOVE_MONEY_PARAMS = { KIND: "kind", STEP: "step" } as const;
