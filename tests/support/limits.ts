import { afterEach, beforeEach } from "vitest";
import config from "@/lib/server/config";
import { CHECK_LIMITS } from "@/constants/check-deposit";
import { EXTERNAL_IN_LIMITS, INTERNATIONAL_LIMITS, TRANSFER_LIMITS } from "@/constants/transfers";
import { MoveKind } from "@/utils/enum";

// The app has no limits (owner, 2026-12-25, D118, D119), but the checks that
// enforce them stay. Tests of those checks set the limits the app used to
// have, for their own file only, and put the real ones back afterwards.
export const TEST_LIMITS = {
  internal: { perTransferCents: 25_000_00 },
  p2p: { perTransferCents: 2_500_00, perDayCents: 5_000_00, newRecipientCents: 500_00 },
  external: { perTransferCents: 5_000_00, perDayCents: 10_000_00 },
  externalIn: { perTransferCents: 5_000_00, perDayCents: 10_000_00 },
  billPay: { perTransferCents: 5_000_00, perDayCents: 10_000_00 },
  international: { perTransferCents: 5_000_00, perDayCents: 10_000_00 },
  checks: { perCheckCents: 5_000_00, perDayCents: 10_000_00 },
  cash: { perRequestCents: 10_000_00, perDayCents: 10_000_00 },
} as const;

type Target = Record<string, unknown>;
// The server's settings and the screens' copies, side by side.
const targets = (): [Target, Target][] => [
  [config.transfers.internal, TEST_LIMITS.internal],
  [config.transfers.p2p, TEST_LIMITS.p2p],
  [config.transfers.external, TEST_LIMITS.external],
  [config.transfers.externalIn, TEST_LIMITS.externalIn],
  [config.transfers.billPay, TEST_LIMITS.billPay],
  [config.transfers.international, TEST_LIMITS.international],
  [config.checkDeposits, TEST_LIMITS.checks],
  [config.staff.cash.deposit, TEST_LIMITS.cash],
  [config.staff.cash.withdrawal, TEST_LIMITS.cash],
  [TRANSFER_LIMITS[MoveKind.Internal], TEST_LIMITS.internal],
  [TRANSFER_LIMITS[MoveKind.P2p], TEST_LIMITS.p2p],
  [TRANSFER_LIMITS[MoveKind.External], TEST_LIMITS.external],
  [TRANSFER_LIMITS[MoveKind.BillPay], TEST_LIMITS.billPay],
  [EXTERNAL_IN_LIMITS, TEST_LIMITS.externalIn],
  [INTERNATIONAL_LIMITS, TEST_LIMITS.international],
  [CHECK_LIMITS, TEST_LIMITS.checks],
];

export function setTestLimits(): () => void {
  const saved = targets().map(([target, limits]) => [target, Object.fromEntries(Object.keys(limits).map((key) => [key, target[key]]))] as const);
  for (const [target, limits] of targets()) Object.assign(target, limits);
  return () => {
    for (const [target, values] of saved) Object.assign(target, values);
  };
}

// For a whole file: every test in it runs with the limits.
export function withTestLimits() {
  let restore: (() => void) | null = null;
  beforeEach(() => {
    restore = setTestLimits();
  });
  afterEach(() => {
    restore?.();
    restore = null;
  });
}
